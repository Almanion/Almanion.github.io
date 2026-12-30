/* Record a local production build with no external requests or user data.
   Keep the real components that are visible in this talk. Equations and
   menus are live DOM/SVG nodes in the exported file, never screenshots. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {isolated,account,host,topic,initial,now,note,write,revision}=require('./release.cjs');
const first='metody-molekulyarnoy-fiziki',searchTopic='pogreshnosti-izmereniy';
const clean=async(page,home=false)=>page.evaluate(({topics,home})=>{
 const d=document.body.cloneNode(true);
 const main=d.querySelector('main');
 const strip='script,canvas,iframe,noscript,style,template,#nySnowflakes,.snowflake,.toast-container,[data-owner-only],#homeArtEditor,#homeArtReview,#homeArtWorkspace,.account-notification-popover,#accountOverlay';
 d.querySelectorAll(strip).forEach(n=>n.remove());
 d.querySelectorAll('article.topic').forEach(t=>{if(!topics.includes(t.id))t.remove()});
 d.querySelectorAll('[inert]').forEach(n=>n.removeAttribute('inert'));
 d.querySelectorAll('.toast,.notification-panel,[data-personal-copy]').forEach(n=>n.remove());
 d.querySelectorAll('[data-duty-summary]').forEach(n=>{n.removeAttribute('title');n.textContent='Нет дежурства'});
 d.querySelectorAll('*').forEach(e=>{
  for(const a of [...e.attributes])if(/^on/i.test(a.name)||['nonce','data-uid','data-email','srcset','contenteditable','loading','decoding'].includes(a.name))e.removeAttribute(a.name);
  if(e.matches('input:not([type="checkbox"],[type="radio"],[type="range"])'))e.removeAttribute('value');
 });
 d.querySelectorAll('[aria-hidden=true]:is(.sidebar,.home-container,.main-content,.content-section)').forEach(n=>n.removeAttribute('aria-hidden'));

 if(home){
  for(const n of d.querySelectorAll('[id^="homeArt"],.home-art-viewer,.home-art-editor,.home-art-toolbar,#homeDailyDuty,[data-home-daily-duty]'))if(!n.contains(main))n.remove();
 }
 const classes=[...d.classList].filter(x=>!['animations-max','modal-open','kc-dialog-open','exp-dark','page-leaving','page-entering','inert','account-modal-open'].includes(x)).join(' ');
 const styles=[...document.querySelectorAll('link[rel="stylesheet"]')].filter(n=>!n.disabled&&n.media!=='print').map(n=>new URL(n.href).pathname.slice(1));
 return {body:d.innerHTML,classes,styles:[...new Set(styles)],inlineStyles:[...document.querySelectorAll('style:not([data-page-transitions])')].map(e=>e.textContent),
  attributes:Object.fromEntries([...d.attributes].filter(a=>['data-note-subject','data-reader-layout','data-note-scale','data-home-layout'].includes(a.name)).map(a=>[a.name,a.value]))};
},{topics:[first,topic,searchTopic],home});
const nav=async(p,id)=>{
 await p.evaluate(id=>document.querySelector('a[href="#'+id+'"]').click(),id);
 await p.waitForFunction(id=>document.getElementById(id).classList.contains('exp-reader-current'),id);
 await p.waitForTimeout(330);await p.evaluate(()=>document.fonts.ready);
};
async function waitReader(p){
 await p.waitForFunction(()=>document.querySelector('#settingsButtonSidebar')&&document.querySelector('#knowledgeCheckBtn')&&document.querySelector('#personalNotesButton')&&document.querySelector('.exp-reader-topic'));
 await p.evaluate(()=>document.fonts.ready);
}
const current=()=>({
 id:document.querySelector('.exp-reader-current').id,
 tools:document.querySelector('.note-reader-controls').outerHTML,footer:document.querySelector('.exp-reader-footer').outerHTML,
 group:[...document.querySelectorAll('#sidebar .nav-group')].map(n=>[n.className,n.querySelector('button').getAttribute('aria-expanded'),n.querySelector('ul')?.getAttribute('style')]),
 active:[...document.querySelectorAll('#sidebar .active')].map(n=>n.getAttribute('href')),
 classes:document.body.className
});
async function recordHome(b){
 const {page:p,writes}=await isolated(b);
 await p.goto(host,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.AlmanionHomeDashboard&&document.querySelector('#runtimeAccountButton')&&document.querySelector('#settingsButton'));
 await account(p);await p.waitForTimeout(700);
 const grid=()=>p.locator('#homeQuickGrid').evaluate(n=>[...n.children].map(c=>c.dataset.quickId));
 const defaults=await p.locator('#homeQuickGrid').evaluate(n=>{const c=n.cloneNode(true);for(const d of c.querySelectorAll('[data-duty-summary]')){d.removeAttribute('title');d.textContent='Нет дежурства'}return c.innerHTML});
 const quick=await grid();assert.deepEqual(quick,['physics-10','matcenter','duty-10-1']);
 // Two previous guest visits and the new visit. The actual engine orders them.
 const visits=async list=>p.evaluate(list=>{
  list.forEach((id,i)=>localStorage.setItem('almanion.home.recent.v1:guest:'+id,String(1000+i)));
  window.dispatchEvent(new StorageEvent('storage',{key:'almanion.home.recent.v1:guest:'+list.at(-1)}));
 },list);
 const prior=['literature-10','chemistry-10','matcenter'];
 await visits(prior);
 assert.deepEqual(await grid(),[...prior].reverse());
 const before=await clean(p,true);await visits([...prior,'physics-10']);
 assert.deepEqual(await grid(),['physics-10','matcenter','chemistry-10']);
 const after=await p.locator('#homeQuickGrid').evaluate(n=>n.innerHTML);
 const details=await p.evaluate(()=>({tab:document.querySelector('.grade-tab[aria-selected="true"]')?.dataset.grade,css:document.documentElement.dataset.exp,svg:document.querySelectorAll('.home-garland use').length,header:document.querySelector('#accountBtn').outerHTML.slice(0,104)}));
 write('home.json',{...before,revision,after,quick,defaults,prior:[...prior].reverse(),visited:await grid(),details});
 assert.deepEqual(writes,[]);await p.close();console.log('Home',before.body.length,details);
}
async function recordPhysics(b){
 const {page:p,writes}=await isolated(b);
 await p.goto(host+'physics-10.html',{waitUntil:'domcontentloaded'});await waitReader(p);
 const states={[first]:await p.evaluate(current)};
 await nav(p,topic);states[topic]=await p.evaluate(current);
 await require('./capture-search.cjs').record(p);
 // IntersectionObserver can coalesce the reader's initial and final
 // scroll in a slow browser. Cross the heading again if that happened.
 const targetY=await p.evaluate(()=>scrollY);
 if(!await p.locator('.note-reader-controls .exp-reader-topic.is-past-heading').count()){
  await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await p.waitForFunction(()=>document.querySelector('#pogreshnosti-izmereniy .topic-title').getBoundingClientRect().bottom>90);
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  await p.evaluate(top=>window.scrollTo({top,behavior:'instant'}),targetY);
 }
 await p.waitForFunction(()=>document.querySelector('.note-reader-controls .exp-reader-topic.is-past-heading .reader-context')?.textContent.trim().startsWith('2.2 '));
 states[searchTopic]=await p.evaluate(current);
 await p.locator('#settingsButtonSidebar').click();
 await p.locator('[data-exp-theme="light"]').click();
 const light=await p.evaluate(()=>[document.documentElement.dataset.exp,document.querySelector('#settingsModal').className,document.querySelector('[data-exp-theme="light"]').outerHTML.slice(0,188)]);
 await p.locator('[data-exp-theme="dark"]').click();await p.waitForTimeout(250);
 const dark=await p.evaluate(()=>[document.documentElement.dataset.exp,document.querySelector('[data-exp-theme="dark"]').outerHTML.slice(0,188)]);
 await p.locator('#settingsDoneBtn').click();await p.waitForTimeout(260);
 await nav(p,topic);
 const term='[data-kc-id="thermostat-definition"]',pencil=term+' .personal-note-btn';
 await p.locator(pencil).waitFor();


 await require('./capture-account.cjs').record(p);
 await p.waitForTimeout(200);
 const tools={states,light,dark};
 await p.locator(pencil).evaluate(n=>n.click());
 const dialog=p.locator('dialog.personal-notes-dialog');
 await dialog.waitFor();
 tools.dialog=await dialog.evaluate(n=>n.outerHTML);
 await p.locator('#personalNoteText').fill(note);await p.waitForTimeout(550);
 tools.drafted=await dialog.evaluate(n=>n.outerHTML);
 await p.locator('[data-note-save]').click();await dialog.waitFor({state:'hidden'});
 tools.saved=await p.locator(pencil).evaluate(n=>n.outerHTML);
 await p.locator('#personalNotesButton').click();await dialog.waitFor();
 await p.locator('dialog .personal-note-card [data-note-navigate]').waitFor();
 tools.savedList=await dialog.evaluate(n=>n.outerHTML);
 assert(tools.savedList.includes(note),'the stored note is visible in the list');
 await p.locator('dialog [data-note-close]').click();await dialog.waitFor({state:'hidden'});
 await p.evaluate(()=>document.querySelector('dialog.personal-notes-dialog')?.remove());
 console.log('Registered note',tools.saved.slice(0,113),'themes',light.slice(0,2),dark[0]);
 await p.locator('#knowledgeCheckBtn').click();await p.waitForSelector('#kcSelectOverlay');
 await p.evaluate(()=>document.querySelector('#kcSelectOverlay .kc-close').click());
 await p.clock.setFixedTime(new Date(now));
 const test=await p.evaluate(({topic,initial,now})=>{
  const kc=window.__kcFSRS;
  const cards=kc.extractCards([topic],['definition','statement','theorem']);
  const card=cards.find(n=>n.sourceId==='thermostat-definition');
  kc.persistState(card.id,initial);
  const responses=[1,2,3,4].map(g=>kc.project({...initial},g,now));
  const plan=kc.buildRecommendation(cards,now,{limit:'all'});
  return {term:card.term,answer:card.backHTML,type:card.kind,id:card.id,cards:cards.map(c=>[c.sourceId,c.term]),queue:plan.queue.map(c=>c.type),responses,
   probability:kc.retrievability(initial,now),priority:kc.recommendationScore(initial,now),interval:kc.fmtInterval(responses[2].intervalDays)};
 },{topic,initial,now});
 console.log('Plan',test.id,test.cards,test.queue,test.responses[2].stability,test.interval);
 assert.equal(test.responses[2].intervalDays,32);assert.equal(test.responses[2].stability,32.02672948);
 assert.equal(test.responses[2].difficulty,4.99022837);
 assert(!test.answer.includes(note));
 await p.locator('#knowledgeCheckBtn').click();await p.waitForSelector('#kcSelectModal');
 const pick=()=>p.locator('#kcSelectOverlay').evaluate(n=>n.outerHTML);
 const summary=async()=>p.locator('#kcSelectModal').evaluate(n=>({
   selected:n.querySelector('#kcTopicCount').textContent,
   kinds:[...n.querySelectorAll('#kcPrimaryTypeList button')].map(b=>[b.dataset.kind,b.getAttribute('aria-pressed')]),
   action:n.querySelector('#kcSelectAll').textContent,count:n.querySelector('#kcStartCount').textContent}));
 console.log('New session',await summary());
 tools.initial=await pick();
 await p.locator('#kcSelectAll').click();
 tools.clear=await pick();
 await p.locator('#kcTopicSearch').fill('1.6');
 tools.empty=await pick();
 await p.locator('.kc-deck[data-topic="'+topic+'"]').click();
 tools.allKinds=await pick();
 await p.locator('.kc-type-chip[data-kind="formula"]').click();
 tools.noFormula=await pick();
 await p.locator('.kc-type-chip[data-kind="derivation"]').click();
 console.log('Filtered',await summary());
 assert.equal(+(await p.locator('#kcStartCount').textContent()),test.cards.length);
 tools.picked=await pick();
 await p.locator('#kcStart').click();await p.locator('#kcQuestionTitle').waitFor();
 assert.equal((await p.locator('#kcQuestionTitle').textContent()).trim(),test.term);
 const front=await p.locator('#kcReviewOverlay').evaluate(n=>n.outerHTML);
 await p.locator('#kcFront').click();await p.locator('#kcBack').waitFor();
 const grades=await p.locator('.kc-grade').evaluateAll(ns=>ns.map(n=>[n.children[0].textContent,n.children[1].textContent]));
 console.log('Grades',grades);
 assert.equal(grades[2][1],test.interval);

 const physics=await clean(p);
 const check=await p.evaluate(()=>({
  articles:document.querySelectorAll('article.topic').length,
  formula:document.querySelectorAll('[data-note-block="mendeleev-clapeyron-derivation"] .katex-display').length,
  top:document.querySelector('.reader-subject')?.innerText,
  bottom:document.querySelector('#expBottomNav')?.outerHTML.slice(0,146),
  account:document.querySelector('#accountBtn')?.className,
  pills:document.querySelector('#kcCounts').innerText
 }));
 await p.locator('.kc-grade[data-g="3"]').click();await p.waitForTimeout(250);
 test.nextCard=await p.locator('#kcQuestionTitle').textContent();
 tools.next=await p.locator('#kcReviewOverlay').evaluate(n=>n.outerHTML);
 console.log('Physics',physics.body.length,check,'next',test.nextCard);
 write('physics.json',{...physics,revision,check,tools,front,grades,test});
 assert.deepEqual(writes,[]);await p.close();
}
(async()=>{const b=await chromium.launch({channel:'msedge'});try{
 if(!process.argv.includes('--reader'))await recordHome(b);
 if(!process.argv.includes('--home'))await recordPhysics(b);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
