import {test,expect} from '@playwright/test';
import {readFile,mkdir} from 'node:fs/promises';
async function capture(page,name){await mkdir('phase89-screenshots',{recursive:true});await page.screenshot({path:'phase89-screenshots/'+name+'.png',fullPage:true,animations:'disabled'});}
test.skip(process.env.RUN_AUTH_E2E!=='1','Requires disposable PostgreSQL.');
test.use({trace:'off'});
async function login(page,email,password){
  await page.goto('/');await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();
}
test('live analytics reports, bulk task assignment and notifications',async({page,browser})=>{
  await login(page,'browser-admin@example.com',process.env.AUTH_E2E_ADMIN_PASSWORD);
  await page.getByRole('navigation').getByRole('link',{name:'Tasks',exact:true}).click();
  await page.getByText('Bulk task management',{exact:true}).click();
  await page.getByLabel('Bulk department').selectOption({label:'Artificial Intelligence'});
  await page.getByLabel('Bulk task title').fill('Phase seven browser batch');
  await page.getByLabel('Bulk description').fill('Verify real task allocation');
  await page.locator('.bulk-selection').getByLabel('Browser Intern',{exact:true}).check();
  await page.getByLabel(/I reviewed these/).check();
  await page.getByRole('button',{name:'Confirm bulk operation'}).click();
  await expect(page.getByText(/1 assignments updated/)).toBeVisible();
  await page.getByRole('navigation').getByRole('link',{name:'Analytics',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Department performance'})).toBeVisible();
  await page.getByLabel('Department',{exact:true}).selectOption({label:'Artificial Intelligence'});
  await page.getByRole('button',{name:'Apply filters'}).click();
  await expect(page.getByRole('heading',{name:'Export report'})).toBeVisible();
  await page.getByLabel('Report type').selectOption('tasks');
  const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Download report'}).click();
  expect(await readFile(await (await pending).path(),'utf8')).toContain('Phase seven browser batch');
  await capture(page,'report-generated');
  const ctx=await browser.newContext({baseURL:'http://127.0.0.1:4173'});
  try{
    const intern=await ctx.newPage();await login(intern,'browser-intern@example.com',process.env.AUTH_E2E_NEW_PASSWORD);
    await intern.getByRole('navigation').getByRole('link',{name:'My Performance'}).click();
    await expect(intern.getByRole('heading',{name:'Export report'})).toBeVisible();
    await intern.getByRole('navigation').getByRole('link',{name:'Notifications'}).click();
    await expect(intern.getByText('New task assigned',{exact:true}).first()).toBeVisible();
    await intern.getByRole('button',{name:'Mark all as read'}).click();
    await expect(intern.getByText('0 unread',{exact:true})).toBeVisible();
    await intern.reload();await expect(intern.getByText('0 unread',{exact:true})).toBeVisible();
    await intern.setViewportSize({width:360,height:800});expect(await intern.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }finally{await ctx.close();}
});
