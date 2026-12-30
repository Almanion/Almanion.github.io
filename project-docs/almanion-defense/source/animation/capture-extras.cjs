/* Record four optional live examples. The storage test runs in a new
   browser profile against loopback only. No account or SDK is needed. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {isolated,site,write,host,topic,revision,now,initial}=require('./release.cjs');
const outer=n=>n.outerHTML;
// The reader measures the empty grid while its dialog is still scaling in.
// Serialize only that bitmap's backing-store attributes at the recorded
// viewport. There is no drawing in outerHTML. The table view hides the
// grid and study-ink.js measures the visible area again on sketch mount.
// Leave the live canvas and every card, formula and control untouched.
const grid={
 tables:[502,316,'25.0981px','12.549px -5.17541px'],
 sketch:[512,403,'25.6219px','-12.8109px 9.10156px']
};
function cardMarkup(review,layout){
 return review.evaluate((node,[width,height,step,offset])=>{
  const copy=node.cloneNode(true),paper=copy.querySelector('canvas.kc-ink-paper');
  if(!paper||Math.abs(paper.width-width)>15||Math.abs(paper.height-height)>15)
   throw Error('Review the empty scratchpad geometry before re-recording');
  paper.width=width;paper.height=height;
  paper.style.backgroundSize=step+' '+step;
  paper.style.backgroundPosition=offset;
  return copy.outerHTML;
 },grid[layout]);
}
async function reading(b){
 const {page:p,writes}=await isolated(b);
 await p.goto(host+'physics-10.html#'+topic,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(t=>document.getElementById(t)?.matches('.exp-reader-current'),topic);
 const first=p.locator('.note-filter summary').first();
 await first.click();
 await p.waitForFunction(()=>document.querySelector('.note-filter[open] .note-filter-popover[data-side="down"]')?.style.maxHeight);
 const snapshot=()=>p.evaluate(topic=>{
  const details=document.querySelector('.note-filter'),panel=details.cloneNode(true);
  panel.removeAttribute('style');
  panel.querySelectorAll('input').forEach((el,i)=>el.toggleAttribute('checked',details.querySelectorAll('input')[i].checked));
  const article=document.getElementById(topic);
  return{menu:panel.outerHTML,visible:[...article.querySelectorAll('[data-kc-id]')].filter(n=>n.getClientRects().length).map(n=>n.dataset.kcId)};
 },topic);
 const all=await snapshot();
 await p.locator('.note-filter-reset').click();
 await p.locator('.note-filter input[value="definition"]').check();
 const only=await snapshot();
 await p.locator('.note-filter-done').click();
 const saved=await snapshot();
 assert.equal(only.visible.length,4);assert.deepEqual(saved.visible,only.visible);
 assert(all.visible.length>only.visible.length);assert.deepEqual(writes,[]);
 console.log('Read',all.visible.length,'→',only.visible.length,only.visible.join(', '));
 await p.close();return{all,only,saved};
}
async function tables(b){
 const {page:p,writes}=await isolated(b,{width:548,height:541});
 await p.goto(host+'chemistry-10.html',{waitUntil:'domcontentloaded'});
 await p.locator('#knowledgeCheckBtn').waitFor({state:'attached'});await p.clock.setFixedTime(new Date(now));
 await p.locator('#knowledgeCheckBtn').evaluate(n=>n.click());
 await p.locator('#kcCustomOptions').waitFor();
 const rows=await p.evaluate(()=>window.__kcFSRS.extractCards([...document.querySelectorAll('article.topic')].map(t=>t.id),['table']).map(c=>c.id));
 assert.equal(new Set(rows).size,35);
 await p.locator('[data-section="tables"]').click();
 const all=await p.locator('#kcStartCount').textContent(),topics=await p.locator('#kcDeckList .kc-deck').count();
 await p.locator('#kcSelectAll').click();
 await p.locator('.kc-deck[data-topic="funktsionalnye-gruppy-i-klassy"]').click();
 const n=await p.locator('#kcStartCount').textContent();
 assert.deepEqual([all,topics,n],['35',5,'8']);
 const choice=await p.locator('#kcSelectOverlay').evaluate(outer);
 await p.locator('#kcStart').click();
 const button=p.locator('#kcFront'),review=p.locator('#kcReviewOverlay');
 await button.waitFor();
 const question=await cardMarkup(review,'tables');
 assert(await p.locator('#kcBack').isHidden());
 await button.click();await p.locator('#kcBack').waitFor();
 const name=await p.locator('#kcQuestionTitle').textContent(),fields=await p.locator('#kcBack .kc-table-field').count();
 const formulaCount=await p.locator('#kcBack .katex').count();
 assert.equal(fields,4);assert.equal(formulaCount,1);
 const back=await cardMarkup(review,'tables');
 await p.locator('#kcGoToSource').click();
 await p.waitForFunction(name=>[...document.querySelectorAll('article.exp-reader-current tr[data-kc-row-source]')].some(n=>n.textContent.includes(name)),name);
 assert.deepEqual(writes,[]);
 console.log('Rows',all,topics,n,name,fields,formulaCount);
 await p.close();return {all,topics,n,choice,question,back,name,fields};
}
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.jpeg':'image/jpeg','.webp':'image/webp','.woff':'font/woff','.jpg':'image/jpeg'};
async function ink(b){
 const {page:p,writes}=await isolated(b,{width:552,height:785});
 await p.goto(host+'physics-10.html#'+topic,{waitUntil:'domcontentloaded'});
 const learn=p.locator('#knowledgeCheckBtn');
 await learn.waitFor({state:'attached'});await learn.evaluate(n=>n.click());
 await p.locator('#kcSelectAll').waitFor();
 await p.clock.setFixedTime(new Date(now));
 const formulas=await p.evaluate(({topic,initial})=>{
  const c=__kcFSRS.extractCards([topic],['definition'])[0];
  __kcFSRS.persistState(c.id,initial);
  return __kcFSRS.extractCards([topic],['formula']).map(c=>({id:c.sourceId,answer:c.backHTML}));
 },{topic,initial});
 assert.equal(formulas.length,5);assert(formulas.at(-1).answer.includes('pV=\\frac{m}{\\mu}RT'));
 await p.locator('#kcSelectClose').evaluate(n=>n.click());await learn.evaluate(n=>n.click());
 await p.locator('#kcSelectAll').click();await p.locator('#kcTopicSearch').fill('1.6');
 await p.locator('.kc-deck[data-topic="'+topic+'"]').click();
 for(const kind of ['formula','derivation'])await p.locator('.kc-type-chip[data-kind="'+kind+'"]').click();
 assert.equal(await p.locator('#kcStartCount').textContent(),'4');
 await p.locator('#kcStart').click();
 const surface=p.locator('.kc-ink-paper'),review=p.locator('#kcReviewOverlay');
 await surface.waitFor();await p.locator('#kcFront').click();
 await p.locator('[data-g="3"]').click();await surface.waitFor();
 const name=(await p.locator('#kcQuestionTitle').textContent()).trim();
 assert.equal(name,'Постоянная Больцмана');
 const question=await cardMarkup(review,'sketch');
 const r=await surface.boundingBox();await p.mouse.move(r.x+50,r.y+50);await p.mouse.down();
 await p.mouse.move(r.x+140,r.y+130,{steps:10});await p.mouse.up();
 assert(await p.locator('[data-action="undo"]').isEnabled());
 await p.locator('#kcFront').click();await p.locator('#kcBack .katex-display').first().waitFor();
 await p.waitForFunction(()=>document.querySelector('#kcSketchBody').hidden);
 const back=await cardMarkup(review,'sketch');
 const answer=await p.locator('#kcBack .katex-display annotation').allTextContents();
 assert(answer.join('').includes('Delta'));assert(answer.join('').includes('10^{-23}'));
 await p.locator('.kc-sketch-toggle').click();await surface.waitFor();
 assert(await p.locator('[data-action="undo"]').isEnabled());
 await p.locator('[data-g="3"]').click();await surface.waitFor();
 assert(await p.locator('[data-action="undo"]').isDisabled());
 assert.deepEqual(writes,[]);
 console.log('Mobile sketch ·',name,answer.length,'display formulas · ephemeral ink verified');
 await p.close();return {question,back,name,answer,formulas};
}
async function offline(b){
 const server=http.createServer((req,res)=>{
  const route=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  const target=path.resolve(site,'.'+route+(route.endsWith('/')?'index.html':''));
  if(!['GET','HEAD'].includes(req.method)||!target.startsWith(site+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile()){
   res.writeHead(404);res.end();return;
  }
  res.setHeader('content-type',types[path.extname(target)]||'application/octet-stream');
  fs.createReadStream(target).pipe(res);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 const ctx=await b.newContext({viewport:{width:1080,height:863},locale:'ru-RU',reducedMotion:'reduce'});
 try{
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await ctx.newPage();p.setDefaultTimeout(16000);
  await p.goto(origin+'/physics-10.html',{waitUntil:'domcontentloaded'});
  await p.locator('#offlineLibraryButton').click();
  const panel=p.locator('dialog.offline-dialog');
  await p.locator('[data-offline-download="physics-10"]').waitFor();
  const before=await panel.evaluate(outer);
  await p.locator('[data-offline-download="physics-10"]').click();
  await p.locator('[data-offline-subject="physics-10"].is-ready').waitFor({timeout:74000}).catch(async e=>{throw Error((await p.locator('.offline-message').innerText())+' '+e.message.slice(0,125))});
  const ready=await panel.evaluate(outer);
  const {fileCount,bytes,title}=await p.evaluate(async()=>(await window.AlmanionOffline.installedPacks())['physics-10']);
  const pack=JSON.parse(fs.readFileSync(path.join(site,'offline-library.json'),'utf8')).subjects.find(s=>s.id==='physics-10');
  assert.equal(bytes,pack.bytes);assert.equal(fileCount,pack.files.length);
  await ctx.setOffline(true);
  await p.goto(origin+'/without-network/demo.html');
  await p.locator('#offlineSaved a[href="/physics-10.html"]').click();
  await p.waitForURL(/physics-10\.html/);
  await p.goto(origin+'/physics-10.html?offline-test=1#'+topic);
  await p.locator('#'+topic+' .katex-display').first().waitFor();
  await p.locator('#offlineLibraryButton').click();
  await p.locator('[data-offline-subject="physics-10"].is-ready').waitFor();
  const disconnected=await panel.evaluate(outer);assert(disconnected.includes('Нет сети'));
  console.log('Read cached physics and formula after disconnect',title,fileCount,bytes);
  return{before,ready,disconnected,title,fileCount,bytes};
 }finally{await ctx.close();server.closeAllConnections();server.close()}
}
(async()=>{
 const b=await chromium.launch({channel:'msedge'});
 try{
  const sketch=await ink(b),filters=await reading(b),chemistry=await tables(b),library=await offline(b);
  write('extras.json',{revision,filters,chemistry,library,sketch});
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
