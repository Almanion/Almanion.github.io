const fs=require('fs'),path=require('path'),crypto=require('crypto');
const here=__dirname,out=path.resolve(here,'../..'),read=p=>fs.readFileSync(path.join(here,p),'utf8'),script=s=>s.replace(/<\/script/gi,'<\\/script');
const {revision,topic,initial,now,note,hashes,generator,referenceOverrides}=JSON.parse(read('release.json'));
for(const name of ['home','physics','account-example','search-example','extras']){
 if(JSON.parse(read(name+'.json')).revision!==revision)throw Error('Recorded page is from another release: '+name);
}
for(const name of ['account.js','home-stars.js','knowledge-check.js','vendor/ts-fsrs.umd.js','home-dashboard.js','personal-notes.js','page-transitions.js','kc-storage.js','offline-library.js','study-ink.js','note-filter.js']){
 const code=read('../reference/'+path.basename(name)).replace(/\r\n/g,'\n');
 const expected=name==='home-dashboard.js'?referenceOverrides[name]:hashes[name];
 if(crypto.createHash('sha256').update(code).digest('hex')!==expected)throw Error('Release mismatch in '+name);
}
const site=Object.fromEntries(['home','physics'].map(n=>{const data=JSON.parse(read(n+'-offline.json'));data.body=data.body.replace('<svg width="0" height="0"','<svg viewBox="0 0 1 1" width="0" height="0"');return[n,data]}));
// The four day/night states of the same skyline share their SVG bytes.
const symbols=[];
for(const data of Object.values(site)){
 data.css=data.css.replace(/data:image\/svg\+xml;base64,[A-Za-z0-9+\/=]{32768,}/g,url=>{
  if(!symbols.includes(url))symbols.push(url);
  return '@@ASSET'+symbols.indexOf(url)+'@@';
 });
}
const html=`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Almanion — интерактивная защита проекта</title><style>${read('stage.css')}
${read('cosmos.css')}
${read('opening.css')}
${read('cursor.css')}
${(site.home.css.match(/@font-face\s*\{[^}]*\}/g)||[]).join('\n')}
${read('screen.css')}
${read('fsrs-scenes.css')}
${read('account-scenes.css')}
${read('quick-access-scenes.css')}
${read('intro-flight.css')}
${read('pulsar.css')}
${read('speaker-controls.css')}
${read('extras.css')}
${read('nebula-journey.css')}
${read('algorithm.css')}</style></head><body><main id="stage" aria-label="Интерактивная демонстрация Almanion"><canvas id="cosmos" width="1920" height="1080" aria-hidden="true"></canvas><canvas id="pulsar" width="1920" height="1080" role="img" aria-label="Вращающийся пульсар: светящееся ядро, магнитные дуги и два полярных луча"></canvas><canvas id="cursor-fragments" width="1920" height="1080" aria-hidden="true"></canvas><canvas id="cosmos-fx" width="1920" height="1080" aria-hidden="true"></canvas><div id="opening"><div id="intro-copy"><h1>Almanion</h1></div><section id="intro-description" aria-label="О проекте Almanion"><p class="intro-eyebrow">Almanion · Мои конспекты</p><h2>От конспекта<br>до повторения</h2><p class="intro-summary">Найти нужную тему, оставить себе пометку<br>и проверить, что удалось запомнить.</p><p class="intro-origin">Я начал собирать конспекты в 9 классе для своей параллели.</p><div class="intro-entry">К демонстрации<span>↗</span></div></section><div id="route-copy"><h2>Как подготовиться к уроку?</h2><p><strong>10 класс</strong><span>→</span>Физика<span>→</span>Температура</p></div></div><div id="intro-cue">Пробел или → · продолжить</div><div id="hint"></div><aside id="panel"><div class="eyebrow">Учить · устройство повторения</div><h2 id="panel-title">Как это работает</h2><div id="context"></div><div id="model-route"></div><div id="source-block"><small>ИСХОДНЫЙ БЛОК · ОПРЕДЕЛЕНИЕ</small><b>Термостат</b> — устройство, которое поддерживает одинаковую температуру внутри.</div><div id="formula"></div><div id="coeff">a = 0,1542 · b = 0,9<sup>−1/a</sup> − 1 ≈ 0,98034649</div><div id="legend"><span><b>t</b><br>дни после ответа</span><span><b>S</b><br>устойчивость, дни</span><span><b>R</b><br>вероятность</span></div><div id="params"><div>Устойчивость S<strong id="sv"></strong></div><div>Трудность D<strong id="dv"></strong></div><div>Прошло дней t<strong id="tv"></strong></div></div><div id="curve-key"></div><div id="curve-clock"></div><svg id="graph" viewBox="0 0 996 347" role="img" aria-label="График вероятности вспоминания"></svg><div id="interval"></div><pre id="code"></pre><div id="alternative"><p><b>Снова</b> → 2 уверенных ответа</p><p><b>Трудно</b> → 1 уверенный ответ</p><p><b>Хорошо / Легко</b><br>при подтверждении: счётчик − 1</p><p>Карточка возвращается в очередь</p></div><div id="scene-body"></div><div id="insight"></div><div id="model-owner"></div></aside><div id="math-site-label"></div><section id="site"><div id="chrome"><i></i><i></i><i></i><span id="address"></span><span id="offline">ALMANION</span></div><div id="viewport"><div id="camera"></div></div></section><svg id="connector" width="1920" height="1080" viewBox="0 0 1920 1080"></svg><div id="focus"></div><div id="cursor" aria-hidden="true"><img id="cursor-art" src="data:image/png;base64,${fs.readFileSync(path.join(out,'cursor-codex-reference.png')).toString('base64')}" alt="" width="1024" height="1024" draggable="false"></div><div id="caption" hidden aria-hidden="true"></div><div id="final" hidden aria-hidden="true"></div><section id="pulsar-ending" aria-hidden="true"><h2>Almanion</h2><a href="https://almanion.github.io/" target="_blank" rel="noopener noreferrer">almanion.github.io ↗</a><p class="ending-thanks">Спасибо за внимание</p><button id="pulsar-pause" aria-pressed="false">Приостановить вращение</button><p class="ending-credit">Туманности: <a href="https://www.eso.org/public/images/eso1605a/" target="_blank" rel="noopener noreferrer">ESO</a> · CC BY 4.0 · цвет и прозрачность адаптированы</p></section><span id="status" aria-live="polite"></span><button id="controls-toggle" aria-expanded="false" aria-controls="controls" title="Управление показом · клавиша M">Управление ···</button><nav id="controls" aria-label="Управление презентацией" data-open="false"><button id="prev">← Назад</button><button id="replay">Повторить</button><button id="next">Далее →</button><button id="toc-open">Оглавление</button><button id="detail-open">Алгоритм</button><button id="examples-open">Ещё четыре примера</button><button id="motion">Движение: вкл.</button><button id="fullscreen">Экран ⛶</button><div class="route-choice" role="group" aria-label="Режим показа"><button data-route-mode="short">Защита · 30</button><button data-route-mode="full">Подробно · 44</button></div></nav><div id="progress"></div><dialog id="toc"><button class="close" data-close>Закрыть ×</button><h2>Маршрут демонстрации</h2><div class="route-choice" role="group" aria-label="Режим показа"><button data-route-mode="short">Защита · 30</button><button data-route-mode="full">Подробно · 44</button></div><div class="toc-grid" id="toc-items"></div></dialog><dialog id="examples" aria-labelledby="examples-head"><button class="close" data-close>Вернуться ×</button><h2 id="examples-head">Что ещё умеет Almanion</h2><div id="examples-tabs"></div><div class="examples-grid"><div id="examples-view"></div><section id="example-story" aria-live="polite"><small id="example-meta"></small><h3 id="example-title"></h3><p id="example-copy"></p><button id="demo-ink" hidden>Написать пример</button><footer><div><button id="example-prev" aria-label="Назад по примеру">←</button><button id="example-next"></button><span id="example-count"></span></div><p>Учебная демонстрация · данные не сохраняются</p></footer></section></div></dialog><dialog id="details"><button class="close" data-close>Вернуться ×</button><h2>Подробнее об алгоритме</h2><div id="detail-tabs"><button data-tab="0">Обновление S</button><button data-tab="1">Другие оценки</button><button data-tab="2">Очередь</button><button data-tab="3">Сайт и FSRS</button><button data-tab="4">Изменить график</button></div><div id="detail-body"></div></dialog><div id="loading" role="status" aria-label="Подготовка презентации"><span>Almanion</span></div></main><script>${script(read('../reference/ts-fsrs.umd.js'))}</script><script>window.AlmanionKCStorage=(()=>{const m=new Map();return{get:k=>m.get(k)||null,set:(k,v)=>(m.set(k,v),true),globalGet:k=>m.get(k)||null,globalSet:(k,v)=>(m.set(k,v),true),remove:k=>m.delete(k),scope:()=> 'presentation-demo'}})();</script><script>/* Use the source page identity for the pinned extractor, independent of file:// paths. */
(function(location){
${script(read('../reference/knowledge-check.js'))}
})(Object.freeze({pathname:'/physics-10.html'}));</script><script>const RELEASE=${script(JSON.stringify({revision,topic,initial,now,note,entries:generator.search.entries}))};const SITE=${script(JSON.stringify(site))};(function(assets){for(const snapshot of Object.values(SITE))snapshot.css=snapshot.css.replace(/@@ASSET([0-9]+)@@/g,(_,i)=>assets[+i])})(${JSON.stringify(symbols)});(function(){const module={exports:{}},window=null;${script(read('../reference/home-stars.js'))};globalThis.DEMO_HOME_STARS=module.exports;})();
${script(read('home-background.js'))}
${script(read('night-sky.js'))}
${script(read('star-volume.js'))}
${script(read('cosmos.js'))}
${script(read('opening-guidance.js'))}
${script(read('opening.js'))}
${script(read('intro-flight.js'))}
${script(read('reading.js'))}
${script(read('overview.js'))}
const SEARCH_EXAMPLE=${script(read('search-example.json'))};
${script(read('reader-states.js'))}
${script(read('theme-transition.js'))}
const FSRS_EXCERPTS=${script(JSON.stringify(require('./fsrs-excerpts.cjs')))};
${script(read('learning-route.js'))}
${script(read('fsrs-scenes.js'))}
${script(read('learning-motion.js'))}
${script(read('screen-adaptation.js'))}
${script(read('learning-details.js'))}
${script(read('algorithm.js'))}
${script(read('navigation-flight.js'))}
const ACCOUNT_EXAMPLE=${script(read('account-example.json'))};
${script(read('account-scenes.js'))}
${script(read('quick-access-scenes.js'))}
${script(read('pulsar-renderer.js'))}
${script(read('cursor-fragments.js'))}
${script(read('pulsar-scene.js'))}
const NEBULA_IMAGE='data:image/jpeg;base64,${fs.readFileSync(path.join(here,'nebula-texture.jpg')).toString('base64')}';
${script(read('nebula-journey.js'))}
const makeInk=(window,document,sessionStorage,location)=>{
${script(read('../reference/study-ink.js'))}
return window.AlmanionStudyInk;
};
${script(read('sketch-demo.js'))}
const EXTRA_CASES=${script(read('extras.json'))};
${script(read('extras.js'))}
${script(read('defense-route.js'))}
${script(read('director.js'))}</script><!-- Exact ts-fsrs license:\n${read('../reference/ts-fsrs.LICENSE.txt')}\nKaTeX:\n${read('../reference/KaTeX-LICENSE.txt')}\nOnest:\n${read('../reference/Onest-OFL.txt')} --></body></html>`;
const canonical=html.replace(/\r\n/g,'\n'),publicDir=fs.existsSync(path.resolve(out,'../../knowledge-check.js'))?path.resolve(out,'../../presentation'):path.join(out,'presentation');
// Check the in-memory render before shipping the archive, even on a school
// computer without the site checkout. Never replace files in check mode.
const checking=process.argv.includes('--check'),offline=process.argv.includes('--offline-only');
function emit(file,bytes) {
 if(checking) {
  if(!fs.existsSync(file)||fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')!==bytes)throw Error('Rebuild '+path.basename(file)+' from the current sources with node build.cjs');
  return;
 }
 fs.writeFileSync(file,bytes);
}
emit(path.join(out,'Almanion.html'),canonical);
// The site uses the same theme-aware favicon as the rest of Almanion.
const {published}=require('./public-page.cjs'),web=published(canonical);
if(!checking)fs.mkdirSync(publicDir,{recursive:true});
if(!offline)emit(path.join(publicDir,'index.html'),web);
emit(path.join(out,'manifest.json'),JSON.stringify({revision,accountRevision:JSON.parse(read('account-example.json')).revision,format:'continuous-site-demo',states:44,defenseStops:30,publicSha256:crypto.createHash('sha256').update(web).digest('hex'),sha256:crypto.createHash('sha256').update(canonical).digest('hex')},null,2));
console.log((checking?'Verified ':'Built ')+'Almanion.html'+(offline?'':' and presentation/index.html')+' ('+Buffer.byteLength(canonical)+' bytes)');
