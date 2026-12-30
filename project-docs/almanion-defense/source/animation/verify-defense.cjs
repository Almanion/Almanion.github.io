/* Real presenter input, in reading order. Pauses are compared with the
   canonical route after an animation, its replay and its inverse. */
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('url'),crypto=require('node:crypto');
const out=path.resolve(__dirname,'../..'),file=path.join(out,'Almanion.html'),ev=path.join(out,'evidence-v2');
const directory=process.argv[2]||path.resolve(out,'../../.qa/defense');
const expected=[0,33,1,2,3,4,5,6,8,10,30,32,13,15,16,17,18,19,20,21,22,23,24,25,26,27,41,28,29,34];
fs.mkdirSync(directory,{recursive:true});
const snap=async p=>p.evaluate(()=>{
 const d=doc(),home=frames.home.contentDocument;
 const visible=n=>!!(n&&n.getClientRects().length&&n.getBoundingClientRect().width&&!n.hidden&&getComputedStyle(n).visibility!=='hidden');
 const get=sel=>d.querySelector(sel);
 const modal=get('#accountOverlay .auth-modal');
 const note=get('#demo-note'),list=get('#kcSelectOverlay'),review=get('#kcReviewOverlay');
 const display=n=>visible(n)?n.innerText.trim().replace(/\s+/gu,' ').slice(0,320):null;
 const model=NebulaJourney.owns(step);
 const selected=d.querySelector('article.exp-reader-current');
 const active=visible($('focus'))&&$('focus').style.opacity==='1';
 return {step:DEMO.step,index:DEMO.stopIndex,page:currentPage,theme:d.documentElement.dataset.exp,pose:DEMO.pose,cursor:DEMO.cursor,
  query:get('#searchInput')?.value??null,match:d.documentElement.hasAttribute('data-search-hit'),
  status:$('status').textContent,flow:DEMO.mode,topic:selected?.id||null,account:get('#accountBtn').classList.contains('signed-in'),
  scroll:[d.defaultView.scrollY,...['#sidebar','.nav-menu','#kcContent','#kcSelectOverlay .kc-select-scroll'].map(s=>visible(get(s))?get(s).scrollTop:null)],
  list:display(list),review:display(review),note:display(note),draft:visible(note)?note.querySelector('textarea')?.value:null,modal:display(modal),
  home:[...home.querySelector('#homeQuickGrid').children].map(n=>n.dataset.quickId),
  saved:d.querySelector(ReaderStates.saved)?.classList.contains('has-note'),
  panel:model?$('panel').innerText.trim().replace(/\s+/gu,' '):null,
  graph:model&&visible($('graph'))?$('graph').innerHTML:null,
  focus:active?Object.fromEntries(['left','top','width','height'].map(k=>[k,$('focus').style[k]])):null,
  camera:Cosmos.telemetry.camera,menu:$('controls').dataset.open==='true',
  route:$('stage').dataset.route,overlays:[...document.querySelectorAll('dialog[open]')].map(e=>e.id),
  tail:d.querySelectorAll('.kc-motion-ghost,.demo-old-review,.demo-overlay-clone').length};
});
const hash=o=>crypto.createHash('sha256').update(o).digest('hex');
(async()=>{
 const b=await chromium.launch({channel:'msedge'});
 try{
  const p=await b.newPage(),errors=[],requests=[],cases=[],counts={};
  p.setDefaultTimeout(18500);
  p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:/,r=>{requests.push(r.request().url());r.abort()});
  await p.context().setOffline(true);
  for(const [width,height,reduce] of [[1366,768,false],[1920,1080,true]]){
   const log=s=>console.log(width,reduce?'reduced':'motion',s);
   await p.setViewportSize({width,height});await p.emulateMedia({reducedMotion:reduce?'reduce':'no-preference'});
   await p.goto(pathToFileURL(file).href);await p.waitForFunction(()=>window.DEMO);
   assert.deepEqual(await p.evaluate(()=>DEMO.stops),expected);
   assert.equal(await p.evaluate(()=>DEMO.mode),'short');
   const {reference:initialOutcomes,trace}=await p.evaluate(()=>({reference:JSON.stringify(DEMO.OUTCOMES),trace:JSON.stringify(LearningMotion.trace)}));
   const control=async action=>{
    await p.evaluate(()=>{gate=0});
    if(['prev','replay','next'].includes(action)){
     await p.keyboard.press('m');await p.locator('#'+action).click();
    }else if(action==='surface'){
     await p.mouse.dblclick(17,72);
    }else await p.keyboard.press(action);
    await p.waitForFunction(()=>!DEMO.busy);
   };
   const checkpoint=[];
   for(const [i,s] of expected.entries()){
    if(s)await p.evaluate(s=>{gate=0;return DEMO.go(s,{instant:true})},s);
    const state=await snap(p);checkpoint.push(state);
    assert.equal(state.index,i);assert.equal(state.route,'short');
    assert(state.status.startsWith(String(i).padStart(2,'0')+' / 29'));
    assert.equal(state.step,s);assert.equal(state.menu,false);assert.equal(state.tail,0);
   }
   const compare=async (i,duration,kind)=>{
    const actual=await snap(p),reference=checkpoint[i];
    const fields=Object.keys(reference).filter(k=>JSON.stringify(actual[k])!==JSON.stringify(reference[k]));
    if(fields.length){
     const key=kind+'-'+width+'-'+i;
     fs.writeFileSync(path.join(directory,key+'.json'),JSON.stringify({actual,reference,fields},null,2));
     await p.screenshot({path:path.join(directory,key+'.png')});
     throw Error('Endpoint '+key+' differs in '+fields.join(', '));
    }
    const ok=await p.evaluate(([reference,trace])=>JSON.stringify(DEMO.OUTCOMES)===reference&&JSON.stringify(LearningMotion.trace)===trace,[initialOutcomes,trace]);
    assert(ok,'synthetic example must not change after '+kind+' '+i);
    cases.push({width,i,s:expected[i],kind,duration,sha256:hash(JSON.stringify(reference)).slice(0,16)});
    counts[kind]=(counts[kind]||0)+1;
   };
   await control('Home');await compare(0,0,'home');
   const keys=['PageDown','Space','ArrowRight','next','surface'];
   for(let i=1;i<expected.length;i++){
    const start=Date.now();
    if(i===2&&!reduce){
     await p.evaluate(()=>{gate=0});
     await p.keyboard.down('ArrowRight');await p.keyboard.down('ArrowRight');
     await p.keyboard.press('PageDown');await p.keyboard.press('Space');await p.keyboard.up('ArrowRight');
     assert(await p.evaluate(()=>DEMO.busy));
     assert.equal(await p.evaluate(()=>DEMO.setMode('full')),false);
     await p.waitForFunction(()=>!DEMO.busy);
    }else await control(keys[(i-1)%keys.length]);
    await compare(i,Date.now()-start,'next');
    if([2,6,11,14,16,18,20,24,26,27,28,29].includes(i))await p.screenshot({path:path.join(directory,width+'-'+String(i).padStart(2,'0')+'.png')});
    if(i%5===0)log('forward '+i);
   }
   log('forward passed');
   for(let i=expected.length-1;i>=0;i--){
    const start=Date.now();await control('replay');await compare(i,Date.now()-start,'replay');
    if(i===0)break;
    const before=Date.now();await control(['ArrowLeft','PageUp','prev'][i%3]);await compare(i-1,Date.now()-before,'back');
    if(i%5===0)log('replay and back '+i);
   }
   await control('End');await compare(29,0,'end');
   await p.keyboard.press('m');await p.locator('#toc-open').click();
   assert.equal(await p.locator('#toc-items button').count(),30);
   await p.locator('#toc [data-route-mode="full"]').click();
   assert.equal(await p.locator('#toc-items button').count(),44);
   await p.locator('#toc [data-step="35"]').click();await p.waitForFunction(()=>!DEMO.busy);
   assert.equal(await p.evaluate(()=>DEMO.step),35);
   await p.keyboard.press('m');await p.locator('#toc-open').click();
   await p.locator('#toc [data-route-mode="short"]').click();
   await p.locator('#toc [data-step="22"]').click();await p.waitForFunction(()=>!DEMO.busy);
   await compare(20,0,'outline');
   await p.setViewportSize({width:1024,height:768});await p.setViewportSize({width,height});
   await p.waitForFunction(()=>Math.abs($('stage').getBoundingClientRect().width-1920*Math.min(innerWidth/1920,innerHeight/1080))<.2);
   await compare(20,0,'resize');
   await p.goto(pathToFileURL(file).href+'?mode=full');await p.waitForFunction(()=>window.DEMO);
   assert.equal(await p.evaluate(()=>DEMO.mode),'full');assert.equal(await p.evaluate(()=>DEMO.stops.length),44);
   log('keyboard, controls, replay, resize and outline passed');
  }
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  fs.mkdirSync(ev,{recursive:true});
  fs.writeFileSync(path.join(ev,'defense-verification.json'),JSON.stringify({htmlSha256:hash(fs.readFileSync(file)),counts,errors,requests,cases},null,2)+'\n');
  console.log('PASS',counts);
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
