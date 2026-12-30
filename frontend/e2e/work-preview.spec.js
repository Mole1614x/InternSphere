import {expect,test} from '@playwright/test';

test('preview work actions use the existing island and preserve the draft on mobile',async({page})=>{
  await page.clock.install({time:new Date('2026-12-30T09:41:00Z')});
  await page.goto('/preview/intern');
  const main=page.locator('#workspace-main');
  await expect(main.getByRole('button',{name:'Check in',exact:true})).toBeEnabled();
  await main.getByRole('button',{name:'Check in',exact:true}).click();
  await expect(main.getByRole('button',{name:'Take break'})).toBeVisible();
  await expect(page.locator('.dynamic-island')).toHaveAttribute('aria-label','Checked in');
  await page.clock.fastForward(8000);
  await expect(page.locator('.dynamic-island')).toHaveAttribute('aria-label','Working session active');
  await page.locator('.dynamic-island').click();
  const island=page.getByRole('region',{name:'Internship activity'});
  await island.getByRole('button',{name:'Take break'}).click();
  await expect(main.getByRole('button',{name:'Resume work'})).toBeVisible();
  await page.keyboard.press('Escape');
  const timer=main.locator('.work-timer-value');
  const frozen=await timer.innerText();
  await page.clock.fastForward(4000);
  await expect(timer).toHaveText(frozen);
  await main.getByRole('button',{name:'Resume work'}).click();
  await expect(main.getByRole('button',{name:'Take break'})).toBeVisible();
  await page.clock.fastForward(4000);
  await expect(timer).not.toHaveText(frozen);
  await page.getByRole('navigation').getByRole('link',{name:'Work Hours',exact:true}).click();
  await expect(main.getByRole('heading',{name:'Work hours',exact:true})).toBeVisible();
  page.once('dialog',d=>d.dismiss());
  await main.getByRole('button',{name:'Check out'}).click();
  await expect(main.getByRole('button',{name:'Take break'})).toBeVisible();
  page.once('dialog',d=>d.accept());
  await main.getByRole('button',{name:'Check out'}).click();
  await expect(main.getByRole('button',{name:'Check in',exact:true})).toBeVisible();
  await page.getByRole('navigation').getByRole('link',{name:'Attendance',exact:true}).click();
  await expect(page.getByLabel('Monthly attendance calendar')).toBeVisible();
  await page.getByRole('button',{name:'2026-12-30 Present'}).click();
  await expect(main.getByRole('heading',{name:'2026-12-30 · Present'})).toBeVisible();
  await page.setViewportSize({width:360,height:800});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole('button',{name:'Open navigation'}).click();
  await page.getByRole('link',{name:'Settings',exact:true}).click();
  await page.getByRole('button',{name:'Ocean Dark'}).click();
  await expect(page.locator('.ocean-shell')).toHaveAttribute('data-theme','dark');
});

test('admin preview records, filters and attendance correction',async({page})=>{
  await page.goto('/preview/admin/work-hours');
  const main=page.locator('#workspace-main');
  await main.getByLabel('Search intern').fill('Alex Morgan');
  await expect(main.locator('.work-table tbody tr')).toHaveCount(1);
  await main.getByRole('button',{name:'Details',exact:true}).click();
  await expect(main.getByRole('heading',{name:'Audit history'})).toBeVisible();
  await main.getByRole('button',{name:'Correct hours',exact:true}).click();
  await main.getByLabel('Productive seconds').fill('18000');
  await main.getByLabel('Reason',{exact:true}).fill('Fictional correction for demo');
  page.once('dialog',d=>d.accept());
  await main.getByRole('button',{name:'Save hours correction'}).click();
  await expect(main.getByText('Hours corrected',{exact:true})).toBeVisible();
  await expect(main.locator('.work-audit')).toContainText('Fictional correction');
  await page.getByRole('navigation').getByRole('link',{name:'Attendance',exact:true}).click();
  await expect(main.getByRole('heading',{name:'Attendance management'})).toBeVisible();
  await main.getByLabel('Search intern').fill('Alex Morgan');
  await expect(main.locator('.work-table tbody tr').first()).toBeVisible();
});

test('dashboard work summary digits stay inline and tiles remain compact at each breakpoint',async({page})=>{
  await page.clock.install({time:new Date('2026-12-30T09:41:00Z')});
  await page.goto('/preview/intern');
  const stats=page.locator('.today-stats .stat-tile');
  await expect(stats).toHaveCount(2);
  await expect(stats.nth(0).locator('strong')).toHaveText(/^\d+(\.\d+)? h$/);
  await expect(stats.nth(1).locator('strong')).toHaveText(/^\d+%$/);
  for (const width of [1440, 1200, 1024, 768, 360]) {
    await page.setViewportSize({width,height:900});
    for(const tile of await stats.all()){
      const metrics=await tile.evaluate(el=>{
        const strong=el.querySelector('strong'), number=strong.querySelector('.work-number'), digit=number.querySelector('.clock-accent');
        const rect=digit.getBoundingClientRect(), remaining=document.createRange();
        remaining.selectNodeContents(number);
        const digitStyle=getComputedStyle(digit), numberStyle=getComputedStyle(number), strongStyle=getComputedStyle(strong);
        return {height:el.getBoundingClientRect().height,
          digitDisplay:digitStyle.display,numberDisplay:numberStyle.display,
          digitFont:digitStyle.fontSize,numberFont:numberStyle.fontSize,strongFont:strongStyle.fontSize,
          digitColor:digitStyle.color,restColor:numberStyle.color,
          sameLine:[...remaining.getClientRects()].every(r=>Math.abs(r.top-rect.top)<2),
          fits:el.scrollWidth<=el.clientWidth+1};
      });
      expect(metrics.height).toBeLessThanOrEqual(150);
      expect(metrics.digitDisplay).toBe('inline');
      expect(metrics.numberDisplay).toBe('inline');
      expect(metrics.digitFont).toBe(metrics.strongFont);
      expect(metrics.numberFont).toBe(metrics.strongFont);
      expect(metrics.digitColor).not.toBe(metrics.restColor);
      expect(metrics.sameLine).toBe(true);
      expect(metrics.fits).toBe(true);
    }
  }
  await page.getByRole('button',{name:'Open navigation'}).click();
  await page.getByRole('link',{name:'Settings',exact:true}).click();
  await page.getByRole('button',{name:'Ocean Dark'}).click();
  await page.setViewportSize({width:1440,height:900});
  await page.getByRole('navigation').getByRole('link',{name:'Dashboard',exact:true}).click();
  await expect(page.locator('.ocean-shell')).toHaveAttribute('data-theme','dark');
  await expect(stats.first().locator('.clock-accent')).toHaveCSS('color','rgb(255, 73, 94)');
  await expect(stats.first().locator('.clock-accent')).toHaveCSS('display','inline');
});
