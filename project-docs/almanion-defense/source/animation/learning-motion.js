/* Motions are functions of one local clock. The same draw functions also
   render the checkpoint on Back, Replay, reduced motion and outline jumps. */
const LearningMotion=(()=>{
 const chip='.kc-type-chip[data-kind="definition"]',good='.kc-grade[data-g="3"]',again='.kc-grade[data-g="1"]';
 const smooth=t=>Cosmos.volume.smooth(t);
 let cards,review,trace;
 function init(){
  const d=frames.physics.contentDocument,kc=window.__kcFSRS;
  // The pinned extractor looks up a topic in its own document. Supply the
  // offline note only while extracting. Never alter the original note.
  const source=document.importNode(d.getElementById(TOPIC),true);
  source.hidden=true;document.body.append(source);
  try{cards=kc.extractCards([TOPIC],['definition','statement','theorem'])}finally{source.remove()}
  review=cards.find(c=>c.sourceId==='thermostat-definition');
  if(review?.id!==SITE.physics.test.id||cards.length!==SITE.physics.test.cards.length)throw Error('Reader and extractor disagree');
  d.querySelector('#kcQuestionTitle').innerHTML=review.termHTML;
  d.getElementById('kcBack').innerHTML=review.backHTML;
  const n=cards.length;
  // Simulate each grade independently. Only the two confirmations descend
  // from the Again branch. These calls have no persistence side effects.
  const queue=[review,...cards.filter(c=>c!==review)].map(card=>({card,cardId:card.id,
   type:card===review?'review':'new',practiceOnly:false,availableAt:NOW}));
  const session={queue,states:{[review.id]:{...INITIAL}},cardStats:{},mastered:{},reviewed:0,planned:n,startedAt:NOW,updatedAt:NOW};
  const trial=g=>kc.sessionTransition(session,queue[0],g,NOW);
  const state0=trial(1),confirm=(prior,minutes)=>kc.sessionTransition(prior.session,prior.session.queue.find(e=>e.card.id===review.id),3,NOW+minutes*60000);
  const state1=confirm(state0,1),state2=confirm(state1,2);
  trace={retry:[state0,state1,state2],good:trial(3),hard:trial(2)};
 }
 function select(state){
  let entry=find('#kcSelectOverlay');
  if(entry.dataset.selection!==state){
   entry.outerHTML=SITE.physics.tools[state];entry=find('#kcSelectOverlay');entry.dataset.selection=state;
   find('#kcTopicSearch').value=['initial','clear'].includes(state)?'':'1.6';
  }
  hide('kcSelectOverlay',false);
 }
 // One local timeline for the five native choices. Each pointer target is
 // measured after the preceding DOM change, including the resized picker.
 function describeSelection(state){
  const block=$('scene-body').querySelector('.selection-explainer');
  if(!block)return;
  const topic=block.querySelector('[data-pick-topic]'),kind=block.querySelector('[data-pick-kind]');
  const total=block.querySelector('[data-pick-total]'),tip=block.querySelector('[data-pick-tip]');
  const n=Number(find('#kcStartCount').textContent);
  const values={
   initial:['Все темы по физике','Определения, формулы, выводы','Выберу одну тему.'],
   clear:['Темы не выбраны','Определения, формулы, выводы','Найду раздел по его номеру.'],
   empty:['1.6 · Температура и уравнение состояния','Определения, формулы, выводы','Отмечу найденную тему.'],
   allKinds:['1.6 · Температура и уравнение состояния','Определения, формулы, выводы','Оставлю только определения.'],
   noFormula:['1.6 · Температура и уравнение состояния','Определения, выводы','Осталось убрать выводы.'],
   picked:['1.6 · Температура и уравнение состояния','Определения','Три новые. «Термостат» пора повторить.']
  }[state];
  topic.textContent=values[0];kind.textContent=values[1];tip.textContent=values[2];
  total.textContent=n+' '+(n===4?'карточки':'карточек');
 }
 function landing(){
  select('initial');describeSelection('initial');
  const r=box('#kcSelectAll');
  return{x:r.x+r.w-13,y:r.y+r.h+18};
 }
 async function pick(){
  // No incidental waits between glides. The changes from the recorded
  // interface are exactly 348 → 0 → 11 → 6 → 4, not interpolated counts.
  const row='.kc-deck[data-topic="'+TOPIC+'"]';
  const actions=[
   ['#kcSelectAll','clear',145,175],
   ['#kcTopicSearch','empty',245,425],
   [row,'allKinds',255,197],
   ['.kc-type-chip[data-kind="formula"]','noFormula',295,175],
   ['.kc-type-chip[data-kind="derivation"]','picked',230,185],
   [null,null,360,0]
  ];
  let duration=0;
  for(const a of actions){a.push(duration);duration+=a[2]+a[3]}
  let segment=-1,from,to,clicked,applied,delta,previous;
  function paint(i,t){
   const [key,state,approach,,start]=actions[i],elapsed=t-start,age=elapsed-approach;
   if(i!==segment){
    segment=i;from={...cursor};to=key?OpeningGuidance.hit(key):pointer(16);
    clicked=applied=false;delta=0;previous=null;
   }
   const progress=Math.min(1,Math.max(0,elapsed/approach));
   Object.assign(cursor,OpeningGuidance.path(from,to,progress,i%2?17:-20));paintCursor();
   if(!key)return;
   if(progress>.69&&!applied){
    focus(key);$('focus').style.opacity=String(smooth((progress-.69)/.26));
   }
   if(!clicked&&age>=0){
    clicked=true;
    actionLog.push({selector:key,point:{...cursor},rect:box(key),pose:{...pose}});
    Cosmos.press(cursor.x,cursor.y,reduced);
   }
   if(key==='#kcTopicSearch'&&age>65&&!applied){
    find('#kcTopicSearch').value='1.6'.slice(0,Math.min(3,Math.floor((age-65)/70)+1));
   }
   const swap=key==='#kcTopicSearch'?263:67;
   if(!applied&&age>=swap){
    const pre=find('#kcSelectModal').getBoundingClientRect();
    applied=true;$('focus').style.opacity=0;
    select(state);describeSelection(state);
    previous=find('#kcSelectModal');
    delta=pre.top-previous.getBoundingClientRect().top;
   }
   if(applied){
    const q=smooth((age-swap)/91);
    if(delta)previous.style.translate=q>=1?'':'0 '+(delta*(1-q))+'px';
    const value=$('scene-body').querySelector('[data-pick-total]');
    value.style.translate=q>=1?'':'0 '+(6*(1-q))+'px';
    value.style.opacity=q>=1?'':String(.62+q*.38);
   }
  }
  await tween(duration,p=>{
   const t=p*duration;
   for(let i=Math.max(0,segment);i<actions.length&&t>=actions[i][4];i++)paint(i,t);
  },true);
  $('focus').style.opacity=0;
 }
 function overviewPoint(){
  const b=box(LEARN_CONTROL);return{x:b.x+b.w-9,y:b.y+b.h-5};
 }
 function pointer(s){
  // These are whitespace positions adjacent to the next control. No cursor
  // crosses a heading, code fragment, grade label or plotted percentage.
  if(s===16){const b=box('#kcStart');return{x:b.x+b.w*.89,y:b.y+b.h*.80}}
  if(s===17||s===35){const b=box('#kcFront');return{x:b.x+b.w*.85,y:b.y+b.h*.73}}
  if(s===18){const g=box('#kcGrades');return{x:g.x+g.w-15,y:g.y-28}}
  if([37,24,38,39,25,26].includes(s)){const b=box(good);return{x:b.x+b.w-2,y:b.y-24}}
  if([42,27].includes(s)){const b=box(again);return{x:b.x+11,y:b.y-24}}
  return{x:714,y:678};
 }
 function mark(s){
  if(s===15||s===NEBULA_RETURN){
   const b=box(LEARN_CONTROL),rule=box('#'+TOPIC+' h3');
   const a=$('formula').getBoundingClientRect(),r=$('stage').getBoundingClientRect();
   const x0=b.x+b.w+5,y0=b.y+b.h*.5,edge=(rule.y+rule.h+box('[data-kc-id="thermostat-definition"]').y)/2;
   const x1=(a.x-r.x)/scale-15,y1=(a.y+a.height*.5-r.y)/scale;
   const kink=pose.x+pose.w+23;
   $('connector').innerHTML='<path class="overview-join" pathLength="1" d="M'+x0+' '+y0+'q12 0 12 13 V'+(edge-11)+'q0 11 12 11 H'+(kink-12)+' C'+(kink+28)+' '+edge+' '+(x1-41)+' '+y1+' '+x1+' '+y1+'"/><circle cx="'+x1+'" cy="'+y1+'" r="4" fill="#bddfff"/>';
   return;
  }
  if(![17,24,38,39,25,26,42,27].includes(s))return;
  const selected=[42,27].includes(s)?again:good;
  if(s===17){
   const b=box('#kcQuestion'),dest=$('scene-body').querySelector('.extraction b');
   const r=dest.getBoundingClientRect(),stage=$('stage').getBoundingClientRect();
   const x=b.x+b.w+3,y=b.y+b.h/2,tx=(r.left-stage.left)/scale-15,ty=(r.top+r.height/2-stage.top)/scale;
   $('connector').innerHTML=`<path d="M${tx} ${ty}C${tx-85} ${ty},${x+85} ${y},${x} ${y}" stroke="#97c8fb" stroke-width="2.5" fill="none" pathLength="1"/><circle cx="${tx}" cy="${ty}" r="4" fill="#b9dcff"/><circle cx="${x}" cy="${y}" r="5" fill="#b9dcff"/>`;
  }else focus(selected);
 }
 // Both grades refer to the SAME review on 12 October. Rewind the
 // explanation, not the scheduler. No previous outcome feeds the fork.
 async function revisitReview(from,target){
  const ring=$('focus'),label=$('panel').querySelector('.eyebrow');
  const leaving=layers(from,target),initialR=R((NOW-INITIAL.last)/86400000,INITIAL.stability);
  await tween(195,p=>{
   const t=1-smooth(p);
   fade(leaving,t,-12);ring.style.opacity=t;label.style.opacity=t;
  },true);
  fade(leaving,1);
  mathState(19);
  $('code').style.display='none';
  label.textContent='ДРУГОЙ ИСХОД · ТА ЖЕ КАРТОЧКА';
  $('panel-title').textContent='Если бы я не вспомнил?';
  $('context').textContent='Снова 12 октября. Вернёмся к моменту до оценки.';
  $('insight').textContent='На момент ответа R = '+fmt(100*initialR,0)+'%.';
  $('insight').style.display='block';
  const reset=layers(from,target),source={...cursor},b=box(again);
  const approach={x:b.x+.79*b.w,y:b.y-52};
  // Initialise hidden rows in this task, before the next browser paint.
  fade(reset,0,12);
  await tween(665,p=>{
   const t=smooth(p/.49);
   fade(reset,t,12);label.style.opacity=t;
   Object.assign(cursor,OpeningGuidance.path(source,approach,p,33));paintCursor();
  },true);
  label.style.opacity='';
  await OpeningGuidance.press(again,OpeningGuidance.hit(again),null,265);
 }
 async function act(from,target){
  if(from===16&&target===17)await OpeningGuidance.press('#kcStart',OpeningGuidance.hit('#kcStart'),null,310);
  if(from===35&&target===18)await OpeningGuidance.press('#kcFront',OpeningGuidance.hit('#kcFront'),null,300);
  if((from===37||from===23)&&target===24)await OpeningGuidance.press(good,OpeningGuidance.hit(good),null,250);
  if((from===40&&target===42)||(from===26&&target===27))await revisitReview(from,target);
  if(from===27&&target===41){
   // Resume the successful result without registering a second grade.
   const source={...cursor},end=pointer(25),ring=$('focus');
   const label=$('panel').querySelector('.eyebrow');
   await tween(510,p=>{
    if(p>=.42)label.textContent='ВОЗВРАТ К ОТВЕТУ «ХОРОШО»';
    label.style.opacity=p<.42?1-smooth(p/.28):smooth((p-.42)/.45);
    if(p>=.42)focus(good);
    ring.style.opacity=p<.42?1-smooth(p/.28):smooth((p-.61)/.36);
    Object.assign(cursor,OpeningGuidance.path(source,end,p,-38));paintCursor();
   },true);
   label.style.opacity='';
  }
 }
 // Bound maps a local frame to [0,1] and guarantees exact first/last pixels.
 const bound=(p,start,span)=>smooth((p-start)/span);
 function fade(nodes,t,dy=12){
  for(const node of nodes)if(node){
   node.style.opacity=t>=1?'':String(t);
   node.style.translate=t>=1?'':'0 '+(dy*(1-t)).toFixed(2)+'px';
  }
 }
 function layers(from,to){
  const keep=[21,22].includes(from)&&[21,22].includes(to)?['formula','curve-clock','graph']:[];
  if(from===20&&to===21)keep.push('formula');
  if(DefenseRoute.answerPass&&[from,to].includes(18)&&[from,to].includes(35))keep.push('panel-title','context');
  return ['panel-title','context','source-block','formula','legend','coeff','params','curve-key','curve-clock','graph','interval','scene-body','code','alternative','insight']
   .filter(id=>!keep.includes(id)).map($).filter(n=>n.style.display!=='none');
 }
 // Use the actual modal in both poses. The heading and frame move together.
 // The source link holds its position while space opens above and below it.
 function revealMotion(){
  const modal=find('#kcReviewModal'),back=find('#kcBack'),question=find('#kcQuestion'),grades=find('#kcGrades');
  const tools=find('.kc-card-context'),content=find('#kcContent'),front=find('#kcFront');
  const change=[modal,tools,content,back,grades],styles=change.map(n=>n.getAttribute('style'));
  const boxOf=n=>n.getBoundingClientRect();
  const measure=()=>({outer:boxOf(modal),question:boxOf(question),button:boxOf(front),answer:boxOf(back),link:boxOf(tools),ratings:boxOf(grades),text:boxOf(content)});
  reveal(false);const shut=measure();
  const overlay=(node,r)=>{
   const copy=node.cloneNode(true);
   copy.removeAttribute('id');copy.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
   Object.assign(copy.style,{position:'absolute',top:r.y-shut.outer.y-modal.clientTop+'px',left:r.x-shut.outer.x-modal.clientLeft+'px',
    margin:'0',width:r.width+'px',height:r.height+'px',zIndex:'5',pointerEvents:'none',transformOrigin:'left center'});
   copy.setAttribute('aria-hidden','true');modal.append(copy);return copy;
  };
  const button=overlay(front,shut.button),title=overlay(question,shut.question);
  reveal(true);const open=measure();
  const height=open.outer.height-shut.outer.height,delta=open.outer.y-shut.outer.y;
  const answerMove=shut.question.y-open.answer.y;
  const actionMove=shut.button.y-open.ratings.y;
  const linkMove=open.link.y-shut.link.y;
  Object.assign(content.style,{flex:'none',height:open.text.height+'px',overflow:'hidden'});
  function paint(p){
   const q=bound(p,.04,.68),u=1-q;
   modal.style.height=(open.outer.height-height*u)+'px';
   tools.style.translate='0 '+(-u*(linkMove-delta))+'px';
   title.style.opacity=String(1-bound(p,.115,.31));
   title.style.translate='0 '+(-q*(answerMove+delta))+'px';
   title.style.scale=String(1-.06*q);
   const answer=bound(p,.14,.53);
   back.style.opacity=String(answer);
   back.style.clipPath='inset(0 0 '+(100*(1-answer))+'% 0 round 12px)';
   button.style.opacity=String(1-bound(p,.025,.31));
   button.style.translate='0 '+(-q*(actionMove+delta))+'px';
   button.style.scale=String(1-.06*q);
   [...grades.children].forEach((el,i)=>{
    const t=bound(p,.365+.068*i,.42);
    el.style.opacity=String(t);el.style.translate='0 '+(13*(1-t))+'px';
   });
  }
  function release(opened){
   title.remove();button.remove();
   change.forEach((n,i)=>styles[i]===null?n.removeAttribute('style'):n.setAttribute('style',styles[i]));
   for(const el of grades.children){el.style.opacity='';el.style.translate=''}
   reveal(opened);
  }
  return{paint,release};
 }
 // Only swap the paper inside the reader. Both panes keep their own native
 // CSS viewport throughout. The bezel, URL, cursor and sky stay in one frame.
 async function prepareWindow(from,to){
  const first=(from===16&&to===17)||(from===17&&to===16);
  const next=from===41||to===41;
  if(!first&&!next)return null;
  const forward=from===16||to===41;
  const old=await navigationSurface(),root=old.root;
  const cover=old.content.querySelector('.navigation-viewport');
  root.setAttribute('aria-hidden','true');root.classList.add('reader-sheet');
  root.style.visibility='hidden';
  let inPane=null;
  function paint(raw){
   const q=smooth(raw/.74),sign=forward?1:-1;
   if(!inPane){
    inPane=find(to===16?'#kcSelectModal':'#kcReviewModal');
    inPane.style.willChange='translate,opacity';
    cover.style.willChange='transform,opacity';
    root.style.visibility='visible';
   }
   if(first){
    // Expanding the selection brings forward a card in the same footprint.
    cover.style.transform='translate3d(0,'+(-sign*28*q)+'px,0) scale('+(1-.05*q)+')';
    cover.style.opacity=String(1-smooth(q/.81));
    inPane.style.translate='0 '+(sign*39*(1-q))+'px';
    inPane.style.opacity=String(smooth((q-.11)/.79));
   }else{
    // At the next question the counter advances in place. The body of
    // the previous card exits across a moving edge, just like a paper tab.
    const delta=sign*450*q;
    const outgoing=old.copy.contentDocument.getElementById('kcReviewModal');
    outgoing.style.translate=(-delta)+'px 0';
    root.style.clipPath='inset(42px '+(forward?q*100:0)+'% 0 '+(forward?0:q*100)+'%)';
    inPane.style.translate=(sign*450*(1-q))+'px 0';
   }
   if(q===1)root.style.visibility='hidden';
  }
  function release(){
   if(inPane)for(const property of ['opacity','translate','will-change'])inPane.style[property==='will-change'?'willChange':property]='';
   cover.style.cssText='';root.removeAttribute('aria-hidden');old.release();
  }
  return{paint,release};
 }
 // A visible dot leaves the zero-day example and becomes the first sample.
 // Read both poses at the boundaries. The curve itself always uses model data.
 function startPlot(from,to){
  if(from!==20||to!==21)return null;
  const stage=$('stage'),r=stage.getBoundingClientRect(),example=$('legend').querySelector('.initial-sample');
  const center=n=>{const b=n.getBoundingClientRect();return{x:(b.x+b.width/2-r.x)/scale,y:(b.y+b.height/2-r.y)/scale}};
  const origin=center(example),first=$('formula').querySelector('math').getBoundingClientRect();
  const dot=document.createElement('i');dot.className='travelling-sample';dot.setAttribute('aria-hidden','true');
  stage.appendChild(dot);example.style.visibility='hidden';
  const position=(x,y,k=1)=>dot.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+k+')';
  position(origin.x,origin.y);
  let sample,formula;
  return{
   connect(){
    graph(0);sample=$('graph')._parts;const end=center(sample.point);
    formula=$('formula').querySelector('math');const small=formula.getBoundingClientRect();
    const pivot={x:small.x,y:small.y},k=first.width/small.width;
    const dx=(first.x-pivot.x)/scale,dy=(first.y-pivot.y)/scale;
    // The centred glyph continues to use the math font and proportions.
    const host=$('formula'),bounds=host.getBoundingClientRect();
    host.style.transformOrigin=((pivot.x-bounds.x)/scale)+'px '+((pivot.y-bounds.y)/scale)+'px';
    return p=>{
     const q=smooth(p/.31),u=1-q;
     host.style.transform='translate3d('+dx*u+'px,'+dy*u+'px,0) scale('+(1+(k-1)*u)+')';
     position(origin.x*u+end.x*q,origin.y*u+end.y*q-40*4*q*u,1+.12*Math.sin(Math.PI*q));
     const handoff=smooth((p-.25)/.055);
     dot.style.opacity=String(1-handoff);
     for(const n of [sample.point,sample.halo,sample.label])n.style.visibility=handoff>.45?'':'hidden';
    };
   },
   release(){
    example.style.visibility='';dot.remove();
    $('formula').style.transform='';$('formula').style.transformOrigin='';
    if(sample)for(const n of [sample.point,sample.halo,sample.label])n.style.visibility='';
   }
  };
 }
 function sequenceFor(from,to){
  const forward=LEARNING_ORDER.indexOf(to)>LEARNING_ORDER.indexOf(from);
  const samePlot=from===21&&to===22||from===22&&to===21;
  const plot=samePlot||forward&&(to===21||to===26);
  const flip=from===35&&to===18||from===18&&to===35;
  const timing=flip?(forward?825:670):plot?(to===26?1610:from===20?1890:1400):!forward?465:({17:820,18:750,20:1640,23:1010,25:1170,27:1130,36:970,41:890})[to]||685;
  const all=layers(from,to),direction=forward?1:-1;
  const sequence={17:'.extraction>div',18:'.rating-guide>div',20:'#legend span',23:'#interval>div,#interval small',
   24:'.input-row>span,.handoff',27:'.confirmation-path>div>*',36:'.calculation-steps>div',37:'.retention-comparison>div',
   38:'.learning-equation,.numeric-result',39:'.learning-equation,.numeric-result',40:'.outcome-table tbody tr',
   41:'.queue-story>div',42:'.learning-equation,.failure-result'};
  const rows=forward&&sequence[to]?[...$('panel').querySelectorAll(sequence[to])]:[];
  const writes=to===25&&forward?[...$('code').children]:[];
  const labels=to===20?[...$('formula').querySelectorAll('mi')]:[];
  const terms=to===20?[...$('legend').children]:[];
  const line=to===17?$('connector').querySelector('path'):null;
  const answer=flip?revealMotion():null;
  const origin={...cursor},finish=pointer(to);
  function frame(p){
   const ms=timing*p;
   for(const node of all){
    let delay=['panel-title','context'].includes(node.id)?0:65;
    if(plot&&['insight','scene-body'].includes(node.id))delay=timing-335;
    if(forward&&to===25&&['insight','code','scene-body'].includes(node.id))delay=timing-505;
    if(node.id==='code'&&forward&&to===24)delay=285;
    if(node.id==='insight'&&forward&&to===20)delay=timing-355;
    fade([node],bound(ms,delay,Math.min(335,timing-delay)),14*direction);
   }
   for(let i=0;i<rows.length;i++){
    const at=to===20?258+i*349:92+i*(timing-410)/Math.max(1,rows.length-1);
    fade([rows[i]],bound(ms,at,300),10);
   }
   for(let i=0;i<writes.length;i++)fade([writes[i]],bound(ms,timing-(i<2?460:295),275),8);
   if(labels.length){
    const symbol=['t','S','R'][Math.floor((ms-254)/349)];
    terms.forEach((n,i)=>{
     n.classList.toggle('is-reading',n.dataset.quantity===symbol&&p<1);
     if(forward)fade([n.lastElementChild],bound(ms,408+i*349,274),7);
    });
    for(const n of labels)n.classList.toggle('math-emphasis',n.textContent===symbol&&p<1);
   }
   if(answer)answer.paint(forward?p:1-p);
   if(line){
    line.style.strokeDasharray='1';line.style.strokeDashoffset=String(1-bound(p,.23,.55));
    $('connector').style.opacity=String(bound(p,.19,.28));
   }
   if(to===24||to===42)$('focus').style.opacity=String(bound(ms,0,195));
   if(plot){
    const q=samePlot?bound(p,0,.88):from===20?bound(p,.403,.47):bound(p,.275,.605);
    const day=samePlot?(forward?5+5*q:10-5*q):(to===26?GOOD.stability:5)*q;
    graph(day,to===26);
   }else if(to===25&&forward){
    const q=bound(p,.115,.70);
    $('sv').textContent=fmt(INITIAL.stability+(GOOD.stability-INITIAL.stability)*q);
    $('dv').textContent=fmt(INITIAL.difficulty+(GOOD.difficulty-INITIAL.difficulty)*q);
    $('tv').textContent='0';
   }
   Object.assign(cursor,OpeningGuidance.path(origin,finish,Math.min(1,ms/Math.min(500,timing)),forward?33:-33));paintCursor();
  }
  return{frame,timing,release:()=>answer?.release(to===18)};
 }
 return {init,select,prepareWindow,startPlot,landing,pick,pointer,overviewPoint,mark,act,frames:sequenceFor,layers,fade,get trace(){return trace},get review(){return review}};
})();
