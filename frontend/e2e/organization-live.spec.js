import { expect, test } from '@playwright/test';
import { randomUUID, randomBytes } from 'node:crypto';

test.skip(process.env.RUN_AUTH_E2E !== '1', 'Requires disposable PostgreSQL and live FastAPI.');
test.use({trace:'off'});
test.describe.configure({retries:0,timeout:90000});

async function login(page,email,password) {
  await page.goto('/');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
}

test('real UI onboarding, assessment calendar, account update and revocation', async ({page,browser})=>{
  const suffix=randomUUID().slice(0,8), code='browser_'+suffix, department='Browser '+suffix;
  const email=code+'@example.com', password=randomBytes(20).toString('hex'), changed=randomBytes(20).toString('hex');
  await login(page,'browser-admin@example.com',process.env.AUTH_E2E_ADMIN_PASSWORD);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole('navigation').getByRole('link',{name:'Departments',exact:true}).click();
  await page.getByRole('button',{name:'Add department'}).click();
  await page.getByLabel('Department name').fill(department);
  await page.getByLabel('Department code').fill(code);
  await page.getByRole('button',{name:'Create department'}).click();
  await expect(page.locator('.management-notice')).toHaveText('Department created');
  await page.getByLabel('Search departments').fill(department);
  const tile=page.locator('.management-tile').filter({hasText:department});
  await expect(tile).toBeVisible();
  await tile.getByRole('button',{name:'Edit',exact:true}).click();
  await page.getByLabel('Description').fill('Synthetic CI department');
  await page.getByRole('button',{name:'Save department'}).click();
  await expect(tile).toContainText('Synthetic CI department');
  await page.reload();
  await page.getByLabel('Search departments').fill(department);
  await expect(tile).toBeVisible();
  await tile.getByRole('link',{name:'View interns'}).click();
  await page.getByRole('button',{name:'Add intern'}).click();
  await page.getByLabel('Full name').fill('Browser New Intern');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Find department').fill(department);
  await page.locator('.management-form select').first().selectOption({label:department});
  const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
  await page.getByLabel('Joining date').fill(tomorrow);
  await page.getByLabel('Internship duration').selectOption({label:'60 days'});
  await expect(page.locator('.date-estimate')).toContainText('60 calendar days');
  await page.getByLabel('Temporary password').fill(password);
  await page.getByRole('button',{name:'Register intern',exact:true}).click();
  await expect(page.locator('.management-notice')).toHaveText('Intern registered');
  const row=page.getByRole('row').filter({hasText:email});
  await expect(row).toBeVisible();
  await row.getByRole('button',{name:'Details'}).click();
  await page.getByRole('link',{name:'View assessments'}).click();
  await expect(page.locator('.assessment-card')).toHaveCount(4);
  const internContext=await browser.newContext({baseURL:'http://127.0.0.1:4173'});
  try {
    const intern=await internContext.newPage();
    await login(intern,email,password);
    await expect(intern).toHaveURL(/\/change-password$/);
    await intern.getByLabel('Current password').fill(password);
    await intern.getByLabel('New password',{exact:true}).fill(changed);
    await intern.getByLabel('Confirm new password').fill(changed);
    await intern.getByRole('button',{name:'Update password'}).click();
    await expect(intern).toHaveURL(/\/intern$/);
    await expect(intern.getByRole('heading',{name:'Browser New Intern!'})).toBeVisible();
    await expect(intern.locator('.next-detail')).toContainText('Assessment 01');
    await expect(intern.locator('.dynamic-island')).toHaveAccessibleName(/Internship Day: (0|1) \/ 60/);
    await intern.getByRole('link',{name:'View details'}).click();
    await expect(intern.locator('.assessment-card')).toHaveCount(4);
    await page.getByRole('navigation').getByRole('link',{name:'Interns',exact:true}).click();
    await page.getByLabel('Search interns').fill(email);
    await expect(row).toBeVisible();
    await row.getByRole('button',{name:'Edit',exact:true}).click();
    await page.getByLabel('Full name').fill('Browser Updated Intern');
    await page.getByRole('button',{name:'Save changes'}).click();
    await expect(row).toContainText('Browser Updated Intern');
    await intern.reload();
    await intern.getByRole('navigation').getByRole('link',{name:'Dashboard',exact:true}).click();
    await expect(intern.getByRole('heading',{name:'Browser Updated Intern!'})).toBeVisible();
    page.once('dialog',dialog=>dialog.accept());
    await row.getByRole('button',{name:'Deactivate',exact:true}).click();
    await expect(row).toContainText('Inactive');
    await intern.reload();
    await expect(intern).toHaveURL(/\/login$/);
  } finally {await internContext.close();}
});
