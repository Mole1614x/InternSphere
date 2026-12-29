import { expect, test } from '@playwright/test';

test('intern dashboard follows the approved design and uses eight-hour progress', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T09:41:00Z'));
  await page.goto('/preview/intern');
  await expect(page).toHaveURL(/\/preview\/intern$/);
  await expect(page.getByRole('heading', { name: 'Alex!' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Next up', exact: true })).toBeVisible();
  await expect(page.locator('.workspace-clock')).toHaveText('09:41 AM');
  await expect(page.locator('.clock-accent')).toHaveText('0');
  await expect(page.locator('.clock-accent')).toHaveCSS('color', 'rgb(230, 0, 35)');
  await expect(page.locator('.workspace-clock')).toHaveCSS('color', 'rgb(11, 30, 49)');
  await expect(page.getByRole('progressbar', { name: 'Daily productive working hours' })).toHaveAttribute('aria-valuenow', '56');
  const pill = await page.getByRole('button', { name: 'Internship Day: 21 / 60' }).boundingBox();
  expect(Math.abs(pill.x + pill.width / 2 - 720)).toBeLessThan(3);
  expect(pill.y).toBeLessThan(35);
  await expect(page.getByText('Design preview · Sample data')).toBeVisible();
});

test('Dynamic Island toggles, supports keyboard and outside dismissal, and does not overlap greeting', async ({ page }) => {
  await page.goto('/preview/intern');
  const trigger = page.getByRole('button', { name: 'Internship Day: 21 / 60' });
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Completed days')).toBeHidden();
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Completed days')).toBeVisible();
  await expect(page.getByText('Remaining days')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Overall internship progress' })).toHaveAttribute('aria-valuenow', '33');
  await expect.poll(async () => {
    const panel = await page.locator('.island-panel').boundingBox();
    const greeting = await page.locator('.workspace-hero').boundingBox();
    return panel.y + panel.height <= greeting.y;
  }).toBeTruthy();
  await page.keyboard.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('heading', { name: 'Alex!' }).click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.click();
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

test('navigation and both role previews are functional', async ({ page }) => {
  await page.goto('/preview/intern');
  await page.getByRole('link', { name: 'View details' }).click();
  await expect(page.getByRole('heading', { name: 'Assessments', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Admin preview' }).click();
  await expect(page.getByRole('heading', { name: 'Administrator' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Departments', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'View departments' }).click();
  await expect(page.getByRole('heading', { name: 'Departments', exact: true })).toBeVisible();
  await expect(page.getByText('Quantum Computing', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Intern preview' }).click();
  await expect(page).toHaveURL(/\/preview\/intern$/);
});

test('mobile navigation and island are accessible without horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/preview/intern');
  const menu = page.getByRole('button', { name: 'Open navigation' });
  await expect(menu).toBeVisible();
  const trigger = page.getByRole('button', { name: 'Internship Day: 21 / 60' });
  const box = await trigger.boundingBox();
  expect(Math.abs(box.x + box.width / 2 - 180)).toBeLessThan(3);
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Remaining days')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.keyboard.press('Escape');
  await menu.click();
  await page.getByRole('link', { name: 'My Tasks' }).click();
  await expect(page.getByRole('heading', { name: 'My Tasks' })).toBeVisible();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('live clock uses 12-hour local time with a single red accent in both workspaces', async ({ page }) => {
  for (const [time, display, first, period] of [
    ['18:15', '06:15 PM', '0', 'PM'],
    ['00:00', '12:00 AM', '1', 'AM'],
    ['12:00', '12:00 PM', '1', 'PM'],
  ]) {
    await page.clock.setFixedTime(new Date('2026-12-29T' + time + ':00Z'));
    for (const role of ['intern', 'admin']) {
      await page.goto('/preview/' + role);
      const clock = page.locator('.workspace-clock');
      await expect(clock).toHaveText(display);
      await expect(clock).toHaveAttribute('datetime', time);
      await expect(clock).toHaveAttribute('aria-label', 'Local time ' + display);
      await expect(clock.locator('.clock-period')).toHaveText(period);
      await expect(clock.locator('.clock-accent')).toHaveCount(1);
      await expect(clock.locator('.clock-accent')).toHaveText(first);
      await expect(clock.locator('.clock-accent')).toHaveCSS('color', 'rgb(230, 0, 35)');
      await expect(clock.locator('.clock-period')).toHaveCSS('color', 'rgb(11, 30, 49)');
      await expect(clock).toHaveCSS('color', 'rgb(11, 30, 49)');
    }
  }
});
