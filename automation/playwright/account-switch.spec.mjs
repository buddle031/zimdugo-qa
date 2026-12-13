import { expect, request, test } from '@playwright/test';

const app = 'http://localhost:' + (process.env.ZIMDUGO_QA_APP_PORT ?? '3000');
const api = 'http://localhost:' + (process.env.ZIMDUGO_QA_BACKEND_PORT ?? '18149');
const provider = 'http://localhost:' + (process.env.ZIMDUGO_QA_OAUTH_PORT ?? '18249');
const accounts = {
  A: { email:'qa-switch-a@example.test', lockerId:1, locker:'QA Orchid Locker', report:'QA Switch Report A', detail:'QA detail for account A', reportCount:Number(process.env.ZIMDUGO_QA_EXPECT_A_REPORTS ?? 1) },
  B: { email:'qa-switch-b@example.test', lockerId:3, locker:'QA Birch Locker', report:'QA Switch Report B', detail:'QA detail for account B', reportCount:2 },
};
const favoritesPath = '/api/v1/me/favorite-lockers';
const reportsPath = '/api/v1/me/locker-reports';
const redirect = response => {
  expect(response.status()).toBe(302);
  return new URL(response.headers().location, api);
};

async function seedAccount(label) {
  const fixture = accounts[label];
  const client = await request.newContext({baseURL:api, maxRedirects:0, extraHTTPHeaders:{'Accept-Language':'ko'}});
  try {
    const authorize = redirect(await client.get('/oauth2/authorization/naver'));
    expect(authorize.origin).toBe(provider);
    const identityPage = await client.get(authorize.href);
    expect(identityPage.ok()).toBeTruthy();
    const choose = new RegExp('href="([^"]+account=' + label + ')"').exec(await identityPage.text());
    expect(choose, 'local provider account link').toBeTruthy();
    const callback = redirect(await client.get(new URL(choose[1].replaceAll('&amp;', '&'), provider).href));
    expect(callback.origin).toBe(api);
    const applicationCallback = redirect(await client.get(callback.href));
    expect(applicationCallback.origin).toBe(app);
    expect([...applicationCallback.searchParams.values()]).toContain('LOGIN_SUCCESS');

    const refreshed = await client.post('/api/auth/refresh');
    expect(refreshed.ok()).toBeTruthy();
    const auth = (await refreshed.json()).data;
    expect(auth.email).toBe(fixture.email);
    const headers = { Authorization: 'Bearer ' + auth.accessToken };

    const favoriteResponse = await client.get(favoritesPath, {headers});
    expect(favoriteResponse.ok()).toBeTruthy();
    const favoriteIds = (await favoriteResponse.json()).data.items.map(item => item.lockerId);
    if (!favoriteIds.includes(fixture.lockerId)) {
      expect((await client.post(favoritesPath + '/' + fixture.lockerId, {headers})).ok()).toBeTruthy();
    }

    const historyResponse = await client.get(reportsPath, {headers});
    expect(historyResponse.ok()).toBeTruthy();
    const history = (await historyResponse.json()).data;
    const reports = label === 'A' ? [fixture.report] : [fixture.report, 'QA Switch Report B Extra'];
    for (const roadAddress of reports) {
      if (history.items.some(item => item.roadAddress === roadAddress)) continue;
      const created = await client.post('/api/v1/locker-reports', {headers,data:{
        roadAddress,
        additionalInfo:fixture.detail,
        latitude:37.56,
        longitude:label === 'A' ? 126.98 : 126.99,
        indoorOutdoorType:'INDOOR',
        lockerType:'ETC',
        sizeTypes:['SMALL'],
        locationConsentAgreed:true,
      }});
      expect(created.ok()).toBeTruthy();
    }
    return auth.userId;
  } finally {
    await client.dispose();
  }
}

