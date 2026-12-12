import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request } from '@playwright/test';

const api = 'http://localhost:18149';
const provider = 'http://localhost:18249';
const app = 'http://localhost:3000';
const user = await request.newContext({
  baseURL: api, maxRedirects: 0, extraHTTPHeaders: { 'Accept-Language': 'ko' },
});
const guest = await request.newContext({ baseURL: api, maxRedirects: 0 });
const results = {};
const redirect = (response, origin) => {
  assert.equal(response.status(), 302);
  const url = new URL(response.headers().location, api);
  assert.equal(url.origin, origin);
  return url;
};

async function data(response, status = 200) {
  assert.equal(response.status(), status, 'Unexpected HTTP status');
  return (await response.json()).data;
}

async function record(name, check) {
  try { results[name] = await check(); }
  catch (error) {
    results[name] = { error: error.message };
    process.exitCode = 1;
  }
}

try {
  const identity = await user.get(redirect(await user.get('/oauth2/authorization/naver'), provider).href);
  const choice = (await identity.text()).match(/href="([^"]+account=A)"/);
  assert.ok(choice);
  const callback = redirect(await user.get(new URL(choice[1].replaceAll('&amp;', '&'), provider).href), api);
  redirect(await user.get(callback.href), app);
  const auth = await data(await user.post('/api/auth/refresh'));
  assert.equal(auth.email, 'qa-switch-a@example.test');
  const headers = { Authorization: 'Bearer ' + auth.accessToken };
  const locker = 3;
  const favorite = '/api/v1/me/favorite-lockers';
  const detail = '/api/v1/lockers/3?lat=37.55&lng=126.97';
  const summary = () => user.get('/api/v1/me/summary', { headers }).then(response => data(response));
  const lockerDetail = () => user.get(detail, { headers }).then(response => data(response));
  const favoriteCount = async () => (await data(await user.get(favorite, { headers }))).items.filter(item => item.lockerId === locker).length;

  await record('TC-27/28', async () => {
    const before = await summary();
    assert.equal(await favoriteCount(), 0);
    assert.equal((await lockerDetail()).isFavorite, false);
    const verifyStored = expected => {
      assert.ok(Number.isInteger(auth.userId));
      const stored = execFileSync('docker', [
        'exec', 'zimdugo-qa-db', 'psql', '-U', 'zimdugoqa', '-d', 'zimdugoqa',
        '-Atc', 'select count(*) from favorite_lockers where user_id=' + auth.userId + ' and locker_id=' + locker,
      ], { encoding: 'utf8' }).trim();
      assert.equal(Number(stored), expected);
    };
    const statuses = [];
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const response = await user.post(favorite + '/' + locker, { headers });
        statuses.push(response.status());
        if (attempt === 0) await data(response);
        assert.equal(await favoriteCount(), 1);
        verifyStored(1);
      }
      assert.equal((await summary()).favoriteLockerCount, before.favoriteLockerCount + 1);
      assert.equal((await lockerDetail()).isFavorite, true);
    } finally {
      assert.ok((await user.delete(favorite + '/' + locker, { headers })).ok());
    }
    assert.equal(await favoriteCount(), 0);
    verifyStored(0);
    assert.equal((await lockerDetail()).isFavorite, false);
    assert.equal((await summary()).favoriteLockerCount, before.favoriteLockerCount);
    return { lockerId: locker, statuses, matchingItemsAfterEachPost: 1, dbRowsAfterEachPost: 1, dbRowsAfterDelete: 0, before: before.favoriteLockerCount, afterDelete: (await summary()).favoriteLockerCount };
  });

  await record('TC-29 API', async () => {
    const initial = await lockerDetail();
    assert.equal(initial.isAccurateVoted || initial.isInaccurateVoted, false);
    const observations = [];
    const cases = [
      ['CORRECT', true, false, 1, 0], ['INCORRECT', false, true, 0, 1],
      ['INCORRECT', false, false, 0, 0],
    ];
    for (const [voteType, accurate, inaccurate, correctDelta, incorrectDelta] of cases) {
      const response = await user.post('/api/v1/lockers/3/votes', { headers, data: { voteType } });
      assert.ok(response.ok());
      const state = await lockerDetail();
      assert.equal(state.isAccurateVoted, accurate);
      assert.equal(state.isInaccurateVoted, inaccurate);
      assert.equal(state.accurateVoteCount, initial.accurateVoteCount + correctDelta);
      assert.equal(state.inaccurateVoteCount, initial.inaccurateVoteCount + incorrectDelta);
      observations.push({ voteType, accurate, inaccurate, correctDelta, incorrectDelta });
    }
    return observations;
  });

  await record('Local access and input checks', async () => {
    const signedOut = await guest.get('/api/v1/me/summary');
    const signedIn = await user.get('/api/v1/me/summary', { headers });
    const noAdminSession = await guest.get('/admin/locker-reports');
    const invalidVote = await user.post('/api/v1/lockers/3/votes', { headers, data: { voteType: 'UNKNOWN' } });
    assert.equal(signedOut.status(), 401);
    assert.equal(signedIn.status(), 200);
    assert.equal(noAdminSession.status(), 302);
    assert.ok(new URL(noAdminSession.headers().location, api).pathname.endsWith('/admin/login'));
    assert.equal(invalidVote.status(), 400);
    return { signedOut: 401, signedIn: 200, noAdminSession: 302, invalidVote: 400 };
  });

  if (process.argv.includes('--prepare-admin')) {
    await record('Admin fixtures', async () => {
      const seed = {};
      for (const label of ['MissingTranslation', 'Reject', 'Publish']) {
        const roadAddress = 'QA Cycle2 ' + label + ' ' + randomUUID().slice(0, 8);
        const submitted = await data(await user.post('/api/v1/locker-reports', { headers, data: {
          roadAddress, additionalInfo: 'Cycle 2 admin review ' + label,
          latitude: 37.57, longitude: 126.99, indoorOutdoorType: 'INDOOR',
          lockerType: 'ETC', sizeTypes: ['SMALL'], locationConsentAgreed: true,
        } }));
        assert.ok(submitted.reportId);
        seed[label] = { reportId: submitted.reportId, roadAddress };
      }
      const issue = await data(await guest.post('/api/v1/lockers/1/issue-reports', { data: {
        reportType: 'PRICE_ERROR', detail: 'QA Cycle 2 synthetic issue',
      } }));
      seed.Issue = issue;
      return seed;
    });
  }
} finally {
  await guest.dispose();
  await user.dispose();
  console.log(JSON.stringify(results, null, 2));
}
