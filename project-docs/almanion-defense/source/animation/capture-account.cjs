/* Record the actual registration UI in an isolated browser. No SDK, real UID
   or authentication request is ever included in the exported presentation. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {isolated,account,host,revision,sources,write}=require('./release.cjs');
async function record(page){
 await account(page);
 const guest=await page.locator('#accountBtn').evaluate(n=>n.outerHTML);
 await page.evaluate(()=>AlmanionAccount.openLogin());
 await page.locator('#accToggle').waitFor();
 const markup=()=>page.locator('#accountOverlay').evaluate(n=>n.innerHTML);
 const login=await markup();
 await page.locator('#accToggle').click();
 await page.locator('#accPassConfirm').waitFor();
 const register=await markup(), email='student@example.com';
 await page.locator('#accEmail').fill(email);
 await page.locator('#accPass').fill('DemoOnly42');
 await page.locator('#accPassConfirm').fill('NotSame42');
 await page.locator('#accSubmit').click();
 assert.equal(await page.locator('#accError').textContent(),'Пароли не совпадают. Проверьте оба поля.');
 assert.equal(await page.evaluate(()=>demoAuthCalls.length),0);
 await page.locator('#accPassConfirm').fill('DemoOnly42');
 await page.locator('#accSubmit').click();await page.locator('#registrationComplete').waitFor();
 assert.equal(await page.evaluate(()=>demoAuthCalls.length),1);
 const success=await markup();
 assert.equal(await page.locator('#registrationComplete').textContent(),'Аккаунт создан');
 await page.locator('#registrationLater').click();
 await page.locator('#accountOverlay').waitFor({state:'hidden'});
 const avatar=await page.locator('#accountBtn').evaluate(n=>n.outerHTML);
 const result={revision,sourceSha256:sources()['account.js'],login,register,success,guest,avatar,email,
  verified:{realRenderer:true,passwordConfirmation:true,showsEmailConfirmationChoice:true,laterClosesForm:true,noServerWrites:true}};
 write('account-example.json',JSON.stringify(result,null,2)+'\n');
 console.log('Registration with local double',email,'→ Аккаунт создан → Позже');
 return result;
}
module.exports={record};
if(require.main===module)(async()=>{const b=await chromium.launch({channel:'msedge'});try{
 const {page,writes}=await isolated(b);await page.goto(host+'physics-10.html',{waitUntil:'domcontentloaded'});
 await page.waitForSelector('#runtimeAccountButton');await record(page);assert.deepEqual(writes,[]);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
