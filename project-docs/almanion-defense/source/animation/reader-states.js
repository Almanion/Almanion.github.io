/* Screen state is deliberately independent of the user's machine. The
   reader, footer and toolbar are recorded after native page navigation. */
const LEARN_CONTROL='#readerRail [data-reader-tool="learn"]';
const READER_OVERRIDES=`
html,body{scrollbar-width:none!important}
::-webkit-scrollbar{display:none!important}
body#demo-offline{scroll-behavior:auto}
#demo-note{position:fixed;inset:0;display:grid;place-items:center;z-index:50000;background:rgba(15,16,24,.6);backdrop-filter:blur(4px)}
#demo-note dialog[open]{opacity:1!important;position:relative!important;inset:auto!important;margin:0!important;transform:none!important;visibility:visible!important}
#demo-note[data-view="list"] dialog[open]{scale:1.59}
#demo-note[data-view="editor"] dialog[open]{scale:1.28}
#demo-offline .home-starfield{pointer-events:none}
#demo-offline .home-garland-band{pointer-events:none}
#demo-offline .home-art-open,#demo-offline .home-art-modal{display:none!important}
#demo-offline [hidden],#demo-offline .hidden{display:none!important}
#demo-offline .kc-question h3,#demo-offline #kcBack{transform-origin:0 50%}
#demo-offline #readerRail[aria-hidden="true"]{visibility:hidden}
#demo-offline .home-starfield{object-fit:fill}
#demo-offline #kcReviewModal{overflow:hidden}
`;
const ReaderStates=(()=>{
 const key='metody-molekulyarnoy-fiziki',saved='[data-kc-id="thermostat-definition"] .personal-note-btn';
 const selectors={tools:'.note-reader-controls',footer:'.exp-reader-footer'};
 let article='',source,front,after,logged;
 const settings=()=>SITE.physics.tools;
 function init(d){
  source=d.querySelector('#kcReviewOverlay').outerHTML;
  front=settings().next;
  d.getElementById('searchResultsPanel').outerHTML=SEARCH_EXAMPLE.search;
  d.getElementById('kcSelectOverlay').outerHTML=settings().picked;
  d.getElementById('kcTopicSearch').value='1.6';
  d.getElementById('kcTopicSearch').setAttribute('value','1.6');
  const nodes=d.querySelectorAll('[data-note-block="mendeleev-clapeyron-derivation"] .katex-display');
  nodes[nodes.length-1].id='demo-final-formula';
  const btn=d.querySelector(saved);
  after=btn.outerHTML;
  btn.classList.remove('has-note');btn.title='Добавить личную пометку';btn.setAttribute('aria-label',btn.title);
  logged=btn.outerHTML;
  const layer=d.createElement('div');layer.id='demo-note';layer.hidden=true;
  layer.innerHTML=settings().dialog;d.body.append(layer);
  d.getElementById('expBottomNav')?.removeAttribute('aria-hidden');
  for(const n of d.querySelectorAll('body > [aria-hidden=true]:is(.main-content,.sidebar)'))n.removeAttribute('aria-hidden');
 }
 function noteSaved(on){
  const n=frames.physics.contentDocument.querySelector(saved);
  if(n.classList.contains('has-note')!==on)n.outerHTML=on?after:logged;
 }
 function topicState(id){
  const d=frames.physics.contentDocument,data=settings().states[id];
  if(id!==article){
   for(const [k,selector] of Object.entries(selectors))d.querySelector(selector).outerHTML=data[k];
   d.body.classList.toggle('exp-reader-at-start',id===key);
   d.querySelectorAll('a.nav-link').forEach(n=>{
    const yes=n.getAttribute('href')==='#'+id;n.classList.toggle('active',yes);
    if(yes)n.setAttribute('aria-current','location');else n.removeAttribute('aria-current');
   });
   for(const n of d.querySelectorAll('article.topic,.content-section')){
    const section=n.classList.contains('content-section'),active=section?!!n.querySelector('#'+id):n.id===id;
    n.classList.toggle(section?'exp-reader-section-current':'exp-reader-current',active);
    n.setAttribute('aria-hidden',String(!active));
   }
   article=id;
  }
  bar(false);
 }
 function bar(past){
  const d=frames.physics.contentDocument,t=d.getElementById(article);
  if(!t)return;
  const a=d.querySelector('.exp-reader-topic');
  a.classList.toggle('is-past-heading',past);
  a.querySelector('.reader-context').textContent=past?t.querySelector('.topic-title').textContent:t.dataset.readerSection;
 }
 function cardState(next){
  const d=frames.physics.contentDocument,current=d.getElementById('kcReviewOverlay');
  if((current.dataset.following==='yes')!==next){
   current.outerHTML=next?front:source;
   if(next)d.getElementById('kcReviewOverlay').dataset.following='yes';
  }
 }
 function sidebar(on){
  const d=frames.physics.contentDocument;
  d.body.classList.toggle('sidebar-collapsed',on);
  d.querySelector('#sidebar').classList.toggle('collapsed',on);
  d.querySelector('#readerRail').setAttribute('aria-hidden',String(!on));
  d.querySelector('.sidebar-expand-btn').setAttribute('aria-expanded',String(!on));
 }
 function setupFor(s){
  const d=frames.physics.contentDocument;
  d.body.classList.toggle('tablet-reader-layout',s<16&&s!==28);
  d.body.classList.toggle('kc-dialog-open',s>=16&&s<=27);
  d.body.classList.toggle('modal-open',s===7||s===8);
  if(s===4||s===5)bar(true);
  if(s>=6&&s<=9){centreContents(SEARCH_TOPIC);SearchLanding.align(s)}
  if([3,5,12,13,14,15].includes(s))centreContents(TOPIC);
  if(s===4||s===5||s===3||s>=12&&s<=15)$('address').textContent='almanion.github.io/physics-10.html#'+TOPIC;
  if(s>=6&&s<=9)$('address').textContent='almanion.github.io/physics-10.html?find=погрешности#'+SEARCH_TOPIC;
 }
 return{init,topicState,bar,sidebar,noteSaved,cardState,setupFor,saved,first:key};
})();
