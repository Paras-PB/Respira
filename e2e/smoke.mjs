import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server=await preview({preview:{host:'127.0.0.1',port:4173,strictPort:true}});
const baseURL='http://127.0.0.1:4173';
const browser=await chromium.launch();
const errors=[];
const key='respira.v4.snapshot';
try {
  for (const width of [375,1440]) {
    const ctx=await browser.newContext({baseURL,viewport:{width,height:900}});
    ctx.setDefaultTimeout(10000);
    ctx.on('page',page=>page.on('pageerror',err=>errors.push(err.message)));
    await ctx.route(/^https:\/\//,route=>route.abort());
    await ctx.addInitScript(()=>{
      Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{
        if (window.deferMicrophone) return new Promise(()=>{});
        throw new DOMException('Test denial','NotAllowedError');
      }}});
      Object.defineProperty(window,'DeviceMotionEvent',{configurable:true,value:{requestPermission:async()=>'denied'}});
    });
    const page=await ctx.newPage();
    const button=name=>page.getByRole('button',{name,exact:true}).first();
    const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)??'null'),key);
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal scroll at '+page.url());
    await page.goto('/summary');
    await button('Explore demo').click();
    await page.getByLabel('Date range').selectOption('30');
    assert.equal(await page.locator('.coughs .bars button').count(),30);
    await page.locator('.coughs .bars button').first().click();
    assert.equal(await page.locator('.pm25 .bars button').first().getAttribute('aria-pressed'),'true');
    await fits();
    await button('Doctor Brief').click();
    await page.getByText('DEMO · FICTIONAL RECORDS').waitFor();
    await page.emulateMedia({media:'print'});
    assert.ok(await page.locator('.topline').isHidden());
    assert.ok(await page.locator('.sheet').isVisible());
    assert.ok((await page.pdf({format:'A4'})).length>1000);
    await page.emulateMedia({media:'screen'});
    await button('Exit demo').click();
    assert.equal(await read(),null);
    await button('Start tracking').click();
    await button('Add cough manually').click();
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.state.events[0]?.source==='manual',key);
    await button('Undo last cough').click();
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.state.events.length===0,key);
    await button('Add cough manually').click();
    await page.evaluate(()=>{window.deferMicrophone=true});
    await button('Start Microphone').click();
    await button('Cancel startup').click();
    await page.evaluate(()=>{window.deferMicrophone=false});
    await button('Start Microphone').click();
    await page.getByText(/Microphone unavailable/).waitFor();
    await fits();
    await page.goto('/vitals');
    await page.getByRole('button',{name:/Start \d+s Scan/}).click();
    await page.getByText(/permission denied/i).waitFor();
    await fits();
    for (const path of ['/checkin','/report','/trends','/profile']) {
      await page.goto(path);
      await page.locator('.content h2').first().waitFor();
      await fits();
    }
    // A download request can be cancelled. Only a matching file permits replacement.
    const before=await read();
    const incoming={app:'respira',version:1,state:{...before.state,events:[]}};
    const file=buffer=>({name:'test.json',mimeType:'application/json',buffer});
    const choose=async (name,buffer)=>{
      const [picker]=await Promise.all([page.waitForEvent('filechooser'),button(name).click()]);
      await picker.setFiles(file(buffer));
    };
    const target=Buffer.from(JSON.stringify(incoming));
    await choose('Import backup',target);
    const replace=button('Replace records');
    await replace.waitFor();
    assert.ok(await replace.isDisabled());
    await choose('Verify saved copy',target);
    await page.getByText(/does not match the current records/).waitFor();
    assert.ok(await replace.isDisabled());
    const [recovery]=await Promise.all([page.waitForEvent('download'),button('Save recovery copy').click()]);
    assert.equal(recovery.suggestedFilename(),'respira-recovery.json');
    const bytes=await readFile(await recovery.path());
    assert.deepEqual(JSON.parse(bytes.toString()).state,before.state);
    assert.ok(await replace.isDisabled());
    await choose('Verify saved copy',bytes);
    await page.getByText('Recovery copy verified.').waitFor();
    assert.ok(await replace.isEnabled());
    page.once('dialog',d=>d.dismiss());
    await replace.click();
    assert.deepEqual(await read(),before);
    await page.locator('#profile-name').fill('Test profile');
    await button('Save Profile').click();
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).state.profile.name==='Test profile',key);
    assert.ok(await replace.isDisabled());
    await button('Cancel').click();
    await fits();

    const other=await ctx.newPage();
    await other.goto('/summary');
    await other.getByRole('heading',{name:'Respiratory dashboard'}).waitFor();
    page.once('dialog',d=>d.accept());
    await button('Clear records').click();
    await other.getByText(/Records changed in another tab/).waitFor();
    assert.equal((await read()).state.events.length,0);
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.goto('/trends');
    await page.getByText('Tracking calendar',{exact:true}).waitFor();
    await ctx.close();
    console.log('Passed at '+width+'px');
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await server.close();
}
