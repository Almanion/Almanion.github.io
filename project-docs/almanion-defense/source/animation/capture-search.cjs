/* Search is scoped to the current section on this release. Record both
   scopes and follow the first result so a future change fails the capture. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {isolated,host,topic,write,revision}=require('./release.cjs');
async function record(page){
 const query='погрешности';
 const area=page.locator('#searchResultsPanel'),box=page.locator('#searchInput');
 await box.fill(query);
 await page.waitForFunction(()=>document.querySelector('.site-search-count')?.textContent.includes('не найдено'));
 const local=await area.evaluate(n=>n.outerHTML);
 assert.equal(await area.locator('.search-result-item').count(),0);
 await area.locator('[data-search-scope="page"]').click();
 await area.locator('.search-result-item').first().waitFor();
 const search=await area.evaluate(n=>n.outerHTML);
 const results=await area.locator('.search-result-item').evaluateAll(nodes=>nodes.map(n=>n.textContent.trim().replace(/\s+/g,' ')));
 await area.locator('.search-result-item').first().click();
 await page.waitForFunction(()=>location.hash==='#pogreshnosti-izmereniy'&&document.querySelector('#pogreshnosti-izmereniy.exp-reader-current'));
 // Check the browser's real matched word and the offset left by landOn().
 await page.waitForFunction(()=>{
  const hit=[...(CSS.highlights?.get('note-search-match')||[])][0];
  const toolbar=document.querySelector('.note-reader-controls');
  return hit&&toolbar&&Math.abs(hit.getBoundingClientRect().top-toolbar.offsetHeight-20)<2;
 });
 const destination=await page.evaluate(()=>{
  const range=[...CSS.highlights.get('note-search-match')][0];
  const block=range.startContainer.parentElement.closest('[data-kc-id]');
  return {url:location.href,title:document.querySelector('#pogreshnosti-izmereniy h3').textContent.trim(),
   match:{block:block.dataset.kcId,word:range.toString(),gap:Math.round(range.getBoundingClientRect().top-document.querySelector('.note-reader-controls').offsetHeight)}};
 });
 assert.deepEqual(destination.match,{block:'absolyutnaya-pogreshnost-definition',word:'погрешность',gap:20});
 assert.equal(await box.inputValue(),query);
 assert.match(destination.title,/2.2.+Погрешности/);
 const data={revision,query,topic:'pogreshnosti-izmereniy',local,search,results,destination};
 write('search-example.json',JSON.stringify(data,null,2)+'\n');
 console.log('Search:',results.length,destination.title);
 return data;
}
module.exports={record};
if(require.main===module)(async()=>{const b=await chromium.launch({channel:'msedge'});try{
 const {page}=await isolated(b);await page.goto(host+'physics-10.html#'+topic,{waitUntil:'domcontentloaded'});
 await page.waitForSelector('#'+topic+'.exp-reader-current');await page.waitForTimeout(600);await record(page);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
