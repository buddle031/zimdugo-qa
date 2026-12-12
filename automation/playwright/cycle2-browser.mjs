import { chromium, firefox, webkit, devices } from '@playwright/test';
import assert from 'node:assert/strict';

const app = 'http://localhost:3000';
const api = 'http://localhost:18149';
const provider = 'http://localhost:18249';
const allowedOrigins = new Set([app, api, provider]);
const results = {};

for (const [name, engine, options] of [
  ['Edge', chromium, { channel: 'msedge' }],
  ['Firefox', firefox, {}],
  ['WebKit', webkit, {}],
]) {
  if (process.argv.includes('--search-only') && name !== 'Edge') continue;
  let browser;
  try {
    browser = await engine.launch(options);
    const context = await browser.newContext({
      viewport: { width: 412, height: 860 }, locale: 'ko-KR', serviceWorkers: 'block',
      ...(name === 'Edge' ? devices['Pixel 7'] : {}),
    });
    await context.route('**/*', route => (
      allowedOrigins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort()
    ));
    const page = await context.newPage();
    const outcome = results[name] = { version: browser.version(), viewport: page.viewportSize() };
    try {
      if (process.argv.includes('--search-only')) throw Error('Account probe skipped by option');
      await page.goto(app + '/my/reports', { waitUntil: 'domcontentloaded', timeout: 20000 });
      await page.waitForURL(url => ['/', '/login'].includes(url.pathname), { timeout: 10000 });
      outcome.guestRoute = new URL(page.url()).pathname;
      await page.goto(app + '/login?returnPath=%2Fmy%2Freports', { waitUntil: 'domcontentloaded', timeout: 16000 });
      const callback = context.waitForEvent('page');
      await page.getByRole('link', { name: /네이버 1초 로그인/ }).click({ timeout: 12000 });
      const popup = await callback;
      const closed = popup.waitForEvent('close');
      await popup.getByRole('link', { name: 'QA account A', exact: true }).click({ timeout: 12000 });
      await closed;
      await page.getByText('QA Switch Report A', { exact: true }).waitFor({ state: 'visible', timeout: 12000 });
      outcome.restore = { path: new URL(page.url()).pathname, ownReportVisible: true, simulatedOAuth: true };
      assert.equal(outcome.restore.path, '/my/reports');
    } catch (error) {
      outcome.accountProbe = error.message.split('\n')[0];
    }

    if (name === 'Edge') {
      let searchTimeline = [];
      try {
        await page.goto(app + '/', { waitUntil: 'domcontentloaded', timeout: 17000 });
        const openSearch = async () => {
          const input = page.getByRole('textbox', { name: /검색/ }).first();
          const fallback = page.getByRole('button', { name: /검색어 입력/ }).first();
          await input.or(fallback).first().click({ timeout: 10000 });
          return page.locator('input:not([readonly])').filter({ visible: true }).first();
        };
        let releaseA;
        let resolveA;
        const held = new Promise(resolve => { releaseA = resolve; });
        const aArrived = new Promise(resolve => { resolveA = resolve; });
        const timeline = searchTimeline;
        await page.route(/\/api\/v1\/lockers\/search\?/, async route => {
          const url = new URL(route.request().url());
          assert.equal(url.origin, api);
          const keyword = url.searchParams.get('keyword');
          if (keyword === 'Orchid') {
            const response = await route.fetch();
            timeline.push({ event: 'hold', keyword, status: response.status() });
            resolveA();
            await held;
            try {
              await route.fulfill({ response });
              timeline.push({ event: 'released', keyword });
            } catch {
              timeline.push({ event: 'cancelled', keyword });
            }
          } else {
            await route.continue();
          }
        });
        try {
          let search = await openSearch();
          await search.fill('Orchid', { timeout: 8000 });
          await search.press('Enter');
          await Promise.race([aArrived, page.waitForTimeout(8000).then(() => { throw Error('No Orchid search request'); })]);
          const bResponse = page.waitForResponse(resp => {
            const url = new URL(resp.url());
            return url.origin === api && url.pathname.endsWith('/search') && url.searchParams.get('keyword') === 'Birch';
          }, { timeout: 10000 }).catch(() => null);
          search = await openSearch();
          await search.fill('Birch', { timeout: 8000 });
          await search.press('Enter');
          const response = await bResponse;
          assert.ok(response, 'Birch response not observed');
          timeline.push({ event: 'received', keyword: 'Birch', status: response.status() });
          const beforeLateA = await page.locator('body').innerText();
          releaseA();
          await page.waitForTimeout(1600);
          outcome.search = {
            timeline, beforeLateAShowsPriorName: beforeLateA.includes('QA Orchid Locker'), keyword: new URL(page.url()).searchParams.get('q'),
            orchidVisible: await page.getByText('QA Orchid Locker', { exact: true }).first().isVisible(),
            birchVisible: await page.getByText('QA Birch Locker', { exact: true }).first().isVisible(),
            mapPinAssertion: 'not recorded',
          };
          assert.equal(outcome.search.keyword, 'Birch');
          assert.equal(outcome.search.orchidVisible, false);
          assert.equal(outcome.search.birchVisible, true);
        } finally {
          releaseA();
        }
      } catch (error) {
        outcome.search = { ...outcome.search, timeline: searchTimeline, error: error.message.split('\n')[0], mapPinAssertion: 'not recorded' };
        }
        try {
          const failed = page.waitForEvent('requestfailed', { predicate: req => req.url().includes('/lockers/search?') && req.url().includes('QACedar'), timeout: 10000 }).catch(() => null);
          await context.setOffline(true);
          const startSearch = async () => {
            await page.getByRole('textbox', { name: /검색/ }).first().click({ timeout: 7000 });
            const input = page.locator('input:not([readonly])').filter({ visible: true }).first();
            await input.fill('QACedar', { timeout: 7000 });
            await input.press('Enter');
          };
          await startSearch();
          const rejected = await failed;
          assert.ok(rejected, 'Offline search failure was not observed');
          const body = await page.locator('body').innerText();
          await context.setOffline(false);
          const restored = await page.goto(app + '/search?q=QACedar', { waitUntil: 'domcontentloaded', timeout: 20000 });
          await page.getByText(/QACedar 001/).first().waitFor({ state:'visible',timeout:10000 });
          outcome.offline={ failure:rejected.failure()?.errorText, showsEmpty:body.includes('검색 결과가 없어요'), recovered:restored?.status() };
        } catch (error) {
          outcome.offline={ error:error.message.split('\n')[0] };
        } finally {
          await context.setOffline(false);
      }
    }
  } catch (error) {
    results[name] = { launchError: error.message.split('\n')[0] };
  } finally {
    await browser?.close();
  }
}
console.log(JSON.stringify(results, null, 2));


const incomplete = Object.values(results).some(result =>
  result.launchError ||
  (result.accountProbe && !process.argv.includes('--search-only')) ||
  result.search?.error ||
  result.offline?.error
);
if (incomplete) {
  console.error('Incomplete browser checks. Inspect the JSON observations.');
  process.exitCode = 2;
}
