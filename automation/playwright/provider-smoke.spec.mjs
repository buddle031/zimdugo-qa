import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';

const callback = 'http://localhost:18149/login/oauth2/code/naver';
const challenge = createHash('sha256').update('synthetic-fixture-verifier').digest('base64url');

function authorizeUrl(overrides = {}) {
  return '/authorize?' + new URLSearchParams({
    client_id: 'qa-local-naver', response_type: 'code', redirect_uri: callback,
    state: 'synthetic-smoke-state', code_challenge_method: 'S256', code_challenge: challenge,
    ...overrides,
  });
}

test('synthetic provider exposes both isolated account fixtures', async ({ page }) => {
  const response = await page.goto(authorizeUrl());
  expect(response.status()).toBe(200);
  await expect(page.getByRole('heading', {name: 'Select a QA account'})).toBeVisible();
  await expect(page.getByRole('link', {name: 'QA account A'})).toHaveAttribute('href', /[?&]account=A$/);
  await expect(page.getByRole('link', {name: 'QA account B'})).toHaveAttribute('href', /[?&]account=B$/);
});

test('synthetic provider rejects a callback outside the fixture', async ({ request }) => {
  const response = await request.get(authorizeUrl({redirect_uri: 'http://localhost:18148/login/oauth2/code/naver'}));
  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({error: 'invalid_request'});
});
