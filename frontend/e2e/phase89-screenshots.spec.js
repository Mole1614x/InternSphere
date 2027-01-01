import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
// Fictional screenshots from the isolated design-preview build, not production data.
test('capture all major Ocean Glass workspaces',async({page})=>{
  test.setTimeout(120000);
  await page.emulateMedia({reducedMotion:'reduce'});
  const out='phase89-screenshots';
  await mkdir(out,{recursive:true});
  // Screenshot the signed-out login form without relying on a hosted backend.
  await page.route('**/api/v1/auth/me',route=>route.fulfill({status:401,contentType:'application/json',body:'{"detail":"Not authenticated"}'}));
  await page.goto('/login');
  await expect(page.getByLabel('Email address')).toBeVisible();
  await page.screenshot({path:out+'/login.jpg',animations:'disabled',type:'jpeg',quality:76});
  const sections={
    admin:['','interns','departments','tasks','work-hours','attendance','assessments','projects','analytics','notifications','settings'],
    intern:['','tasks','work-hours','attendance','assessments','projects','performance','notifications','profile','settings']
  };
  for(const [role,paths] of Object.entries(sections)){
    for(const section of paths){
      await page.goto('/preview/'+role+(section?'/'+section:''));
      await expect(page.locator('.ocean-shell')).toBeVisible();
      await expect(page.locator('main h1').first()).toBeVisible();
      await expect(page.getByText('Loading workspace…',{exact:true})).toHaveCount(0);
      await expect(page.getByText('Loading chart…',{exact:true})).toHaveCount(0);
      await page.screenshot({path:out+'/'+role+'-'+(section||'dashboard')+'.jpg',fullPage:true,animations:'disabled',type:'jpeg',quality:76});
      if(role==='admin'&&section==='interns'){
        await page.getByRole('button',{name:'Add intern'}).click();
        await expect(page.getByLabel('Full name')).toBeVisible();
        await page.screenshot({path:out+'/admin-registration.jpg',fullPage:true,animations:'disabled',type:'jpeg',quality:76});
      }
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.goto('/preview/intern');
  await expect(page.getByRole('button',{name:'Internship Day: 21 / 60'})).toBeVisible();
  await page.screenshot({path:out+'/intern-mobile.jpg',fullPage:true,animations:'disabled',type:'jpeg',quality:76});
  await page.getByRole('button',{name:'Internship Day: 21 / 60'}).click();
  await expect(page.getByText('Remaining days')).toBeVisible();
  await page.screenshot({path:out+'/intern-mobile-island.jpg',fullPage:true,animations:'disabled',type:'jpeg',quality:76});
});
