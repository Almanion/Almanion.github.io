/* Recompute the fixed example using the same two unmodified JS files as
   Almanion.html. The four choices branch before the grade. No browser,
   network, account, persistent store or system date is needed. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const read=file=>fs.readFileSync(path.resolve(__dirname,file),'utf8').replace(/\r\n/g,'\n');
const json=name=>JSON.parse(read(name+'.json'));
const {initial,revision,now,topic,hashes}=json('release'),p=json('physics'),extras=json('extras');
const day=86400000,iso=stamp=>new Date(stamp).toISOString();
assert.equal(revision,p.revision);assert.equal(revision,extras.revision);
class FrozenDate extends Date {
 constructor(...args){ super(...(args.length?args:[now])); }
 static now(){return now;}
}
const env={document:{readyState:'loading',addEventListener(){},getElementById:()=>null},addEventListener(){},
 location:{pathname:'/physics-10.html'},console:{warn(...m){throw Error(m.join(' '))}},Date:FrozenDate};
env.window=env;vm.createContext(env);
for(const file of ['vendor/ts-fsrs.umd.js','knowledge-check.js']){
 const code=read('../reference/'+path.basename(file));
 assert.equal(crypto.createHash('sha256').update(code).digest('hex'),hashes[file],file);
 vm.runInContext(code,env,{filename:file});
}
const kc=env.__kcFSRS,lib=env.FSRS,st=kc.normalizeState(initial);
const before=JSON.stringify(initial),R=kc.retrievability(initial,now);
const input={state:st.fsrsState,due:iso(st.due),stability:st.stability,difficulty:st.difficulty,
 elapsed_days:st.elapsedDays,scheduled_days:st.scheduledDays,reps:st.reps,lapses:st.lapses,
 learning_steps:st.learningSteps,last_review:iso(st.lastReview)};
const opts={request_retention:kc.TARGET_RETENTION,maximum_interval:36500,enable_fuzz:true,enable_short_term:true,
 learning_steps:['1m','5m'],relearning_steps:['1m','5m']};
const {decay,factor}=lib.computeDecayFactor(lib.default_w),a=-decay;
assert.equal(a,.1542);assert.equal(factor,.98034649);assert.equal(R,.9);
const points=[0,5,10,20,30].map((t,i)=>{
 const r=lib.forgetting_curve(lib.default_w,t,st.stability);
 assert.equal(r,kc.retrievability(initial,st.lastReview+t*day));
 assert.equal(r,[1,.94034429,.9,.84588465,.8093881][i]);
 return {t,R:r,percent:+(r*100).toFixed(6)};
});
const direct=(G)=>lib.fsrs(opts).next({...input,due:new FrozenDate(input.due),last_review:new FrozenDate(input.last_review)},new FrozenDate(now),G).card;
const cards=p.test.cards.map(([sourceId,term],i)=>({sourceId,term,id:i?sourceId:p.test.id,kind:'definition',topicId:topic}));
const queue=cards.map((card,i)=>({card,cardId:card.id,type:p.test.queue[i],practiceOnly:false,availableAt:now}));
const session={queue,states:{[p.test.id]:{...initial}},cardStats:{},mastered:{},reviewed:0,planned:cards.length,startedAt:now,updatedAt:now};
const fresh=JSON.stringify(session);
const trial=(grade,copy=session,at=now)=>kc.sessionTransition(copy,copy.queue.find(x=>x.card.id===p.test.id),grade,at);
const summary=t=>({
 mode:t.event.mode,grade:t.event.grade,at:iso(t.event.at),phase:t.state.phase,
 stability:t.state.stability,difficulty:t.state.difficulty,reps:t.state.reps,lapses:t.state.lapses,
 pending:t.state.pendingConfirmations,ready:t.state.confirmationDue?iso(t.state.confirmationDue):null,
 due:iso(t.state.due),remaining:t.session.queue.map(x=>x.card.term)
});
const grades=p.grades.map(([name,label],i)=>{
 const grade=i+1,record=p.test.responses[i],simulation=kc.project(initial,grade,now),raw=direct(grade),t=trial(grade);
 for(const key of ['stability','difficulty','reps','lapses','phase','intervalDays','due','scheduledDays','fsrsState']){
  assert.equal(simulation[key],record[key],key+' / '+name);
  assert.equal(t.state[key],record[key],key+' / '+name);
 }
 assert.equal(+raw.due,record.due);assert.equal(raw.stability,record.stability);assert.equal(raw.difficulty,record.difficulty);
 assert.equal(kc.fmtInterval(simulation.intervalDays),label);
 assert.equal(JSON.stringify(initial),before);assert.equal(JSON.stringify(session),fresh);
 const {reviewEvents,...state}=simulation;
 return {grade,name,label,dueISO:iso(state.due),state,session:summary(t)};
});
const good=grades[2],again=trial(1),confirm1=trial(3,again.session,now+60000),confirm2=trial(3,confirm1.session,now+120000);
assert.equal(good.state.stability,32.02672948);assert.equal(good.state.difficulty,4.99022837);
assert.equal(good.state.intervalDays,32);assert.equal(good.label,'1 мес');
assert.equal(good.session.remaining[0],p.test.nextCard);assert.equal(good.session.remaining.length,3);
const confirmations=[again,confirm1,confirm2].map(summary);
assert.deepEqual(confirmations.map(t=>t.pending),[2,1,0]);
assert.deepEqual(confirmations.map(t=>t.mode),['schedule','confirmation','confirmation']);
assert(confirmations.every(t=>t.stability===again.state.stability&&t.reps===6));
assert.equal(grades[1].session.pending,1);assert.equal(grades[3].session.pending,0);
const {stability:S}=good.state;
const nextR=lib.forgetting_curve(lib.default_w,S,S);
assert.equal(nextR,.9);assert.equal(kc.retrievability(good.state,good.state.due),lib.forgetting_curve(lib.default_w,32,S));
const illustration=[.95,.90,.80].map(target=>({target,idealDays:+(st.stability/factor*(Math.pow(target,-1/a)-1)).toFixed(8)}));
const newCard=grades.map(({grade,name})=>{
 const t=kc.project(null,grade,now);
 return {grade,name,label:kc.fmtInterval(t.intervalDays),intervalDays:t.intervalDays,dueISO:iso(t.due)};
});
assert.deepEqual(newCard.map(e=>e.label),['1 мин','3 мин','5 мин','8 дн']);
const count=key=>Number(p.tools[key].match(/id="kcStartCount"[^>]*>([^<]+)/)[1]);
assert.deepEqual(['initial','clear','allKinds','noFormula','picked'].map(count),[348,0,11,6,4]);
assert.equal(extras.sketch.formulas.length,5);assert(extras.sketch.formulas.at(-1).answer.includes('pV=\\frac{m}{\\mu}RT'));
const result={description:'Учебный пример. История карточки синтетическая. Четыре оценки даны независимо из одной точки Review. Поле state после выбора описывает результат project(). Поле session дополнительно учитывает правила Almanion.',
 revision,card:{subject:'Физика · 10 класс',topic,term:p.test.term,answer:p.test.answer.replace(/<[^>]+>/g,''),id:p.test.id,sourceId:cards[0].sourceId},
 now,fixedTime:iso(now),state:initial,fsrsInput:input,
 elapsedDays:(now-st.lastReview)/day,
 elapsedNote:'Входное elapsed_days описывает прошлое состояние. Десять полных дней до ответа получаются из last_review и now.',
 model:{library:good.state.schedulerVersion,options:opts,a,b:factor,forgetting:'R(t,S) = (1 + b · t/S)^(−a)',interval:'I(r,S) = S/b · (r^(−1/a) − 1)',
 precision:'Фактор и результат в ts-fsrs округляются до 8 знаков. Гладкая линия иллюстрирует модель. Для Review берутся полные дни.',
 controls:illustration},R,points,grades,afterGood:{t0:iso(now),stability:S,difficulty:good.state.difficulty,idealDays:S,modelAtStability:nextR,assignedDays:good.state.intervalDays,display:good.label,assignedDate:good.dueISO,RatAssignedDate:kc.retrievability(good.state,good.state.due)},
 session:{priority:+kc.recommendationScore(initial,now).toFixed(8),queue:queue.map(e=>({term:e.card.term,type:e.type})),next:p.test.nextCard,
 branch:'Отдельная ветка «Снова». Две короткие проверки показаны в момент доступности карточки. Другие вопросы очереди между ними опущены.',confirmations},
 newQuestion:{name:extras.sketch.name,grades:newCard,description:'Отдельный пример новой карточки с рукописным черновиком. Вопрос ещё не повторялся.'}};
const out=path.resolve(__dirname,'../../Числовой-пример.json'),serialized=JSON.stringify(result,null,2)+'\n';
if(process.argv.includes('--check'))assert.equal(read(out),serialized,'Rebuild the numerical example');
else fs.writeFileSync(out,serialized);
console.log('PASS',revision.slice(0,7),R,S,good.state.difficulty,good.label,good.dueISO,'2 → 1 → 0',p.test.nextCard);