async function loginFromScreen(page, label) {
  const refreshed = page.waitForResponse(response => response.url() === api + '/api/auth/refresh'
    && response.request().method() === 'POST' && response.ok());
  const nextPopup = page.waitForEvent('popup');
  await page.getByRole('link', {name:/네이버 1초 로그인/}).click();
  const popup = await nextPopup;
  const closed = popup.waitForEvent('close');
  await popup.getByRole('link', {name:'QA account ' + label, exact:true}).click();
  await closed;
  await expect(page).toHaveURL(/\/settings(?:[?#]|$)/);
  await expect(page.getByRole('textbox', {name:'이메일', exact:true})).toHaveValue(accounts[label].email);
  return (await (await refreshed).json()).data;
}

async function assertSummary(page, auth, label) {
  const fixture = accounts[label];
  expect(auth.email).toBe(fixture.email);
  // This page does not render the summary endpoint. Use the access token
  // returned to the same browser's login flow to check the server totals.
  const response = await page.request.get(api + '/api/v1/me/summary', {
    headers: { Authorization: 'Bearer ' + auth.accessToken, 'Accept-Language':'ko' },
  });
  expect(response.status()).toBe(200);
  const { data } = await response.json();
  expect(data).toMatchObject({favoriteLockerCount:1, lockerReportCount:fixture.reportCount});
}

async function assertReportDetail(page, own, other) {
  const fixture = accounts[own];
  await page.getByText(fixture.report, {exact:true}).click();
  const detail = page.getByRole('dialog', {name:/제보 상세/});
  await expect(detail.getByText(fixture.detail, {exact:true})).toBeVisible();
  await expect(detail.getByText(accounts[other].detail, {exact:true})).toHaveCount(0);
  if (own === 'B') {
    await test.info().attach('b-report-detail', {body:await page.screenshot(),contentType:'image/png'});
  }
  await detail.getByRole('button', {name:'닫기', exact:true}).click();
  await expect(detail).toBeHidden();
}
async function returnToSettings(page) {
  await page.getByRole('button', {name:/뒤로가기|뒤로/}).click();
  await expect(page).toHaveURL(/\/settings(?:[?#]|$)/);
}

async function assertList(page, label, other, menu, fixtureKey, checkReload) {
  await page.getByRole('button', {name:menu, exact:true}).click();
  const expected = page.getByText(accounts[label][fixtureKey], {exact:true});
  const unexpected = page.getByText(accounts[other][fixtureKey], {exact:true});
  await expect(expected).toBeVisible();
  await expect(unexpected).toHaveCount(0);
  if (checkReload) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(expected).toBeVisible();
    await expect(unexpected).toHaveCount(0);
    await test.info().attach('b-' + fixtureKey, {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  }
  if (fixtureKey === 'report') await assertReportDetail(page,label,other);
  await returnToSettings(page);
}

test('TC-19 — 같은 브라우저의 A 로그아웃 후 B에 A 즐겨찾기와 제보가 남지 않는다', async ({context,page}) => {
  await test.step('서로 다른 계정 데이터를 실제 테스트 API에 준비', async () => {
    const a = await seedAccount('A');
    const b = await seedAccount('B');
    expect(a).not.toBe(b);
  });

  await context.grantPermissions(['geolocation'], {origin:app});
  await context.setGeolocation({latitude:37.55, longitude:126.97});
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return [app, api, provider].includes(url.origin) ? route.continue() : route.abort();
  });

  await test.step('A로 로그인하고 A의 즐겨찾기와 제보가 실제 표시되는지 확인', async () => {
    await page.goto('/login?returnPath=%2Fsettings');
    await assertSummary(page, await loginFromScreen(page, 'A'), 'A');
    await assertList(page, 'A', 'B', '즐겨찾기', 'locker', false);
    await assertList(page, 'A', 'B', '제보 히스토리', 'report', false);
  });

  await test.step('A 로그아웃 후 같은 페이지와 브라우저 컨텍스트에서 B 로그인', async () => {
    await page.getByRole('button', {name:'로그아웃', exact:true}).click();
    await page.getByRole('button', {name:'예', exact:true}).click();
    await expect(page).toHaveURL(app + '/');
    await page.getByRole('button', {name:'프로필', exact:true}).click();
    await expect(page).toHaveURL(app + '/settings');
    await expect(page.getByRole('textbox', {name:'이메일', exact:true})).toHaveValue('게스트');
    await expect(page.getByRole('button', {name:'즐겨찾기', exact:true})).toHaveCount(0);
    await expect(page.getByRole('button', {name:'제보 히스토리', exact:true})).toHaveCount(0);
    const login = page.getByRole('button', {name:'로그인', exact:true});
    await expect(login).toBeVisible();
    await login.click();
    await assertSummary(page, await loginFromScreen(page, 'B'), 'B');
  });

  await test.step('B의 두 목록과 새로고침 후 두 목록에서 A 데이터 미표시 확인', async () => {
    await assertList(page, 'B', 'A', '즐겨찾기', 'locker', true);
    await assertList(page, 'B', 'A', '제보 히스토리', 'report', true);
  });
});
