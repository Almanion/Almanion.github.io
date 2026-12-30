/* Optional, standalone private presenter view. It creates a separate
   projection from the verified HTML bytes, even from file://. The
   projector receives no speaker text, timer, scripts or private controls. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const out=path.resolve(__dirname,'../..'),read=name=>fs.readFileSync(path.join(__dirname,name),'utf8').replace(/\r\n/g,'\n');
const {cues,additional,qa}=require('./speaker-text.cjs');
const meta=JSON.parse(read('../../manifest.json')),demo=read('../../Almanion.html');
const sha=str=>crypto.createHash('sha256').update(str).digest('hex');
assert.equal(sha(demo),meta.sha256);
const json=data=>JSON.stringify(data).replace(/</g,'\\u003c');
const faces=(require('./home-offline.json').css.match(/@font-face\s*\{[^}]*\}/g)||[]).filter(rule=>rule.includes('Onest')).join('\n');
const extra=new Map(additional.map(([number,label,body])=>[number,{label,body,extra:true}]));
let i=0;
const all=Array.from({length:meta.states},(_,full)=>{
 if(extra.has(full))return {...extra.get(full),full};
 const [time,label,body]=cues[i];return {time,label,body,short:i++,full};
});
assert.equal(i,meta.defenseStops);
const source=`<!doctype html><html lang="ru"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Almanion · Пульт выступающего</title>
<style>${faces}
${read('presenter.css')}</style></head>
<body>
<header>
 <div class="brand"><svg viewBox="0 0 42 42" aria-hidden="true"><path fill="currentColor" d="M21 0C23.8 15 27 18.2 42 21 27 23.8 23.8 27 21 42 18.2 27 15 23.8 0 21 15 18.2 18.2 15 21 0Z"/></svg>Almanion</div>
 <div id="clock"><time id="elapsed">0:00</time><span>/ 6:25</span><button id="timer" title="Запустить или остановить секундомер">Старт</button><button id="reset" title="Обнулить секундомер" aria-label="Обнулить секундомер">↺</button></div>
 <button id="launch">Открыть показ ↗</button>
</header>
<div id="connection"><i></i><span id="feedback" aria-live="polite">Открой показ и перенеси новое окно на проектор. Там нажми F11. Реплики останутся здесь.</span></div>
<main>
 <div id="info"><button id="chapters" aria-haspopup="dialog"><span id="route">Защита</span> <b id="index">00 / 29</b> <span>⌄</span></button><span id="schedule"></span><span class="space"></span><span id="state" role="status"></span></div>
 <div id="meter"><div></div></div>
 <article aria-live="polite"><h1 id="current"></h1><p id="words"></p></article>
 <div id="upcoming"><span id="direction">Дальше</span><b id="nextTitle"></b><span id="nextTime"></span></div>
 <div class="nav">
  <button id="prev" title="Предыдущая реплика (←)">← Назад</button>
  <button id="again" title="Повторить переход на проекторе">Повторить</button>
  <button id="next" title="Следующая реплика (пробел)">Далее →</button>
 </div>
 <footer><span>Пробел или → вперёд · ← назад</span><button id="questions">Вопросы комиссии</button><button id="guidance">Два экрана</button></footer>
</main>
<dialog id="list"><form method="dialog"><button>Закрыть ×</button></form><h2>Маршрут</h2>
<div id="modes"><button data-mode="short">Защита · 30</button><button data-mode="full">Подробно · 44</button></div>
<div id="items"></div></dialog>
<dialog id="answers"><form method="dialog"><button>Закрыть ×</button></form><h2>Вопросы комиссии</h2>
${qa.map(([q,a])=>`<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</dialog>
<dialog id="guide"><form method="dialog"><button>Закрыть ×</button></form><h2>Как показывать</h2>
<ol><li>Для защиты выбери режим «Расширить» через Win + P. В режиме дублирования оба экрана показывают одно и то же.</li>
<li>Нажми «Открыть показ». Перетащи новое окно на экран проектора или нажми Win + Shift + →. В этом окне нажми F11.</li>
<li>Вернись на ноутбук. Кнопка «Старт» включает только секундомер. Пробел, стрелки и кнопки переключают анимацию в отдельном окне. Можно управлять и с экрана показа.</li>
<li>Нажми номер реплики, чтобы перейти к любой теме или выбрать подробный маршрут. В окне показа нажми M для дополнительных примеров. Закрой пример клавишей Esc в том же окне.</li>
<li>Для репетиции без проектора можно просто листать текст здесь. Окно показа откроется на выбранной реплике. Если проектор отключён, используй обычный файл Almanion.html.</li></ol></dialog>
<script>const ALL=${json(all)},PROJECTION=${json(demo)};</script>
<script>${read('presenter.js')}</script>
<!-- Onest font license:
${read('../reference/Onest-OFL.txt')} -->
</body></html>\n`;
const target='../../Пульт.html';
if(process.argv.includes('--check'))assert(sha(read(target))===sha(source),'Run presenter.cjs after changing the standalone show or the cues.');
else fs.writeFileSync(path.resolve(__dirname,target),source);
console.log('Presenter view for',meta.sha256,sha(source));
