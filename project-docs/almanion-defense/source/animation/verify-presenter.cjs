/* Offline two-window test, including private notes and click isolation. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict'),crypto=require('node:crypto'),pw=require('playwright');
const out=path.resolve(__dirname,'../..'),file=path.join(out,'Пульт.html');
const {cues,additional}=require('./speaker-text.cjs');
const dir=path.resolve(process.argv[3]||path.join(out,'../../.qa/presenter'));
const profile=process.argv[2]||'msedge',interactive=!process.argv.includes('--fast');
fs.mkdirSync(dir,{recursive:true});
(async()=>{
 const browser=await (profile==='msedge'?pw.chromium:pw[profile]).launch(profile==='msedge'?{channel:'msedge'}:{});
 const ctx=await browser.newContext({viewport:{width:1366,height:768},reducedMotion:'reduce',locale:'ru-RU',serviceWorkers:'block'});
 const errors=[],requests=[];
 ctx.on('weberror',e=>{errors.push(e.error().message);console.error(e.error().message)});
 await ctx.route(/^https?:/,r=>{requests.push(r.request().url());r.abort()});
 if(profile!=='webkit')await ctx.setOffline(true);
 const p=await ctx.newPage(),read=id=>p.locator('#'+id).textContent(),shoot=k=>p.screenshot({path:path.join(dir,profile+'-'+k+'.png')});
 const settle=async(index,pad=288)=>{
  await p.waitForFunction(i=>!unavailable()&&cue.full===i&&by('current').textContent===ALL[i].label,index,{timeout:22500});
  if(pad)await p.waitForTimeout(pad);
 };
 const makeWindow=async index=>{
  const [a]=await Promise.all([p.waitForEvent('popup',{timeout:15000}),p.locator('#launch').click()]);
  await p.waitForFunction(()=>document.body.dataset.link==='live',null,{timeout:17000});
  await settle(index);
  assert.equal(await a.evaluate(()=>DEMO.index),index);
  assert.equal(await a.locator('#words,#clock,#list,#questions,#schedule,#connection').count(),0);
  assert(!(await a.content()).includes(cues[0][2]));
  return a;
 };
 try{
  await p.goto(pathToFileURL(file).href);
  if(profile==='webkit')await ctx.setOffline(true);
  await p.waitForFunction(()=>by('current').textContent==='Almanion');
  const hash=crypto.createHash('sha256').update(await p.evaluate(()=>PROJECTION)).digest('hex');
  assert.equal(hash,require('./../../manifest.json').sha256);
  await shoot('intro');
  const layouts=[];
  for(const [width,height] of [[1366,768],[1280,720],[1024,768],[900,610],[390,844]]){
   await p.setViewportSize({width,height});
   const result=await p.evaluate(async()=>{
    await document.fonts.ready;
    const excess=[],cut=[],h=[];
    const measure=()=>{const d=document.documentElement;
      if(d.scrollWidth>innerWidth+1)excess.push(cue.full);
      h.push(Math.round(by('next').getBoundingClientRect().bottom-innerHeight));
      if(by('words').scrollHeight>by('words').clientHeight+1)cut.push(cue.full);
    };
    for(const entry of ALL){update(entry.full,'full');measure()}
    for(const entry of short){update(entry.full,'short');measure()}
    return {excess,cut,most:Math.max(...h)};
   });
   assert.deepEqual(result.excess,[]);assert.deepEqual(result.cut,[]);
   if(width>=1024)assert(result.most<1,'next button is below the fold at '+width+' by '+result.most);
   layouts.push([width,height,result.most]);
   await p.evaluate(()=>update(18,'short'));await shoot('layout'+width);
  }
  console.log(profile,'layouts',layouts);
  await p.setViewportSize({width:1366,height:768});
  await p.evaluate(()=>update(0,'short'));
  await p.keyboard.press('Space');await settle(1);
  assert.equal(await read('words'),cues[1][2]);
  let a=await makeWindow(1);
  await a.screenshot({path:path.join(dir,profile+'-audience.png')});
  await p.locator('#timer').click();await p.waitForTimeout(1150);await p.locator('#timer').click();
  assert.notEqual(await read('elapsed'),'0:00');
  const saved=await read('elapsed');
  await p.keyboard.press('PageDown');await settle(2);
  assert.equal(await a.evaluate(()=>DEMO.index),2);
  await a.keyboard.press('ArrowRight');await settle(3);
  assert.equal(await read('elapsed'),saved);
  await p.locator('#reset').click();assert.equal(await read('elapsed'),'0:00');
  await p.locator('#chapters').click();await p.locator('[data-mode=full]').click();
  assert.equal(await p.locator('#items button').count(),44);
  await p.locator('[data-full="26"]').click();await settle(26);
  assert.equal(await read('words'),additional.find(s=>s[0]===26)[2]);
  await a.keyboard.press('m');await a.locator('[data-route-mode=short]').first().click();
  await p.waitForFunction(()=>mode==='short');
  assert((await read('index')).includes('+'));
  await a.keyboard.press('Escape');
  await p.keyboard.press('PageDown');await settle(27);
  assert.equal(await read('words'),cues[19][2]);
  await p.locator('#again').click();await settle(27);
  await p.locator('#prev').click();await settle(25);
  await p.locator('#questions').click();await p.locator('summary').first().click();
  await p.keyboard.press('Space');assert.equal(await a.evaluate(()=>DEMO.index),25);
  await shoot('answers');
  await p.keyboard.press('Escape');await p.locator('#answers').waitFor({state:'hidden'});
  await a.keyboard.press('m');await a.locator('#detail-open').click();
  await p.waitForFunction(()=>modal&&by('next').disabled);
  await p.keyboard.press('PageDown');assert.equal(await a.evaluate(()=>DEMO.index),25);
  await a.keyboard.press('Escape');await settle(25);await a.keyboard.press('Escape');
  await p.keyboard.press('End');await settle(43);assert(await p.locator('#next').isDisabled());
  await a.keyboard.press('Home');await settle(0);
  await p.locator('#next').dblclick({delay:24});await settle(1);
  assert.equal(await a.evaluate(()=>DEMO.index),1);
  await a.close();await p.waitForFunction(()=>!api);
  await p.keyboard.press('ArrowRight');await settle(2);
  a=await makeWindow(2);await shoot('linked');
  if(interactive){
   await a.evaluate(()=>DEMO.setReduced(false));
   await p.keyboard.press('Space');await p.waitForFunction(()=>held);
   await p.keyboard.press('Space');await p.keyboard.press('PageDown');
   await p.waitForFunction(()=>cue.full===3&&held);
   await settle(3);assert.equal(await a.evaluate(()=>DEMO.index),3);
   await a.keyboard.press('ArrowLeft');
   await p.waitForFunction(()=>remoteBusy&&cue.full===2);
   await settle(2);
   await p.locator('#again').click();await settle(2);
   await a.evaluate(()=>DEMO.setReduced(true));
   await p.keyboard.press('Home');await settle(0);
   for(let i=1;i<30;i++){
    await p.keyboard.press('ArrowRight');
    const full=await p.evaluate(i=>short[i].full,i);
    await settle(full);assert.equal(await a.evaluate(()=>DEMO.index),full);
    assert.equal(await read('words'),cues[i][2]);
   }
  }
  await p.close();await a.keyboard.press('Home');await a.waitForFunction(()=>!DEMO.busy&&DEMO.step===0);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log(profile,'PASS no external requests, identical audience HTML, presenter keys, audience keys, cue privacy, timer, replay, Q&A, close and reconnect.');
 }catch(e){if(!p.isClosed()){await shoot('error').catch(()=>{});console.error(await p.evaluate(()=>[document.body.dataset.link,document.getElementById('feedback')?.innerText,document.getElementById('index')?.innerText,document.getElementById('state')?.innerText]))}throw e}
 finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
