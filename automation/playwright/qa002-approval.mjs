import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { request } from '@playwright/test';

const api = 'http://localhost:18169';
const provider = 'http://localhost:18269';
const database = 'zimdugo-regression-db';
const logPath = process.env.ZIMDUGO_QA_BACKEND_LOG;
const output = process.argv[2] ?? 'test-results/qa002-approval.json';
const expectedHttp = Number(process.env.ZIMDUGO_QA_EXPECT_DUPLICATE_HTTP || 500);
const fixtureKey = process.env.ZIMDUGO_QA_FIXTURE_KEY || randomUUID().slice(0, 12);
assert.ok([500, 409].includes(expectedHttp), 'Unexpected baseline or candidate status');
assert.match(fixtureKey, /^[a-z0-9-]{8,24}$/);
const prefix = 'QA002-' + fixtureKey;
const conflictMessage = '이미 등록된 장소 이름입니다. 기존 장소를 선택하거나 새 장소 이름을 수정해 주세요.';
const result = { environment: 'isolated product backend / PostGIS / synthetic OAuth', backendRevision: process.env.ZIMDUGO_QA_BACKEND_REVISION ?? null, backendPatchSha256: process.env.ZIMDUGO_QA_BACKEND_PATCH_SHA256 || null, fixtureKey, expectedHttp, startedAt: new Date().toISOString(), related: ['QA-002', 'TC-37'] };

