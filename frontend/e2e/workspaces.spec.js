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

test('fluid sidebar indicator follows the active link and stays under it at desktop and mobile sizes', async ({ page }) => {
  await page.goto('/preview/intern');
  const nav = page.getByRole('navigation', { name: 'Intern workspace' });
  const marker = nav.locator('.nav-selection');
  async function aligned() {
    const selection = await marker.boundingBox();
    const active = await nav.locator('[aria-current="page"]').boundingBox();
    return Boolean(selection && active && Math.abs(selection.x - active.x) < 1 &&
      Math.abs(selection.y - active.y) < 1 &&
      Math.abs(selection.width - active.width) < 1 &&
      Math.abs(selection.height - active.height) < 1);
  }
  await expect(nav).toHaveAttribute('data-selection-ready', 'true');
  await expect.poll(aligned).toBe(true);
  await expect(marker).toHaveCSS('transition-property', 'transform');
  await nav.getByRole('link', { name: 'My Tasks' }).click();
  await expect(page.getByRole('heading', { name: 'My Tasks' })).toBeVisible();
  await expect.poll(aligned).toBe(true);
  await nav.getByRole('link', { name: 'Settings' }).click();
  await expect.poll(aligned).toBe(true);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(nav).toHaveAttribute('data-selection-ready', 'true');
  await expect.poll(aligned).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('progress fill and comet animate together and settle at the true value', async ({ page }) => {
  await page.goto('/preview/intern');
  const progress = page.getByRole('progressbar', { name: 'Daily productive working hours' });
  const fill = progress.locator('.ocean-progress-fill');
  const cometTrack = progress.locator('.ocean-comet-track');
  await expect(fill).toHaveCSS('transition-property', 'transform');
  await expect(cometTrack).toHaveCSS('transition-property', 'transform');
  await expect.poll(async () => {
    const track = await progress.boundingBox();
    const bar = await fill.boundingBox();
    const comet = await cometTrack.boundingBox();
    return Math.abs(bar.width / track.width - 4.5 / 8) < 0.005 &&
      Math.abs(bar.x + bar.width - (comet.x + comet.width)) < 1;
  }).toBe(true);
  await expect(progress).toHaveAttribute('aria-valuenow', '56');
  await page.getByRole('button', { name: 'Internship Day: 21 / 60' }).click();
  const islandProgress = page.getByRole('progressbar', { name: 'Overall internship progress' });
  await expect(islandProgress).toHaveAttribute('aria-valuenow', '33');
  await expect.poll(async () => {
    const track = await islandProgress.boundingBox();
    const bar = await islandProgress.locator('.ocean-progress-fill').boundingBox();
    const comet = await islandProgress.locator('.ocean-comet-track').boundingBox();
    return Math.abs(bar.width / track.width - 20 / 60) < 0.005 &&
      Math.abs(bar.x + bar.width - (comet.x + comet.width)) < 1;
  }).toBe(true);
});

test('system reduced-motion preference disables animation without losing functionality', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/preview/intern');
  await expect(page.locator('.workspace-content')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.nav-selection')).toHaveCSS('transition-property', 'none');
  await expect(page.locator('.clock-digit').first()).toHaveCSS('animation-name', 'none');
  const progress = page.getByRole('progressbar', { name: 'Daily productive working hours' });
  await expect(progress.locator('.ocean-progress-fill')).toHaveCSS('transition-property', 'none');
  const trigger = page.getByRole('button', { name: 'Internship Day: 21 / 60' });
  await trigger.click();
  await expect(page.locator('.island-panel')).toHaveCSS('transition-property', 'none');
  await expect(page.getByText('Remaining days')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Remaining days')).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.getByRole('link', { name: 'My Tasks' }).click();
  await expect(page.getByRole('heading', { name: 'My Tasks' })).toBeVisible();
  await expect(page.locator('.workspace-content')).toHaveCSS('animation-name', 'none');
});

test('clock only replaces changed digits as the minute advances', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-29T09:41:55Z') });
  await page.goto('/preview/intern');
  const clock = page.locator('.workspace-clock');
  await expect(clock).toHaveText('09:41 AM');
  // Store element references; unchanged characters must not be replaced.
  await clock.evaluate((element) => {
    element.dataset.testMarker = 'before';
    for (const digit of element.querySelectorAll('.clock-digit')) digit.dataset.testMarker = 'before';
  });
  await page.clock.fastForward(7000);
  await expect(clock).toHaveText('09:42 AM');
  await expect(clock.locator('.clock-digit[data-test-marker="before"]')).toHaveCount(3);
  await expect(clock.locator('.clock-accent')).toHaveText('0');
  await expect(clock.locator('.clock-accent')).toHaveCSS('color', 'rgb(230, 0, 35)');
});
