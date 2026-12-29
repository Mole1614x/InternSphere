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

test('Dynamic Island overlays without layout shift and supports keyboard and outside dismissal', async ({ page }) => {
  await page.goto('/preview/intern');
  const trigger = page.getByRole('button', { name: 'Internship Day: 21 / 60' });
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Completed days')).toBeHidden();
  await page.locator('.workspace-content').evaluate(el => Promise.allSettled(el.getAnimations().map(a => a.finished)));
  const before = await page.locator('.workspace-hero').boundingBox();
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Completed days')).toBeVisible();
  await expect(page.getByText('Remaining days')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Overall internship progress' })).toHaveAttribute('aria-valuenow', '33');
  await expect.poll(async () => {
    const greeting = await page.locator('.workspace-hero').boundingBox();
    const pill = await trigger.boundingBox();
    return Math.abs(greeting.y - before.y) < 1 && Math.abs(greeting.x - before.x) < 1 &&
      Math.abs(pill.x + pill.width / 2 - 720) < 3 && pill.y < 35;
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
  await expect(page.locator('#workspace-main').getByText('Quantum Computing', { exact: true })).toBeVisible();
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


test('admin activity overview has real-shaped sample counts, scoped departments and persistent priority queue', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-29T09:41:00Z') });
  await page.goto('/preview/admin');
  const initial = page.getByRole('button', { name: '38 active accounts', exact: true });
  await expect(initial).toBeVisible();
  await initial.click();
  const panel = page.getByRole('region', { name: 'Organization activity' });
  await expect(panel).toContainText('Account activity, not attendance');
  await expect(panel.locator('.island-department-row')).toHaveCount(6);
  await expect(panel.getByRole('progressbar', { name: 'Artificial Intelligence enabled accounts' })).toHaveAttribute('aria-valuenow', '83');
  await panel.getByRole('link', { name: 'Artificial Intelligence', exact: true }).click();
  await expect(page).toHaveURL(/departments\?department=1/);
  await expect(page.locator('main .detail-list li')).toHaveCount(1);
  await expect(page.locator('main .detail-list li')).toContainText('Artificial Intelligence');
  await initial.click();
  await panel.getByRole('button', { name: 'Try sample activities' }).click();
  const urgent = page.getByRole('button', { name: '4 assessment deadlines', exact: true });
  await expect(urgent).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'More activity: 6 project reviews pending' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Administrator workspace' }).getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(urgent).toBeVisible();
  await page.clock.fastForward(13000);
  const secondary = page.getByRole('button', { name: '6 project reviews pending', exact: true });
  await expect(secondary).toBeVisible();
  await secondary.click();
  await panel.getByRole('button', { name: 'Dismiss 6 project reviews pending' }).click();
  await expect(initial).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page.locator('.island-satellite:visible')).toHaveCount(0);
});

test('appearance is opt-in, reversible and preserved across refresh', async ({ page }) => {
  await page.goto('/preview/intern/settings');
  await expect(page.locator('.ocean-shell')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Ocean Dark' }).click();
  await expect(page.locator('.ocean-shell')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Ocean Dark' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Internship Day: 21 / 60' }).click();
  await expect(page.getByRole('region', { name: 'Internship activity' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Ocean Light' }).click();
  await expect(page.locator('.ocean-shell')).toHaveAttribute('data-theme', 'light');
});

test('dashboard clock uses evenly spaced digits, colon clearance and a separate AM/PM label', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T09:41:00Z'));
  for (const role of ['intern', 'admin']) {
    for (const width of [1440, 768, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/preview/' + role);
      const clock = page.locator('.workspace-clock');
      await expect(clock).toHaveText('09:41 AM');
      await expect(clock.locator('.clock-digit')).toHaveCount(4);
      await expect(clock.locator('.clock-colon')).toHaveCount(1);
      const geometry = await clock.evaluate((element) => {
        const value = element.querySelector('.clock-value');
        const rects = [...value.children].map((child) => child.getBoundingClientRect());
        const digits = [...value.querySelectorAll('.clock-digit')].map((child) => child.getBoundingClientRect().width);
        const period = element.querySelector('.clock-period').getBoundingClientRect();
        const hero = element.closest('.workspace-hero').getBoundingClientRect();
        const outer = element.getBoundingClientRect();
        const greeting = element.closest('.workspace-hero').firstElementChild.getBoundingClientRect();
        return {
          gaps: rects.slice(1).map((rect, index) => rect.left - rects[index].right),
          digitSpread: Math.max(...digits) - Math.min(...digits),
          periodGap: period.left - rects.at(-1).right,
          insideHero: outer.left >= hero.left - 1 && outer.right <= hero.right + 1,
          greetingOverlap: outer.left < greeting.right - 1 && outer.right > greeting.left + 1 &&
            outer.top < greeting.bottom - 1 && outer.bottom > greeting.top + 1,
          fontSize: parseFloat(getComputedStyle(element).fontSize),
          scrollWidth: document.documentElement.scrollWidth,
        };
      });
      expect(geometry.gaps.every((gap) => gap > 0)).toBe(true);
      expect(geometry.digitSpread).toBeLessThan(0.5);
      expect(geometry.periodGap).toBeGreaterThanOrEqual(geometry.fontSize * 0.085);
      expect(geometry.insideHero).toBe(true);
      expect(geometry.greetingOverlap).toBe(false);
      expect(geometry.scrollWidth).toBeLessThanOrEqual(width);
    }
  }
});

test('urgent sample notification grows and shrinks automatically without moving the dashboard', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-29T09:41:00Z') });
  for (const [role, width, initialName, urgentName, restoredName, satelliteName] of [
    ['admin', 1440, '38 active accounts', '4 assessment deadlines', '6 project reviews pending', '6 project reviews pending'],
    ['intern', 360, 'Internship Day: 21 / 60', 'Upcoming assessment', 'Sample working hours', 'Sample working hours'],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/preview/' + role);
    const wrap = page.locator('.island-wrap');
    const surface = page.locator('.island-surface');
    const trigger = page.locator('.dynamic-island');
    const notice = page.locator('.island-notification');
    const panel = page.locator('.island-panel');
    await expect(trigger).toHaveAccessibleName(initialName);
    await expect(wrap).toHaveAttribute('data-presentation', 'compact');
    await page.locator('.workspace-content').evaluate(el => Promise.allSettled(el.getAnimations().map(a => a.finished)));
    const heroBefore = await page.locator('.workspace-hero').boundingBox();
    const compactBefore = await surface.boundingBox();
    await trigger.click();
    await expect(wrap).toHaveAttribute('data-presentation', 'details');
    await page.getByRole('button', { name: 'Try sample activities' }).click();
    await expect(wrap).toHaveAttribute('data-presentation', 'notification');
    await expect(trigger).toHaveAccessibleName(urgentName);
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(urgentName);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await surface.evaluate(el => Promise.allSettled(el.getAnimations({ subtree: true }).filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished)));
    const peekBox = await surface.boundingBox();
    expect(peekBox.height).toBeGreaterThan(compactBefore.height + 30);
    expect(Math.abs(peekBox.x + peekBox.width / 2 - width / 2)).toBeLessThan(3);
    expect(await page.locator('.island-satellite[aria-hidden="true"]').count()).toBe(1);
    await page.clock.fastForward(5000);
    await expect(wrap).toHaveAttribute('data-presentation', 'compact');
    await expect(notice).toBeHidden();
    await expect(trigger).toHaveAccessibleName(urgentName);
    await expect(page.getByRole('button', { name: 'More activity: ' + satelliteName })).toBeVisible();
    await surface.evaluate(el => Promise.allSettled(el.getAnimations({ subtree: true }).filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished)));
    const shrunk = await surface.boundingBox();
    expect(shrunk.height).toBeLessThan(peekBox.height - 30);
    const heroAfter = await page.locator('.workspace-hero').boundingBox();
    expect(Math.abs(heroAfter.y - heroBefore.y)).toBeLessThan(1);
    expect(Math.abs(heroAfter.x - heroBefore.x)).toBeLessThan(1);
    await page.clock.fastForward(8000);
    await expect(trigger).toHaveAccessibleName(restoredName);
    await expect(wrap).toHaveAttribute('data-presentation', 'compact');
    await trigger.click();
    await panel.getByRole('button', { name: 'Dismiss ' + restoredName }).click();
    await expect(trigger).toHaveAccessibleName(initialName);
    await page.keyboard.press('Escape');
    await expect(wrap).toHaveAttribute('data-presentation', 'compact');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('critical connectivity takes over an urgent reveal without stealing focus; manual details stay open', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-29T09:41:00Z') });
  await page.goto('/preview/intern');
  const wrap = page.locator('.island-wrap');
  const trigger = page.locator('.dynamic-island');
  await trigger.click();
  await page.getByRole('button', { name: 'Try sample activities' }).click();
  await expect(wrap).toHaveAttribute('data-presentation', 'notification');
  const nav = page.getByRole('navigation', { name: 'Intern workspace' }).getByRole('link', { name: 'My Tasks' });
  await nav.focus();
  await page.context().setOffline(true);
  await expect(trigger).toHaveAccessibleName('Connection lost');
  await expect(wrap).toHaveAttribute('data-presentation', 'notification');
  await expect(nav).toBeFocused();
  await page.clock.fastForward(4800);
  await expect(wrap).toHaveAttribute('data-presentation', 'notification');
  await trigger.click();
  await expect(wrap).toHaveAttribute('data-presentation', 'details');
  await page.clock.fastForward(2000);
  await expect(wrap).toHaveAttribute('data-presentation', 'details');
  await page.context().setOffline(false);
  await expect(trigger).toHaveAccessibleName('Upcoming assessment');
  await expect(wrap).toHaveAttribute('data-presentation', 'details');
  await page.keyboard.press('Escape');
  await expect(wrap).toHaveAttribute('data-presentation', 'compact');
  await expect(trigger).toBeFocused();
  await page.clock.fastForward(1000);
  await expect(wrap).toHaveAttribute('data-presentation', 'compact');
});

test('automatic notifications respect reduced motion and can be dismissed early', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/preview/intern');
  const wrap = page.locator('.island-wrap');
  const trigger = page.locator('.dynamic-island');
  await trigger.click();
  await page.getByRole('button', { name: 'Try sample activities' }).click();
  await expect(wrap).toHaveAttribute('data-presentation', 'notification');
  await expect(page.locator('.island-notification')).toHaveCSS('transition-duration', '0s');
  await page.keyboard.press('Escape');
  await expect(wrap).toHaveAttribute('data-presentation', 'compact');
  await expect(page.locator('.island-notification')).toBeHidden();
});
