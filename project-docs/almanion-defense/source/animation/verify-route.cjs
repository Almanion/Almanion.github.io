/* Browser checks shared by the December site features. Test the actual
   compiled file with its own fonts and no requests, including on Replay. */
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{pathToFileURL}=require('node:url');
const out=path.resolve(__dirname,'../..'),file=path.join(out,'Almanion.html'),ev=path.join(out,'evidence-v2');
const digest=require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const snap=async p=>p.evaluate(()=>{
 const d=doc(),home=frames.home.contentDocument;
 const show=n=>!!(n&&n.getClientRects().length&&n.getBoundingClientRect().width&&!n.hidden);
 const modal=d.querySelector('#accountOverlay .auth-modal');
 const record=n=>n?[n.id,n.className,n.getBoundingClientRect().toJSON()]:null;
 const note=d.querySelector('#demo-note'),saved=d.querySelector(ReaderStates.saved);
 const parts=[d.querySelector('#sidebar'),d.querySelector('#sidebar .nav-menu'),d.querySelector('#kcContent')].filter(n=>n);
 const row=home.querySelector('#homeQuickGrid');
 return {step,index:DEMO.index,pose:{...pose},cursor:{...cursor},page:currentPage,
  theme:d.documentElement.dataset.exp,scroll:[d.defaultView.scrollY,...parts.map(n=>n.scrollTop)],
  topic:d.querySelector('article.exp-reader-current')?.id||null,account:d.querySelector('#accountBtn').classList.contains('signed-in'),
  avatar:d.querySelector('#accountBtn .profile-monogram')?.textContent,
  modal:show(modal)?record(modal):null,
  form:show(modal)?[...modal.querySelectorAll('input')].map(n=>[n.id,n.type,n.type==='password'?n.value.length:n.value]):[],
  heading:modal?.querySelector('h2')?.textContent,dialogControls:modal?[...modal.querySelectorAll('a,button')].map(n=>n.id):[],
  savedList:show(note)&&note.querySelector('[data-note-navigate]')?[note.querySelector('.personal-note-card strong').textContent,note.querySelector('.personal-note-card p').textContent,note.querySelector('[data-note-navigate]').dataset.noteNavigate]:null,
  editor:show(note)&&note.querySelector('textarea')?[note.querySelector('textarea').value,note.querySelector('.personal-note-count').textContent,note.querySelector('.personal-notes-privacy').textContent]:null,
  saved:saved?.classList.contains('has-note'),grid:[...row.children].map(c=>c.dataset.quickId),
  firstLink:row.firstElementChild.getAttribute('href'),recentTitle:show($('recent-visit')),
  ring:$('focus').style.opacity==='1'?$('focus').getAttribute('style'):null,
  noOldEditor:!home.querySelector('#homeQuickCustomize,#homeQuickDialog'),cam:Cosmos.telemetry.camera};
});
async function verify(name,steps,validate){
 fs.mkdirSync(ev,{recursive:true});
 const b=await chromium.launch({channel:'msedge'});
 try{
  const p=await b.newPage(),errors=[],requests=[],cases=[];
  p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:/,r=>{requests.push(r.request().url());r.abort()});
  await p.context().setOffline(true);
  const move=async(s,options={})=>{
   const same=await p.evaluate(s=>{gate=0;return DEMO.step===s},s);
   if(same&&!options.replay)return;
   assert.equal(await p.evaluate(([s,options])=>DEMO.go(s,options),[s,options]),true);
  };
  for(const width of [1920,1366]){
   await p.setViewportSize({width,height:width===1920?1080:768});await p.goto(pathToFileURL(file).href);
   await p.waitForFunction(()=>window.DEMO);
   const order=await p.evaluate(()=>{DEMO.setMode('full');return DEMO.order});
   const expected={};
   for(const s of steps){await move(s,{instant:true});expected[s]=await snap(p);assert.equal(expected[s].step,s);assert(expected[s].noOldEditor)}
   await validate(p,expected,order);
   for(const s of steps){
    const from=order[order.indexOf(s)-1];
    await move(from,{instant:true});
    const logStart=await p.evaluate(()=>actionLog.length);
    await move(s);
    const after=await snap(p);
    assert.deepEqual(after,expected[s],'animated '+s);
    const clicks=await p.evaluate(i=>actionLog.slice(i),logStart);
    for(const {point:a,pose:v,rect:r,selector} of clicks){
     assert(r.w&&r.h&&a.x>=r.x&&a.x<=r.x+r.w&&a.y>=r.y&&a.y<=r.y+r.h,'target '+selector);
     assert(a.x>=v.x&&a.x<=v.x+v.w&&a.y>=v.y+42&&a.y<=v.y+v.h,'viewport '+selector);
    }
    await p.screenshot({path:path.join(ev,name+'-'+s+'-'+width+'.png')});
    await move(s,{replay:true});assert.deepEqual(await snap(p),expected[s],'replay '+s);
    await move(from);
    if(expected[from])assert.deepEqual(await snap(p),expected[from],'back '+from);
    await p.evaluate(()=>DEMO.setReduced(true));await move(s);assert.deepEqual(await snap(p),expected[s],'reduced '+s);
    await p.evaluate(()=>DEMO.setReduced(false));
    await move(0,{instant:true});await p.evaluate(()=>toc());
    await p.locator('#toc-items [data-step="'+s+'"]').click();await p.waitForFunction(()=>!DEMO.busy);
    assert.deepEqual(await snap(p),expected[s],'outline '+s);
    if(after.modal){
     const m=after.modal[2],v=after.pose;
     assert(m.x*v.z+v.tx>=-2&&m.y*v.z+v.ty>=-2&&m.right*v.z+v.tx<v.w+2&&m.bottom*v.z+v.ty<v.h-40,'form fits '+s);
    }
    cases.push({width,step:s,display:after.index,clicks:clicks.map(c=>c.selector)});
   }
  }
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  const report={htmlSha256:digest,revision:require('./release.json').revision,tests:['animated','back','replay','reduced','outline','clickTarget'],cases,errors,requests};
  fs.writeFileSync(path.join(ev,name+'-verification.json'),JSON.stringify(report,null,2)+'\n');
  console.log('PASS',name,cases.length,'real browser runs.');
 }finally{await b.close()}
}
module.exports=verify;
