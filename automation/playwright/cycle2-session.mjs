import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { request } from '@playwright/test';

const api = 'http://localhost:18150';
const provider = 'http://localhost:18250';
const summaryPath = '/api/v1/me/summary';
const results = {};
const statusCode = async response => ({ http: response.status(), code: (await response.json()).code });

const session = await request.newContext({ baseURL: api, maxRedirects: 0 });
try {
  function redirect(response, origin) {
    assert.equal(response.status(), 302);
    const next = new URL(response.headers().location, api);
    assert.equal(next.origin, origin);
    return next;
  }
  const challenge = redirect(await session.get('/oauth2/authorization/naver'), provider);
  const identity = (await (await session.get(challenge.href)).text()).match(/href="([^"]+account=B)"/);
  assert.ok(identity);
  const callback = redirect(await session.get(new URL(identity[1].replaceAll('&amp;', '&'), provider).href), api);
  redirect(await session.get(callback.href), 'http://localhost:3000');
  async function readSession() {
    const refreshed = await session.post('/api/auth/refresh');
    assert.equal(refreshed.status(), 200);
    return (await refreshed.json()).data;
  }
  const first = await readSession();
  const summary = token => session.get(summaryPath, { headers: { Authorization: 'Bearer ' + token } });
  results.initial = await statusCode(await summary(first.accessToken));
  assert.equal(results.initial.http, 200);
  await sleep(6500);
  results.expiredAccess = await statusCode(await summary(first.accessToken));
  assert.equal(results.expiredAccess.http, 401);
  const next = await readSession();
  assert.equal(next.email, 'qa-switch-b@example.test');
  assert.equal(next.userId, first.userId);
  results.recovered = await statusCode(await summary(next.accessToken));
  assert.equal(results.recovered.http, 200);
  await sleep(21500);
  results.fullyExpired = await statusCode(await session.post('/api/auth/refresh'));
  results.protectedAfterExpiry = await statusCode(await summary(next.accessToken));
  assert.equal(results.fullyExpired.http, 400);
  assert.equal(results.protectedAfterExpiry.http, 401);
} finally {
  await session.dispose();
  console.log(JSON.stringify(results, null, 2));
}
