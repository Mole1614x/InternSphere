import {expect,test} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
async function capture(page,name){await mkdir('phase89-screenshots',{recursive:true});await page.screenshot({path:'phase89-screenshots/'+name+'.png',fullPage:true,animations:'disabled'});}
import {readFile} from 'node:fs/promises';
test.skip(process.env.RUN_AUTH_E2E!=='1','Requires disposable PostgreSQL and local storage.');
test.use({trace:'off',actionTimeout:15000});
test.describe.configure({timeout:150000,retries:0});
async function login(page,email,password){
  await page.goto('/');await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
}
async function projects(page){await page.getByRole('navigation').getByRole('link',{name:/^Projects$|^Project Workspace$/}).click();}
async function openCard(page,title){
  await page.locator('.project-card').filter({has:page.getByRole('heading',{name:title,exact:true})}).getByRole('button',{name:'View details'}).click();
  await expect(page.locator('.project-detail')).toBeVisible();
}
test('live admin allocation, secure file, revision, version 2 approval and reload',async({page,browser})=>{
  const title='Browser project workflow';
  await login(page,'browser-admin@example.com',process.env.AUTH_E2E_ADMIN_PASSWORD);
  await projects(page);
  await page.getByRole('button',{name:'New project'}).click();
  await page.getByLabel('Project title').fill(title);
  await page.getByRole('combobox',{name:'Project department',exact:true}).selectOption({label:'Artificial Intelligence'});
  for(const [label,value] of [['Description','Browser verification project'],['Objectives','Validate a workflow'],['Instructions','Write test output'],['Deliverables','Source and report']]){
    await page.getByLabel(label,{exact:true}).fill(value);
  }
  // The form defaults to the server organization day. Give the intern a later deadline.
  const available=await page.getByLabel('Available from').inputValue();
  const later=new Date(Date.parse(available)+4*86400000).toISOString().slice(0,10);
  await page.getByLabel('Deadline',{exact:true}).first().fill(later);
  await page.getByRole('button',{name:'Create project',exact:true}).click();
  await expect(page.locator('.project-detail').getByRole('heading',{name:title})).toBeVisible();
  await page.getByRole('button',{name:'Allocate project'}).click();
  await page.getByLabel('Search eligible interns').fill('Browser Intern');
  await page.getByLabel('Browser Intern',{exact:true}).check();
  await page.getByRole('button',{name:'Assign 1 intern(s)'}).click();
  await expect(page.getByText('1 assigned · 0 already allocated').first()).toBeVisible();
  const ctx=await browser.newContext({baseURL:'http://127.0.0.1:4173',acceptDownloads:true});
  try{
    const intern=await ctx.newPage();await login(intern,'browser-intern@example.com',process.env.AUTH_E2E_NEW_PASSWORD);
    await projects(intern);await openCard(intern,title);
    await intern.getByLabel('Submission description').fill('Version one');
    await intern.getByLabel('Submission note').fill('Initial deliverable');
    await intern.getByRole('button',{name:'Create draft'}).click();
    await intern.locator('input[type=file]').setInputFiles({name:'first.txt',mimeType:'text/plain',buffer:Buffer.from('first deliverable')});
    await intern.getByRole('button',{name:'Upload attachments'}).click();
    await expect(intern.getByText('first.txt',{exact:true})).toBeVisible();
    await intern.getByLabel('Confirm final submission; this version will be locked.').check();
    await intern.getByRole('button',{name:'Submit version 1'}).click();
    await expect(intern.locator('.project-detail .project-status').first()).toHaveText('Submitted');
    await page.getByRole('button',{name:'Assignments & reviews'}).click();
    await page.getByLabel('Search',{exact:true}).fill(title);
    await expect(page.getByRole('button',{name:'Assignments & reviews'})).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.project-card').filter({hasText:title})).toContainText('Browser Intern');
    await openCard(page,title);
    await page.getByRole('button',{name:'Preview first.txt'}).click();
    await expect(page.getByLabel('File text')).toHaveText('first deliverable');
  await capture(page,'file-preview');
    await page.getByRole('button',{name:'Close preview first.txt'}).click();
    const downloadPromise=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download first.txt'}).click();
    const dl=await downloadPromise;expect(await readFile(await dl.path(),'utf8')).toBe('first deliverable');
    await page.getByLabel('Review decision').selectOption('revision_required');
    await page.getByLabel('Feedback / instructions').fill('Please revise the result.');
    await page.getByLabel('Confirm decision for this version').check();
    await page.getByRole('button',{name:'Request revision',exact:true}).click();
    await expect(page.locator('.project-detail .project-status').first()).toHaveText('Revision required');
    await intern.reload();
    await expect(intern.getByText('Please revise the result.',{exact:true})).toBeVisible();
    await intern.getByLabel('Submission note').fill('Revised deliverable');
    await intern.getByRole('button',{name:'Create draft'}).click();
    await intern.locator('input[type=file]').setInputFiles({name:'second.txt',mimeType:'text/plain',buffer:Buffer.from('updated deliverable')});
    await intern.getByRole('button',{name:'Upload attachments'}).click();
    await expect(intern.getByText('second.txt',{exact:true})).toBeVisible();
    await intern.getByLabel('Confirm final submission; this version will be locked.').check();
    await intern.getByRole('button',{name:'Submit version 2'}).click();
    await expect(intern.locator('.project-detail .project-status').first()).toHaveText('Submitted');
    await page.reload();
    await page.getByLabel('Review decision').selectOption('approved');
    await page.getByLabel('Feedback / instructions').fill('Accepted version two.');
    await page.getByLabel('Confirm decision for this version').check();
    await page.getByRole('button',{name:'Approve submission',exact:true}).click();
    await expect(page.locator('.project-detail .project-status').first()).toHaveText('Approved');await capture(page,'project-review');
    await intern.reload();
    await expect(intern.locator('.project-detail .project-status').first()).toHaveText('Approved');
    await expect(intern.locator('.project-version')).toHaveCount(2);
    await expect(intern.getByText('first.txt',{exact:true})).toBeVisible();
    await expect(intern.getByText('second.txt',{exact:true})).toBeVisible();
    await expect(intern.getByText('Accepted version two.',{exact:true})).toBeVisible();
    const path=new URL(intern.url()).searchParams.get('assignment');
    const forbidden=await intern.request.post('/api/v1/admin/projects/assignments/'+path+'/review',{data:{},headers:{'X-InternSphere-Request':'1'}});
    expect(forbidden.status()).toBe(403);
  }finally{await ctx.close();}
});
