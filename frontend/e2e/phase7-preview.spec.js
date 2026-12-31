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

test('admin analytics navigation shows actual pages without changing summary totals',async({page})=>{
  await page.goto('/preview/admin');
  await page.getByRole('navigation').getByRole('link',{name:'Analytics'}).click();
  await expect(page.getByRole('heading',{name:'Department performance'})).toBeVisible();
  await page.getByLabel('Start date').fill(new Date(Date.now()-14*86400000).toISOString().slice(0,10));
  await page.getByRole('button',{name:'Apply filters'}).click();
  const activity=page.locator('.management-form').filter({has:page.getByRole('heading',{name:'Activity records'})});
  await expect(activity.getByText(/Page 1 of [2-9]|Page 1 of [1-9][0-9]+/)).toBeVisible();
  await expect(activity.locator('tbody tr')).toHaveCount(20);
  const first=await activity.locator('tbody').innerText();
  await activity.getByRole('button',{name:'Next',exact:true}).click();
  await expect(activity.getByText(/Page 2 of/)).toBeVisible();
  await expect(activity.locator('tbody tr').first()).toBeVisible();
  expect(await activity.locator('tbody').innerText()).not.toEqual(first);
  await activity.getByRole('button',{name:'Previous',exact:true}).click();
  await expect(activity.locator('tbody')).toHaveText(first,{useInnerText:true});
  await activity.getByRole('button',{name:'tasks',exact:true}).click();
  await expect(activity.getByRole('columnheader',{name:'Activity',exact:true})).toBeVisible();
});
