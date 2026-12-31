import {expect,test} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
async function capture(page,name){await mkdir('phase89-screenshots',{recursive:true});await page.screenshot({path:'phase89-screenshots/'+name+'.png',fullPage:true,animations:'disabled'});}
test.skip(process.env.RUN_AUTH_E2E!=='1','Requires disposable PostgreSQL and explicit demo provider.');
test.use({trace:'off'});
test.describe.configure({timeout:90000,retries:0});
async function login(page,email,password){
  await page.goto('/');await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
}
test('live demo attempt persists, admin bypasses with audit',async({page,browser})=>{
  await login(page,'browser-intern@example.com',process.env.AUTH_E2E_NEW_PASSWORD);
  await expect(page).toHaveURL(/\/intern$/);
  await page.getByRole('navigation').getByRole('link',{name:'Assessments',exact:true}).click();
  await page.locator('.assessment-card').filter({has:page.getByRole('heading',{name:'Assessment 01',exact:true})}).getByRole('button',{name:'View details'}).click();
  const d=page.getByLabel('Assessment details');
  await d.getByRole('button',{name:'Start assessment'}).click();
  await expect(d.getByRole('heading',{name:'Demonstration assessment'})).toBeVisible();
  await capture(page,'assessment-execution');
  await page.reload();
  await d.getByRole('button',{name:'Resume assessment'}).click();
  await expect(d.getByRole('timer')).toBeVisible();
  await d.getByLabel('Generalization to unseen data',{exact:true}).check();
  await expect(d.getByText('1 / 5 answered',{exact:true})).toBeVisible();
  await page.reload();await d.getByRole('button',{name:'Resume assessment'}).click();
  await expect(d.getByLabel('Generalization to unseen data',{exact:true})).toBeChecked();
  for(const answer of ['Regularization','The target value to predict','Precision','To estimate generalization without training leakage']){
    await d.getByLabel(answer,{exact:true}).check();
  }
  await d.getByRole('button',{name:'Submit demonstration'}).click();
  await expect(d.locator('.assessment-score')).toHaveText('100%');
  await page.reload();await expect(d.locator('.assessment-score')).toHaveText('100%');await capture(page,'assessment-demo-result');
  const ctx=await browser.newContext({baseURL:'http://127.0.0.1:4173'});
  try{
    const admin=await ctx.newPage();await login(admin,'browser-admin@example.com',process.env.AUTH_E2E_ADMIN_PASSWORD);
    await admin.getByRole('navigation').getByRole('link',{name:'Assessments',exact:true}).click();
    await admin.getByLabel('Search intern').fill('Browser Intern');
    await expect(admin.locator('.assessment-card')).toHaveCount(4);
    const second=admin.locator('.assessment-card').filter({has:admin.getByRole('heading',{name:'Assessment 02',exact:true})});
    await second.getByRole('button',{name:'View details'}).click();
    const ad=admin.getByLabel('Assessment details');
    await ad.getByRole('button',{name:'Bypass',exact:true}).click();
    await ad.getByLabel('Reason',{exact:true}).fill('Disposable CI approved waiver');
    await ad.getByLabel('I confirm this audited administrative exception.').check();
    await ad.getByRole('button',{name:'Confirm bypass'}).click();
    await expect(ad.locator('.assessment-history')).toContainText('Disposable CI approved waiver');
  }finally{await ctx.close();}
});
