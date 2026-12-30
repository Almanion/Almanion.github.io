const verify=require('./verify-route.cjs'),assert=require('node:assert/strict'),{note,topic}=require('./release.json');
verify('quick-access',[1,9,10,11,12,13,14,29],async(p,e,order)=>{
 assert.deepEqual(order.slice(10,19),[9,10,11,30,31,32,12,13,14]);
 assert.deepEqual(e[1].grid,['matcenter','chemistry-10','literature-10']);
 assert.deepEqual(e[10].grid,['physics-10','matcenter','chemistry-10']);
 assert.equal(e[10].firstLink,'physics-10.html');assert(e[10].recentTitle);assert(!e[10].account);
 assert.equal(e[11].topic,'metody-molekulyarnoy-fiziki');
 assert.deepEqual(e[29].grid,['physics-10','matcenter','duty-10-1']);
 for(const s of [12,13,14]){assert.equal(e[s].topic,topic);assert.equal(e[s].saved,s===14)}
 assert(!e[12].editor&&!e[14].editor);
 assert.deepEqual(e[14].savedList,['Термостат',note,'physics-10__b__thermostat-definition']);
 assert.deepEqual(e[13].editor,[note,note.length+' / 4000','Видно только вам']);
 assert(!(await p.evaluate(()=>LearningMotion.review.backHTML)).includes(note));
}).catch(e=>{console.error(e);process.exit(1)});
