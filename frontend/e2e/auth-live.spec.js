import { expect, test } from '@playwright/test';

test.skip(process.env.RUN_AUTH_E2E !== '1', 'Requires disposable PostgreSQL and live FastAPI.');
test.describe.configure({ retries: 0 });
test.use({ trace: 'off' });

async function login(page, email, password) {
  await page.goto('/');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('real admin session, database summary, refresh, logout', async ({ page, context }) => {
  await login(page, 'browser-admin@example.com', process.env.AUTH_E2E_ADMIN_PASSWORD);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Browser Administrator' })).toBeVisible();
  await expect(page.locator('.admin-stat').filter({ hasText: 'Total interns' })).toContainText('1');
  const active = page.getByRole('button', { name: '1 active accounts', exact: true });
  await expect(active).toBeVisible({timeout:20000});
  await active.click();
  const overview = page.getByRole('region', { name: 'Organization activity' });
  await expect(overview.locator('.island-department-row')).toHaveCount(6);
  await expect(overview.getByRole('progressbar', { name: 'Artificial Intelligence enabled accounts' })).toHaveAttribute('aria-valuenow', '100');
  await page.keyboard.press('Escape');
  const cookie = (await context.cookies()).find((item) => item.name === 'intersphere_session');
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe('Strict');
  expect(await page.evaluate(() => document.cookie)).not.toContain('intersphere_session');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Browser Administrator' })).toBeVisible();
  await page.goto('/intern');
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await context.request.get('/api/v1/auth/me')).status()).toBe(401);
});

test('real temporary password gate, password rotation and database profile', async ({ page, context }) => {
  await login(page, 'browser-intern@example.com', process.env.AUTH_E2E_INTERN_PASSWORD);
  await expect(page).toHaveURL(/\/change-password$/);
  expect((await context.request.get('/api/v1/intern/profile')).status()).toBe(403);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Change your password' })).toBeVisible();
  await page.getByLabel('Current password').fill(process.env.AUTH_E2E_INTERN_PASSWORD);
  await page.getByLabel('New password', { exact: true }).fill(process.env.AUTH_E2E_NEW_PASSWORD);
  await page.getByLabel('Confirm new password').fill(process.env.AUTH_E2E_NEW_PASSWORD);
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page).toHaveURL(/\/intern$/);
  await expect(page.getByRole('heading', { name: 'Browser Intern!' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Internship Day: (21|22) \/ 60/ })).toBeVisible({timeout:20000});
  expect((await context.request.get('/api/v1/admin/summary')).status()).toBe(403);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/intern$/);
});
