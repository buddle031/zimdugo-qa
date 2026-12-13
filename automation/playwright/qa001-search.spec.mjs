import { expect, test } from '@playwright/test';

const searchPath = '/api/v1/lockers/search';
const origin = 'http://localhost:31873';
const names = { QAAlpha: 'QAAlpha Locker', QABeta: 'QABeta Locker' };

function responseFor(keyword) {
  const id = keyword === 'QAAlpha' ? 501 : 502;
  return {
    code: 'S200', status: 200, message: 'common.ok',
    data: {
      count: 1,
      bounds: { swLat: 37.49, swLng: 127.01, neLat: 37.51, neLng: 127.04 },
      items: [{ type: 'LOCKER', placeId: id, placeName: keyword,
        lockerId: id, lockerName: names[keyword], lockerType: 'SUBWAY',
        roadAddress: 'Synthetic address', minPrice: 2000, distanceMeters: 120,
        latitude: 37.4979, longitude: 127.0276, updatedAt: '2026-08-01T00:00:00',
        isFavorite: false, lockers: [] }],
    },
  };
}

async function mockSearch(context, events, delayedKeyword, gate) {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const keyword = url.searchParams.get('keyword');
    const isSearch = url.pathname === searchPath && Object.hasOwn(names, keyword);
    if (isSearch) {
      events.push({ event: 'request', keyword });
      if (keyword === delayedKeyword) await gate;
    }
    try {
      await route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' },
        json: isSearch ? responseFor(keyword) : { code: 'S200', status: 200, data: { count: 0, items: [] } },
      });
      if (isSearch) events.push({ event: 'response sent', keyword });
    } catch {
      if (isSearch) events.push({ event: 'cancelled', keyword });
    }
  });
}

async function switchToBeta(page) {
  await page.evaluate(() => {
      // Same document URL transition, used when the missing map SDK blocks the search toolbar.
      history.pushState({ ...history.state }, '', '/search?q=QABeta');
      dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    });
}

test('TC-09 | late search response does not overwrite the latest list', async ({ context, page }, info) => {
  const events = [];
  page.on('requestfailed', req => {
    const url = new URL(req.url());
    if (url.pathname === searchPath && url.searchParams.get('keyword') === 'QAAlpha') {
      events.push({ event: 'browser request failed', keyword: 'QAAlpha', reason: req.failure()?.errorText ?? null });
    }
  });
  let releaseAlpha;
  const gate = new Promise(resolve => { releaseAlpha = resolve; });
  await mockSearch(context, events, 'QAAlpha', gate);
  try {
    await page.goto('/search?q=QAAlpha', { waitUntil: 'domcontentloaded' });
    await expect.poll(() => events).toContainEqual({ event: 'request', keyword: 'QAAlpha' });
    const loader = page.getByLabel('검색 결과 불러오는 중');
    const loadingA = await loader.isVisible().catch(() => false);
    await switchToBeta(page);
    await expect.poll(() => events).toContainEqual({ event: 'request', keyword: 'QABeta' });
    await expect(page.getByText('QABeta Locker', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/QABeta에 대한 검색 결과/).first()).toBeVisible();
    const finalResponse = page.waitForResponse(r => new URL(r.url()).searchParams.get('keyword') === 'QAAlpha' && new URL(r.url()).pathname === searchPath, {timeout: 5000}).catch(() => null);
    releaseAlpha();
    const delivered = Boolean(await finalResponse);
    await expect(page.getByText('QABeta Locker', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('QAAlpha Locker', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/QABeta에 대한 검색 결과/).first()).toBeVisible();
    await expect(loader).toHaveCount(0);
    await info.attach('observations', { body: JSON.stringify({ events, loadingA, lateResponseDelivered: delivered, mapPinsChecked: false }), contentType: 'application/json' });
    const cancelled = events.some(event => event.event === 'browser request failed' && /abort|cancel/i.test(event.reason ?? ''));
    expect(delivered || cancelled, 'No browser evidence that A completed or was cancelled').toBe(true);
  } finally {
    releaseAlpha();
    await info.attach('network-order', { body: JSON.stringify(events), contentType: 'application/json' });
  }
});


test('TC-08 | distinguishes a pending search from its previous results', async ({ context, page }, info) => {
  const events = [];
  let releaseBeta;
  const gate = new Promise(resolve => { releaseBeta = resolve; });
  const betaTitle = page.getByText(/QABeta에 대한 검색 결과/).first();
  const alphaLocker = page.getByText('QAAlpha Locker', { exact: true }).first();
  const loader = page.getByLabel('검색 결과 불러오는 중');
  await mockSearch(context, events, 'QABeta', gate);
  try {
    await page.goto('/search?q=QAAlpha', { waitUntil: 'domcontentloaded' });
    await expect(alphaLocker).toBeVisible();
    await switchToBeta(page);
    await expect.poll(() => events).toContainEqual({ event: 'request', keyword: 'QABeta' });
    const pending = {
      betaTitleVisible: await betaTitle.isVisible(),
      previousResultVisible: await alphaLocker.isVisible(),
      loadingVisible: await loader.isVisible(),
    };
    if (pending.betaTitleVisible && pending.previousResultVisible && !pending.loadingVisible) {
      await info.attach('pending-mismatch', { body: await page.screenshot(), contentType: 'image/png' });
    }
    releaseBeta();
    await expect(page.getByText('QABeta Locker', { exact: true }).first()).toBeVisible();
    await expect(betaTitle).toBeVisible();
    await expect(alphaLocker).toHaveCount(0);
    await info.attach('pending-search', { body: JSON.stringify(pending), contentType: 'application/json' });
    expect(pending.betaTitleVisible && pending.previousResultVisible && !pending.loadingVisible,
      'Pending title must not present the previous result as a completed new result').toBe(false);
  } finally {
    releaseBeta();
    await info.attach('network-order', { body: JSON.stringify(events), contentType: 'application/json' });
  }
});
