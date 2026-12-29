import { expect, test } from '@playwright/test';

async function mockAuth(page, role, first = false) {
  let signedIn = false;
  const user = { id: 7, full_name: role === 'admin' ? 'Test Administrator' : 'Test Intern',
    email: 'test@example.com', is_active: true, role, must_change_password: first,
    intern_profile: role === 'intern' ? { department: { name: 'AI' }, total_days: 60,
      current_day: 21, completed_days: 20, remaining_days: 40, joining_date: '2026-12-09',
      end_date: '2027-02-06', duration: '60 Days' } : null };
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const respond = (status, json) => route.fulfill({ status, json });
    if (path.endsWith('/browser/login')) {
      if (request.postDataJSON().password !== 'temporary-test-password') return respond(401, {});
      signedIn = true;
      return respond(200, { user, expires_in: 1800 });
    }
    if (!signedIn) return respond(401, {});
    if (path.endsWith('/me')) return respond(200, user);
    if (path.endsWith('/browser/change-password')) {
      user.must_change_password = false;
      return respond(200, { user, expires_in: 1800 });
    }
    if (path.endsWith('/logout')) {
      signedIn = false;
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith('/admin/summary')) return respond(200, { total_interns: 7, active_interns: 5, inactive_interns: 2 });
    return respond(404, {});
  });
}
async function login(page, password = 'temporary-test-password') {
  await page.getByLabel('Email address').fill('test@example.com');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('signed-out routes redirect; admin login, refresh, role guard, logout', async ({ page }) => {
  await mockAuth(page, 'admin');
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login$/);
  await login(page, 'invalid');
  await expect(page.getByRole('alert')).toContainText('Incorrect email');
  await login(page);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Test Administrator' })).toBeVisible();
  await expect(page.locator('.admin-stat').filter({ hasText: 'Total interns' })).toContainText('7');
  await page.goto('/intern');
  await expect(page).toHaveURL(/\/admin$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Test Administrator' })).toBeVisible();
  await expect(page.getByText('Design preview · Sample data')).toHaveCount(0);
  await expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/admin/settings');
  await expect(page).toHaveURL(/\/login$/);
});

test('intern first login is enforced and dashboard uses real identity fields', async ({ page }) => {
  await mockAuth(page, 'intern', true);
  await page.goto('/');
  await login(page);
  await expect(page).toHaveURL(/\/change-password$/);
  await page.goto('/intern/profile');
  await expect(page).toHaveURL(/\/change-password$/);
  await page.getByLabel('Current password').fill('temporary-test-password');
  await page.getByLabel('New password', { exact: true }).fill('replacement-password');
  await page.getByLabel('Confirm new password').fill('not-the-same-password');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByRole('alert')).toContainText('do not match');
  await page.getByLabel('Confirm new password').fill('replacement-password');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page).toHaveURL(/\/intern$/);
  await expect(page.getByRole('heading', { name: 'Test Intern!' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Internship Day: 21 / 60' })).toBeVisible();
  await expect(page.getByText('Work tracking is not connected yet.')).toBeVisible();
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/intern$/);
  await page.getByRole('link', { name: 'Profile', exact: true }).click();
  await expect(page.getByText('2026-12-09')).toBeVisible();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Change password' })).toBeVisible();
});

test('production build does not expose sample workspace routes', async ({ page }) => {
  await mockAuth(page, 'intern');
  await page.goto('/preview/intern');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
