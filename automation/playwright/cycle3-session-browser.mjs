import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, devices } from '@playwright/test';
const app='http://localhost:3001';
const apiOrigin='http://localhost:18152';

const provider='http://localhost:18252';
const browser=await chromium.launch({channel:'msedge'});
const result={api:'local actual web port 3001 / API 18152 / TTL 10s and 30s',trace:[],steps:{}};
try{
  const context=await browser.newContext({...devices['Pixel 7'],locale:'ko-KR',serviceWorkers:'block'});
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if([app,apiOrigin,provider].includes(url.origin))return route.continue();
    return route.abort();
  });
  const page=await context.newPage();
  const checkResponse=res=>{
    const url=new URL(res.url());
    if(url.origin===apiOrigin&&(/^\/api\/auth\/refresh$|^\/api\/v1\/me\/locker-reports/.test(url.pathname))) {
      result.trace.push({path:url.pathname,status:res.status(),method:res.request().method()});
    }
  };
  context.on('response',checkResponse);
  const report=page.getByText('QA Switch Report B',{exact:true});
  const extra=page.getByText('QA Switch Report B Extra',{exact:true});
  async function login(){
    await page.goto(app+'/login?returnPath=%2Fsettings',{waitUntil:'domcontentloaded',timeout:65000});
    const button=page.getByRole('link',{name:/네이버 1초 로그인/});
    await button.waitFor({state:'visible',timeout:12000});
    await sleep(800);
    const [popup]=await Promise.all([context.waitForEvent('page',{timeout:42000}),button.click({timeout:12000})]);
    const selected=popup.getByRole('link',{name:'QA account B',exact:true});
    await Promise.all([popup.waitForEvent('close',{timeout:15000}),selected.click({timeout:12000})]);
    await page.getByRole('textbox',{name:'이메일',exact:true}).waitFor({state:'visible',timeout:14000});
    await page.getByRole('button',{name:'제보 히스토리',exact:true}).click({timeout:12000});
    await report.waitFor({state:'visible',timeout:14000});
  }
  await login();
  result.steps.login={path:new URL(page.url()).pathname,ownReport:true};
  await sleep(11500);
  const i=result.trace.length;
  await report.click({timeout:8000});
  await page.getByRole('dialog',{name:/제보 상세/}).getByText('QA detail for account B',{exact:true}).waitFor({state:'visible',timeout:11000});
  const renew=result.trace.slice(i);
  result.steps.renew={visible:true,trace:renew};
  assert.ok(renew.some(x=>x.status===401),'first access should expire');
  assert.ok(renew.some(x=>x.path==='/api/auth/refresh'&&x.status===200),'refresh must succeed');
  await page.getByRole('dialog',{name:/제보 상세/}).getByRole('button',{name:'닫기',exact:true}).click();
  await sleep(31500);
  const j=result.trace.length;
  await extra.click({timeout:8000});
  await page.waitForFunction(()=>!document.body.innerText.includes('QA Switch Report B Extra'),null,{timeout:10000}).catch(()=>null);
  const expired=result.trace.slice(j);
  const snapshot=(await page.locator('body').innerText()).trim().split('\n').filter(Boolean).slice(0,20);
  const protectedText=await report.isVisible() || await extra.isVisible() || await page.getByText('QA detail for account B',{exact:true}).isVisible();
  result.steps.expired={protectedText,path:new URL(page.url()).pathname,screen:snapshot,trace:expired};
  assert.ok(expired.some(x=>x.path==='/api/auth/refresh'&&x.status===400),'expired refresh rejection required');
  assert.equal(protectedText,false,'protected records remained visible');
  await login();
  result.steps.relogin={path:new URL(page.url()).pathname,ownReportVisible:await report.isVisible()};
  assert.equal(result.steps.relogin.path,'/my/reports');
  result.pass=true;
}catch(err){result.error=String(err.message).split('\n')[0];process.exitCode=2}
finally{await browser.close();console.log(JSON.stringify(result,null,2));}