function sql(statement) {
  return execFileSync('docker', ['exec', '-i', database, 'psql', '-U', 'zimdugoqa', '-d', 'zimdugoqa', '-v', 'ON_ERROR_STOP=1', '-XAtq'], { input: statement, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}

function snapshot(reportId, placeId, lockerName) {
  return JSON.parse(sql(
    "SELECT json_build_object(" +
    "'report', (SELECT json_build_object('id', id, 'status', status, 'placeId', applied_place_id, 'lockerId', applied_locker_id, 'rowDigest', md5(to_jsonb(r)::text)) FROM locker_reports r WHERE id=" + reportId + ")," +
    "'referencePlace', (SELECT json_build_object('id', id, 'rowDigest', md5(to_jsonb(p)::text)) FROM places p WHERE id=" + placeId + ")," +
    "'places', (SELECT count(*) FROM places), 'lockers', (SELECT count(*) FROM lockers), 'details', (SELECT count(*) FROM locker_details)," +
    "'candidateLockers', (SELECT count(*) FROM lockers WHERE name='" + lockerName + "')," +
    "'candidateDetails', (SELECT count(*) FROM locker_details d JOIN lockers l ON l.id=d.locker_id WHERE l.name='" + lockerName + "'));"
  ));
}

function redirect(response, expectedOrigin) {
  assert.equal(response.status(), 302, 'Expected local redirect');
  const url = new URL(response.headers().location, api);
  assert.equal(url.origin, expectedOrigin, 'Redirect must target the expected local service');
  return url;
}

async function csrf(response) {
  assert.equal(response.status(), 200, 'Expected administrator form');
  const match = (await response.text()).match(/<input\b(?=[^>]*\bname="_csrf")(?=[^>]*\bvalue="([^"]+)")[^>]*>/);
  assert.ok(match, 'CSRF control unavailable');
  return match[1];
}

async function submitReport(user, token, label) {
  const response = await user.post('/api/v1/locker-reports', {
    headers: { Authorization: 'Bearer ' + token },
    data: { roadAddress: prefix + ' ' + label, additionalInfo: 'Isolated QA approval fixture', latitude: 37.58, longitude: 126.997, indoorOutdoorType: 'INDOOR', lockerType: 'ETC', sizeTypes: ['SMALL'], locationConsentAgreed: true },
  });
  assert.equal(response.status(), 200, 'Synthetic report creation failed');
  const { reportId } = (await response.json()).data;
  assert.ok(Number.isSafeInteger(reportId) && reportId > 0);
  assert.equal(sql("SELECT count(*) FROM locker_reports WHERE id=" + reportId + " AND road_address='" + prefix + ' ' + label + "';"), '1', 'Backend did not write to the dedicated QA database');
  return reportId;
}

async function approve(admin, reportId, fields) {
  const url = '/admin/locker-reports/' + reportId;
  const token = await csrf(await admin.get(url));
  return admin.post(url + '/approve', { form: { _csrf: token, latitude: '37.58', longitude: '126.997', ...fields } });
}

async function publishReference(admin, reportId, placeName) {
  const path = '/admin/locker-reports/' + reportId;
  const translations = path + '/translations';
  const form = { _csrf: await csrf(await admin.get(translations)) };
  for (const [index, language] of ['ENGLISH', 'JAPANESE', 'SIMPLIFIED_CHINESE', 'TRADITIONAL_CHINESE'].entries()) {
    for (const [key, name] of [['placeTranslations', placeName], ['lockerTranslations', placeName + ' Locker']]) {
      form[key + '[' + index + '].language'] = language;
      form[key + '[' + index + '].name'] = name + ' ' + language;
      form[key + '[' + index + '].roadAddress'] = prefix + ' reference';
    }
  }
  const submitted = await admin.post(translations + '/all', { form });
  assert.equal(redirect(submitted, api).pathname, path);
  const final = await admin.post(path + '/approve-translations', { form: { _csrf: await csrf(await admin.get(path)) } });
  assert.equal(redirect(final, api).pathname, path);
}

async function observeDraftVisibility(client, lockerId, keyword) {
  const lookup = {
    search: '/api/v1/lockers/search?lat=37.58&lng=126.997&keyword=' + encodeURIComponent(keyword),
    suggest: '/api/v1/lockers/suggest?lat=37.58&lng=126.997&keyword=' + encodeURIComponent(keyword),
    pins: '/api/v1/lockers/pins?swLat=37.5795&swLng=126.9965&neLat=37.5805&neLng=126.9975&zoom=17',
  };
  const evidence = {};
  for (const [name, url] of Object.entries(lookup)) {
    const response = await client.get(url);
    assert.equal(response.status(), 200, name + ' unavailable');
    const { items } = (await response.json()).data;
    assert.ok(Array.isArray(items), name + ' items unavailable');
    const targetVisible = items.some(item => item.lockerId === lockerId ||
      (item.type === 'CLUSTER' && item.lockers?.some(locker => locker.lockerId === lockerId)));
    assert.equal(targetVisible, false, 'Unapproved fixture exposed in ' + name);
    evidence[name] = { http: 200, targetVisible, resultCount: items.length };
  }
  const detail = await client.get('/api/v1/lockers/' + lockerId + '?lat=37.58&lng=126.997');
  assert.equal(detail.status(), 404, 'Draft must not appear as public detail');
  return { ...evidence, detail: { http: detail.status() } };
}

const user = await request.newContext({ baseURL: api, maxRedirects: 0, extraHTTPHeaders: { 'Accept-Language': 'ko' } });
const admin = await request.newContext({ baseURL: api, maxRedirects: 0, extraHTTPHeaders: { 'Accept-Language': 'ko' } });
const guest = await request.newContext({ baseURL: api, maxRedirects: 0 });
try {
  assert.ok(logPath, 'Set ZIMDUGO_QA_BACKEND_LOG to the dedicated server log');
  await readFile(logPath);
  assert.equal(sql('SELECT current_database();'), 'zimdugoqa');

  const page = await user.get(redirect(await user.get('/oauth2/authorization/naver'), provider).href);
  const account = (await page.text()).match(/href="([^"]+account=A)"/);
  assert.ok(account, 'Synthetic account not available');
  const callback = redirect(await user.get(new URL(account[1].replaceAll('&amp;', '&'), provider).href), api);
  redirect(await user.get(callback.href), 'http://localhost:3000');
  const refresh = await user.post('/api/auth/refresh');
  assert.equal(refresh.status(), 200);
  const identity = (await refresh.json()).data;
  assert.equal(identity.email, 'qa-switch-a@example.test');

  const referenceReport = await submitReport(user, identity.accessToken, 'reference');
  const failingReport = await submitReport(user, identity.accessToken, 'target');
  const password = randomUUID().replaceAll('-', '');
  sql("CREATE EXTENSION IF NOT EXISTS pgcrypto; INSERT INTO admin_members (username,password,name,role,created_at) VALUES ('" + prefix + "',crypt('" + password + "',gen_salt('bf',10)),'QA Local Admin','ROLE_ADMIN',now());");
  const form = await admin.get('/admin/login');
  const login = await admin.post('/admin/login', { form: { username: prefix, password, _csrf: await csrf(form) } });
  assert.equal(redirect(login, api).pathname, '/admin');

  const existingName = prefix + '-existing';
  const candidateName = prefix + '-locker';
  const ref = await approve(admin, referenceReport, { placeName: existingName, lockerName: prefix + '-reference-locker', roadAddress: prefix + ' reference' });
  assert.equal(ref.status(), 302, 'Reference place creation failed');
  const placeId = Number(sql("SELECT id FROM places WHERE name='" + existingName + "';"));
  assert.ok(Number.isSafeInteger(placeId) && placeId > 0);
  const draft = snapshot(referenceReport, placeId, prefix + '-reference-locker');
  assert.equal(draft.report.status, 'TRANSLATION_REQUIRED');
  assert.equal(draft.candidateDetails, 1);

  const before = snapshot(failingReport, placeId, candidateName);
  assert.equal(before.report.status, 'SUBMITTED');
  assert.equal(before.report.lockerId, null);
  assert.equal(before.report.placeId, null);
  assert.equal(before.candidateLockers, 0);
  assert.equal(before.candidateDetails, 0);

  const duplicateFields = { placeName: existingName, lockerName: candidateName, roadAddress: prefix + ' target' };
  const approvalPath = '/admin/locker-reports/' + failingReport + '/approve';
  const guestForm = await csrf(await guest.get('/admin/login'));
  const denied = await guest.post(approvalPath, { form: { _csrf: guestForm, latitude: '37.58', longitude: '126.997', ...duplicateFields } });
  const guestRedirect = redirect(denied, api).pathname;
  assert.equal(guestRedirect, '/admin/login');
  const ordinaryUser = await user.get('/admin/locker-reports/' + failingReport, { headers: { Authorization: 'Bearer ' + identity.accessToken } });
  const ordinaryRedirect = redirect(ordinaryUser, api).pathname;
  assert.equal(ordinaryRedirect, '/admin/login');
  assert.deepEqual(snapshot(failingReport, placeId, candidateName), before);
  result.adminAuthorization = { guestPost: denied.status(), guestRedirect, ordinaryUserGet: ordinaryUser.status(), ordinaryRedirect, databaseUnchanged: true };

  const duplicate = await approve(admin, failingReport, duplicateFields);
  // A separate database session reads committed rows immediately after the HTTP response.
  const after = snapshot(failingReport, placeId, candidateName);
  const content = await duplicate.text();
  const body = duplicate.status() === 500 ? JSON.parse(content) : {};
  const inputPreserved = ['placeName', 'lockerName', 'roadAddress'].every(name => {
    const input = content.match(new RegExp('<input\\b[^>]*\\bname="' + name + '"[^>]*>', 'i'));
    return input?.[0].includes('value="' + duplicateFields[name] + '"');
  });
  const guidanceVisible = content.includes(conflictMessage);
  const candidateBehavior = duplicate.status() === 409 && guidanceVisible && inputPreserved;
  const same = JSON.stringify(before) === JSON.stringify(after);
  result.duplicate = { http: duplicate.status(), code: body.code ?? null, guidanceVisible, inputPreserved, productVerdict: candidateBehavior ? 'Pass' : 'Fail' };
  result.database = { verdict: same ? 'Pass' : 'Fail', before, after };

  const lines = (await readFile(logPath, 'utf8')).split(/\r?\n/);
  const marker = lines.findIndex(line => line.includes(existingName) && line.includes('already exists'));
  const nearby = marker < 0 ? [] : lines.slice(Math.max(0, marker - 4), marker + 1);
  const trace = nearby.map(line => line.match(/\[traceId:([0-9a-f-]+)\]/)).find(Boolean);
  result.constraint = {
    tracePrefix: trace?.[1].slice(0, 8) ?? null,
    sqlState23505: nearby.some(line => /\b23505\b/.test(line)),
    uniquePlaceName: nearby.some(line => line.includes('uk_places_name')),
    sameSyntheticPlace: marker >= 0
  };

  const normal = await approve(admin, failingReport, { placeName: prefix + '-unique', lockerName: candidateName, roadAddress: prefix + ' target' });
  const control = snapshot(failingReport, placeId, candidateName);
  result.normalControl = { http: normal.status(), state: control };
  assert.equal(normal.status(), 302, 'Unique-name control failed');
  assert.equal(control.report.status, 'TRANSLATION_REQUIRED');
  assert.ok(control.report.lockerId > 0);
  assert.deepEqual(control.referencePlace, before.referencePlace);
  assert.deepEqual([control.places - before.places, control.lockers - before.lockers, control.details - before.details], [1, 1, 1]);
  assert.deepEqual([control.candidateLockers, control.candidateDetails], [1, 1]);
  result.normalControl.beforePublication = await observeDraftVisibility(guest, control.report.lockerId, candidateName);

  // Repeat with a fresh place name, so the report status guard is tested separately from name uniqueness.
  const repeat = await approve(admin, failingReport, { ...duplicateFields, placeName: prefix + '-repeat' });
  const repeatPage = await admin.get(redirect(repeat, api).href);
  const repeatNotice = (await repeatPage.text()).includes('이미 검토된 보관함 제보입니다.');
  assert.equal(repeatNotice, true, 'Expected already-reviewed notice');
  assert.deepEqual(snapshot(failingReport, placeId, candidateName), control);
  result.repeatApproval = { http: repeat.status(), alreadyReviewedNotice: repeatNotice, databaseUnchanged: true };

  await publishReference(admin, referenceReport, existingName);
  const previousPlace = JSON.parse(sql("SELECT to_jsonb(p)::text FROM places p WHERE id=" + placeId + ";"));
  assert.equal(previousPlace.publication_status, 'ACTIVE', 'Existing place fixture must be selectable');
  const reportForExisting = await submitReport(user, identity.accessToken, 'existing-place');
  const existingLocker = prefix + '-selected-locker';
  const beforeExisting = snapshot(reportForExisting, placeId, existingLocker);
  const existing = await approve(admin, reportForExisting, { existingPlaceId: String(placeId), lockerName: existingLocker, roadAddress: prefix + ' existing-place' });
  assert.equal(redirect(existing, api).pathname, '/admin/locker-reports/' + reportForExisting);
  const afterExisting = snapshot(reportForExisting, placeId, existingLocker);
  assert.equal(afterExisting.report.status, 'TRANSLATION_REQUIRED');
  assert.equal(afterExisting.report.placeId, placeId);
  assert.ok(afterExisting.report.lockerId > 0);
  assert.deepEqual(afterExisting.referencePlace, beforeExisting.referencePlace);
  assert.deepEqual([afterExisting.places - beforeExisting.places, afterExisting.lockers - beforeExisting.lockers, afterExisting.details - beforeExisting.details], [0, 1, 1]);
  assert.deepEqual([afterExisting.candidateLockers, afterExisting.candidateDetails], [1, 1]);
  result.existingPlace = { http: existing.status(), previousPlaceActive: true, before: beforeExisting, after: afterExisting };

  assert.equal(duplicate.status(), expectedHttp, 'Duplicate-name HTTP differs from chosen comparison version');
  if (expectedHttp === 500) assert.equal(body.code, 'COMMON-500');
  else assert.ok(candidateBehavior, 'Conflict response must display guidance and preserve form data');
  assert.ok(result.constraint.tracePrefix && result.constraint.sqlState23505 && result.constraint.uniquePlaceName && result.constraint.sameSyntheticPlace, 'Missing correlated constraint record');
  assert.deepEqual(after, before, 'Partial database changes after failed approval');
} catch (error) {
  result.testError = error.message.split('\n')[0];
  process.exitCode = 1;
} finally {
  await Promise.all([user.dispose(), admin.dispose(), guest.dispose()]);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}
