const verify=require('./verify-route.cjs'),assert=require('node:assert/strict');
verify('account',[11,30,31,32,12],async(p,e,order)=>{
 assert.deepEqual(order.slice(12,17),[11,30,31,32,12]);
 assert(!e[11].account);
 assert.equal(e[30].heading,'Вход в аккаунт');assert.equal(e[31].heading,'Регистрация');
 assert(e[30].dialogControls.includes('accToggle'));assert(!e[30].dialogControls.includes('accApple'));
 assert.deepEqual(e[31].form,[['accEmail','email','student@example.com'],['accPass','password',10],['accPassConfirm','password',10]]);
 assert.equal(e[32].heading,'Аккаунт создан');
 assert.deepEqual(e[32].dialogControls,['registrationVerify','registrationLater']);
 for(const s of [32,12]){assert(e[s].account);assert.equal(e[s].avatar,'S')}
 assert(!e[12].modal);assert.equal(e[12].topic,require('./release.json').topic);
 for(const s of [30,31,32])assert(e[s].modal&&e[s].theme==='prism-dark');
}).catch(e=>{console.error(e);process.exit(1)});
