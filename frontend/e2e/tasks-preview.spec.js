import {expect,test} from '@playwright/test';
test('preview tasks are editable and preserve Ocean Glass on mobile',async({page})=>{
  await page.goto('/preview/intern/tasks');
  await expect(page.getByRole('heading',{name:'My Tasks'})).toBeVisible();
  const row=page.locator('.task-row').filter({hasText:'Prepare project documentation'});
  await expect(row).toBeVisible();
  await row.getByRole('button',{name:'Details'}).click();
  await row.getByRole('button',{name:'Start task'}).click();
  await expect(row).toContainText('In Progress');
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Completed',exact:true}).click();
  await expect(page.locator('.task-row')).toHaveCount(1);
});
