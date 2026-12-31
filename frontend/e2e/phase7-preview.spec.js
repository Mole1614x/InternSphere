import {test,expect} from '@playwright/test';
test('fictional analytics and notification center on desktop and mobile',async({page})=>{
  await page.goto('/preview/intern/performance');
  await expect(page.getByRole('heading',{name:'My Performance'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Export report'})).toBeVisible();
  await page.getByRole('navigation').getByRole('link',{name:'Notifications'}).click();
  await expect(page.getByText('New task assigned',{exact:true}).first()).toBeVisible();
  await page.getByRole('button',{name:'Mark all as read'}).click();
  await expect(page.getByText('0 unread',{exact:true})).toBeVisible();
  await page.goto('/preview/admin/analytics');await expect(page.getByRole('heading',{name:'Department performance'})).toBeVisible();
  await page.setViewportSize({width:360,height:800});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
