import { expect, test } from '@playwright/test';

async function mockAuth(page, role, first = false, control = {}) {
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
    if (path.endsWith('/admin/summary')) {
      control.requests = (control.requests || 0) + 1;
      if (control.fail) return respond(503, {});
      const active = control.active ?? 5;
      return respond(200, { total_interns: 7, active_interns: active, inactive_interns: 7 - active,
        departments: [{ id: 1, code: 'ai', name: 'Artificial Intelligence', is_active: true, total_interns: 7, active_interns: active }],
        as_of: '2026-12-29T12:00:00Z' });
    }
    // Work APIs now exist in Phase 4; isolate the authentication/account snapshot
    // tests with the real response contract rather than expecting a placeholder.
    if (path.endsWith('/intern/work/current')) return respond(200, {
      server_time:'2026-12-29T12:00:00Z',organization_date:'2026-12-29',timezone:'Asia/Kolkata',
      status:'not_checked_in',attendance_status:'unmarked',can_check_in:true,requires_attention:false,
      productive_seconds:0,break_seconds:0,target_seconds:28800,remaining_seconds:28800,
      completion_percentage:0,target_met:false,session:null,sessions:[],events:[]
    });
    if (path.endsWith('/admin/work/summary')) return respond(200, {
      server_time:'2026-12-29T12:00:00Z',organization_date:'2026-12-29',
      eligible:5,active:0,on_break:0,not_checked_in:5,checked_out:0,attention:0,targets_met:0,productive_seconds:0,attendance:{absent:0},events:[]
    });
    if (path.endsWith('/assessments/dashboard')) return respond(200, {organization_date:'2026-12-29',provider_mode:'unavailable',events:[],next:null,summary:{upcoming:0,due:0,overdue:0,in_progress:0,submitted:0,evaluation_pending:0,completed:0,bypassed:0,total:0,applicable:0,completion_percentage:null,evaluated:0,sync_failed:0,average_percentage:null,highest_percentage:null,score_provider:'unavailable'}});
    if (path.endsWith('/admin/departments/1')) return respond(200,{id:1,name:'Artificial Intelligence',code:'ai',is_active:true,
      total_interns:7,active_interns:control.active??5,description:null});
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
  await expect(page.locator('main').getByRole('button',{name:'Check in',exact:true})).toBeEnabled();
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

test('admin snapshot is shared across routes and reconciles after API failure', async ({ page }) => {
  const control = {};
  await mockAuth(page, 'admin', false, control);
  await page.goto('/');
  await login(page);
  const primary = page.getByRole('button', { name: '5 active accounts', exact: true });
  await expect(primary).toBeVisible();
  await expect(page.locator('.admin-stat').filter({ has: page.getByText('Active accounts', { exact: true }) })).toContainText('5');
  await primary.click();
  const panel = page.getByRole('region', { name: 'Organization activity' });
  await expect(panel).toContainText('Artificial Intelligence');
  await expect(panel.getByRole('button', { name: 'Try sample activities' })).toHaveCount(0);
  await panel.getByRole('link', { name: 'Artificial Intelligence' }).click();
  await expect(page.locator('main .management-tile')).toContainText('5Active accounts');
  expect(control.requests).toBeLessThanOrEqual(2); // React dev Strict Mode may mount twice.
  control.fail = true;
  await primary.click();
  await panel.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Updates unavailable', exact: true })).toBeVisible();
  await expect(panel).toContainText('Last known snapshot');
  control.fail = false;
  control.active = 6;
  await panel.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByRole('button', { name: '6 active accounts', exact: true })).toBeVisible();
  await expect(page.locator('main .management-tile')).toContainText('6Active accounts');
});


test('cold start wake page recovers automatically to login without unsafe retry', async ({ page }) => {
  let reads = 0;
  await page.route('**/api/v1/auth/me', async route => {
    reads++;
    if (reads === 1) return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Application loading</p>' });
    return route.fulfill({ status: 401, json: { detail: 'Not authenticated' } });
  });
  await page.goto('/login');
  await expect(page.getByText('Starting your workspace…')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible({ timeout: 10000 });
  expect(reads).toBe(2);
});
