import { test, expect } from '@playwright/test';

test('login password disclosure is keyboard accessible without changing the field label', async ({ page }) => {
  await page.goto('/login');
  const password = page.getByLabel('Password', { exact: true });
  await expect(password).toBeVisible();
  await password.fill('FictionalExample123');
  await expect(password).toHaveAttribute('type', 'password');
  const reveal = page.getByRole('button', { name: 'Show password', exact: true });
  await reveal.focus();
  await page.keyboard.press('Space');
  await expect(password).toHaveAttribute('type', 'text');
  await expect(reveal).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await expect(password).toHaveAttribute('type', 'password');
});

for (const width of [360,390,768,1024,1280,1440,1920]) {
  test('responsive Ocean Glass intern workspace at '+width+'px', async ({page}) => {
    await page.setViewportSize({width,height:900});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto('/preview/intern');
    const island=page.getByRole('button',{name:'Internship Day: 21 / 60'});
    await expect(island).toBeVisible();
    await expect.poll(async () => {
      const box=await island.boundingBox();
      return Math.abs(box.x+box.width/2-width/2);
    }).toBeLessThan(4);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await island.click();
    await expect(island).toHaveAttribute('aria-expanded','true');
    await expect(page.getByText('Remaining days')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(island).toHaveAttribute('aria-expanded','false');
  });
}
