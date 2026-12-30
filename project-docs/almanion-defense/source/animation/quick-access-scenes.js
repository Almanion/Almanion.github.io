/* A visit replaces one of three shortcuts in the guest scope. The filmed
   route then uses a new account. Its recent pages start separately. */
const QuickAccess=(()=>{
 const owns=s=>s>=10&&s<=14;
 const result={x:76,y:190,w:1170,h:700,z:1170/1440,tx:0,ty:0,panel:0};
 const physics='#homeQuickGrid [data-quick-id="physics-10"]',pencil=ReaderStates.saved;
 const full={x:168,y:57,w:1584,h:932,z:1.1,tx:0,ty:0,panel:0};
 const recent={x:168,y:154,w:1584,h:851,z:1.1,tx:0,ty:0,panel:0};
 const draft=()=>find('#demo-note .personal-notes-dialog');
 function init(){
  const d=frames.home.contentDocument;
  SITE.home.original=d.getElementById('homeQuickGrid').innerHTML;
  const ribbon=document.createElement('header');ribbon.id='recent-visit';
  ribbon.innerHTML='<h2>Недавние страницы</h2><p>Быстрый доступ запоминает три последних раздела</p>';
  ribbon.hidden=true;$('stage').append(ribbon);
  const c=document.createElement('section');c.id='project-result';c.hidden=true;
  const count=SITE.physics.test.cards.length;
  c.innerHTML='<small>ALMANION · ДЕКАБРЬ 2026</small><h2>От поиска<br>до повторения</h2>'+
   '<dl><div><dt>'+RELEASE.entries+'</dt><dd>записей в общем<br>поиске по сайту</dd></div>'+
   '<div><dt>'+count+'</dt><dd>карточки из определений<br>в разделе 1.6</dd></div>'+
   '<div><dt>'+GOOD.scheduledDays+'</dt><dd>дня до повторения<br>«Термостата» в примере</dd></div></dl>'+
   '<p>HTML, CSS, JavaScript и библиотека FSRS‑6</p>';
  $('stage').append(c);
 }
 function reset(s){
  const home=frames.home;home.style.width='1440px';home.style.height=s===1||s===10?(recent.h-42)/recent.z+'px':'810px';
  const d=home.contentDocument,grid=d.getElementById('homeQuickGrid');
  const variant=s===10?'after':s===29||s===34?'defaults':'original';
  if(grid.dataset.state!==variant){
   grid.innerHTML=SITE.home[variant];grid.dataset.count=String(grid.children.length);grid.dataset.state=variant;
  }
  $('project-result').hidden=s!==29;
  for(const n of $('project-result').querySelectorAll('small,h2,dl div,p')){n.style.opacity='';n.style.translate=''}
  $('recent-visit').hidden=s!==10;$('recent-visit').style.opacity='';
  ReaderStates.noteSaved(s===14||s>=15&&s<=29||s>=35);
  if(s===13)show(true);
  if(s===14)show('list');
 }
 function closing(p){
  const c=$('project-result');c.hidden=false;
  const nodes=c.querySelectorAll('small,h2,dl div,p');
  for(let i=0;i<nodes.length;i++){
   const q=Cosmos.volume.smooth((p-.45-i*.058)/.215);
   nodes[i].style.opacity=String(q);nodes[i].style.translate=((1-q)*47)+'px 0';
  }
 }
 function show(typed=false){
  const panel=find('#demo-note');panel.innerHTML=SITE.physics.tools[typed==='list'?'savedList':typed?'drafted':'dialog'];
  panel.dataset.view=typed==='list'?'list':'editor';
  hide('demo-note',false);
  if(typed!=='list')find('#personalNoteText').value=typed?RELEASE.note:'';
 }
 async function layout(s,animate){
  const f=frames.physics;
  if(s!==10){f.style.width='1440px';f.style.height='810px'}
  $('camera').style.width='1440px';
  await movePose(s===10?recent:full,animate?610:0);
  doc().defaultView.scrollTo(0,0);
  if(s===10)focus(physics);else ReaderStates.setupFor(s);
 }
 function point(s){
  if(s===10){const r=box(physics);return{x:r.x+r.w-42,y:r.y+r.h+21}}
  if(s===11){const r=box('#accountBtn');return{x:r.x+r.w+6,y:r.y+r.h+10}}
  if(s===13){const r=box('[data-note-save]');return{x:r.x+r.w+27,y:r.y+r.h+12}}
  if(s===14&&find('#demo-note')&&!find('#demo-note').hidden){
   const b=box('[data-note-navigate]');if(b)return{x:b.x+b.w+13,y:b.y+b.h+23};
  }
  const r=box(pencil);
  return{x:r.x+r.w+4,y:r.y+r.h+12};
 }
 function mark(s){
  if(s===12||s===14)focus(s===14&&find('#demo-note')&&!find('#demo-note').hidden?'[data-note-navigate]':pencil);
  if(s===10)focus(physics);
 }
 async function park(s){await OpeningGuidance.glide(point(s),340,-29);mark(s)}
 async function editor(open,typed){
  if(open)show(typed);
  const el=find('#demo-note'),modal=draft();
  await tween(375,p=>{
   const t=open?p:1-p;
   el.style.opacity=t;modal.style.translate=(1-t)*28+'px '+(1-t)*(-21)+'px';
   modal.style.scale=String((el.dataset.view==='list'?1.59:1.28)*(.943+.057*t));
  });
  modal.style.cssText='';el.style.opacity='';
  if(!open)hide('demo-note',true);
 }
 async function openSaved(){
  await OpeningGuidance.press('#personalNotesButton',OpeningGuidance.hit('#personalNotesButton'),null,390);
  await editor(true,'list');await park(14);
 }
 async function followNote(){
  $('focus').style.opacity=0;
  await OpeningGuidance.press('[data-note-navigate]',OpeningGuidance.hit('[data-note-navigate]'),null,200);
  await editor(false);
  await OpeningGuidance.glide(point(12),425,-46);
  focus(pencil);await wait(140);
 }
 async function transition(to){
  const from=step;$('focus').style.opacity='0';
  if(to===12&&from===32){
   const f=frames.physics;f.style.width='1440px';f.style.height='810px';
   centreContents(TOPIC);
   await OpeningGuidance.press(TOC);
   await topicFlight(TOPIC,12);
   await park(to);
  }else if(to===13){
   if(from===12)await OpeningGuidance.press(pencil,OpeningGuidance.hit(pencil),null,240);
   else{await editor(false);ReaderStates.noteSaved(false)}
   await editor(true,from===14);
   if(from===12){
    const field=box('#personalNoteText'),v=find('#personalNoteText');
    await OpeningGuidance.glide({x:field.x+field.w+25,y:field.y+field.h*.72},375);
    await tween(1130,p=>{
     const n=Math.min(RELEASE.note.length,Math.floor(RELEASE.note.length*(p+.013*Math.sin(16*p))));
     v.value=RELEASE.note.slice(0,n);find('.personal-note-count').textContent=n+' / 4000';
    },true);
    show(true);
   }
   await park(13);
  }else if(from===13){
   const save=to===14;
   if(save)await OpeningGuidance.press('[data-note-save]');
   await editor(false,false);ReaderStates.noteSaved(save);
   if(save)await openSaved();
   else await park(to);
  }
  await direct(to);
 }
 const handles=(a,b)=>a===32&&b===12||a===12&&b===13||a===13&&[12,14].includes(b)||a===14&&b===13;
 return {init,reset,layout,result,closing,point,park,followNote,editor,owns,handles,transition,recent};
})();