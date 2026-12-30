// Optional, for the author. All offline viewing works without Node or Edge automation.
const { chromium } = require('playwright');
const { pathToFileURL } = require('url');
const path = require('path'), fs = require('fs'), assert = require('assert/strict');
require('./notes.cjs');
const dir = path.resolve(__dirname,'../..');
const output = process.argv[2] ? path.resolve(process.argv[2]) : path.join(dir,'Заметки-выступающего.pdf');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try {
  const page=await browser.newPage();
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(path.join(dir,'Заметки-выступающего.html')).href);
  assert.equal(await page.locator('article').count(),44);
  assert.equal(await page.locator('aside').count(),8);
  await page.emulateMedia({media:'print'});
  await page.evaluate(()=>document.fonts.ready);
  fs.mkdirSync(path.dirname(output),{recursive:true});
  const buffer=await page.pdf({path:output,format:'A4',printBackground:true,preferCSSPageSize:true,tagged:true});
  const sheets=buffer.toString('latin1').match(/\/Type\s*\/Page\b/g);
  assert.equal(sheets?.length,6,'The last line of a page must not spill onto an extra sheet.');
  console.log('Printed 30 main cues, 14 extra cues and 8 questions.');
 } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exit(1)});
