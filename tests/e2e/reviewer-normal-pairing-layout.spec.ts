import {test,expect} from '@playwright/test';

test('reviewer: pairing screen fits a 390px window without horizontal scrolling',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  const measurements=await page.evaluate(()=>({
    viewport:innerWidth,width:document.documentElement.scrollWidth,
    offenders:[...document.querySelectorAll('body *')].map(e=>({tag:e.tagName,cls:e.className,right:e.getBoundingClientRect().right,width:e.getBoundingClientRect().width})).filter(e=>e.right>innerWidth+1).slice(0,12),
  }));
  console.log('LAYOUT_MEASUREMENTS',JSON.stringify(measurements));
  await page.screenshot({path:'E:/Anansi/evidence/normal-repair-windows-pairing-390.png',fullPage:true});
  expect(measurements.width).toBeLessThanOrEqual(measurements.viewport);
});

test('reviewer: new connection header fits a 320px window without clipping controls',async({page})=>{
  await page.setViewportSize({width:320,height:844});
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Connection details'})).toBeVisible();
  const measurements=await page.evaluate(()=>({
    viewport:innerWidth,width:document.documentElement.scrollWidth,
    offenders:[...document.querySelectorAll('body *')].map(e=>({tag:e.tagName,cls:e.className,right:e.getBoundingClientRect().right,width:e.getBoundingClientRect().width})).filter(e=>e.right>innerWidth+1),
  }));
  console.log('LAYOUT_320',JSON.stringify(measurements));
  await page.screenshot({path:'E:/Anansi/evidence/stabilization-windows-pairing-320.png',fullPage:true});
  expect(measurements.width).toBeLessThanOrEqual(measurements.viewport);
  expect(measurements.offenders).toEqual([]);
});
