import {expect,test} from '@playwright/test';
test('preview tasks are editable and preserve Ocean Glass on mobile',async({page})=>{
  await page.goto('/preview/intern/tasks');
  await expect(page.getByRole('heading',{name:'My Tasks'})).toBeVisible();
  const row=page.locator('.task-row').filter({hasText:'Prepare project documentation'});
  await expect(row).toBeVisible();
  await row.getByRole('button',{name:'Details'}).click();
  await row.getByRole('button',{name:'Start task'}).click();
  await expect(row.locator('.task-row-chips')).toContainText('In Progress');
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Completed',exact:true}).click();
  await expect(page.locator('.task-row')).toHaveCount(1);
});

test('admin preview assigns genuine fixture record and intern can see it on role switch',async({page})=>{
  await page.goto('/preview/admin/tasks');
  await page.getByRole('button',{name:'Assign Task',exact:true}).click();
  const form=page.locator('.management-form');
  await form.getByLabel('Task title').fill('Preview sample assignment');
  await form.getByLabel('Description').fill('Fictional demo work.');
  await form.getByLabel('Department',{exact:true}).selectOption({label:'Artificial Intelligence'});
  await form.getByLabel('Intern',{exact:true}).selectOption({label:'Alex Morgan'});
  await form.getByRole('button',{name:'Assign task'}).click();
  await expect(page.locator('main .management-notice').filter({hasText:'Task assigned'})).toBeVisible();
  const row=page.locator('.task-row').filter({hasText:'Preview sample assignment'});
  await expect(row).toBeVisible();
  await row.getByRole('button',{name:'Details'}).click();
  await row.getByRole('button',{name:'Edit assignment'}).click();
  await form.getByLabel('Priority',{exact:true}).selectOption('urgent');
  await form.getByRole('button',{name:'Save changes'}).click();
  await expect(row.locator('.task-row-chips')).toContainText('Urgent');
  await page.getByRole('link',{name:'Intern preview'}).click();
  await page.getByRole('link',{name:'View tasks'}).click();
  await expect(page.locator('.task-row').filter({hasText:'Preview sample assignment'})).toBeVisible();
});
