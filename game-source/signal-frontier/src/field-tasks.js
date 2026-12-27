/* Field log is a local view preference. Timers, rewards and the state of
 * the bridge live in the operation, never in the journal. */
(function(root){
  "use strict";
  const E=root.SignalEngine, A=E.arc, $=id=>document.getElementById(id);
  const icons={
    main:"M12 2 22 12 12 22 2 12Z M12 9 15 12 12 15 9 12Z",
    rescue:"M8 3H16L20 9V16L15 21H9L4 16V9Z M9 11H15M12 8V14",
    array:"M9 10a4 4 0 0 1 0-5m6 0a4 4 0 0 1 0 5M6 13a8 8 0 0 1 0-11m12 0a8 8 0 0 1 0 11M7 21l5-13 5 13m-9-3h8",
    ring:"M12 2a10 10 0 1 0 .1 0M12 7v10M7 12h10",
    glass:"M3 9 9 3H15L21 9 12 22Z M3 9H21M9 3 8 9 12 22 16 9 15 3",
    rim:"M3 5H8V19H3Z M16 5H21V19H16Z M8 10H16M8 14H16",
    map:"M12 2V8M12 16V22M2 12H8M16 12H22M12 5a7 7 0 1 0 .1 0",
    done:"M3 13 9 19 21 5",
  };
  function element(tag,cls,text){
    const node=document.createElement(tag);node.className=cls;
    if(text)node.textContent=text;
    return node;
  }
  function icon(key){
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");
    if(key!=="map"&&key!=="done")svg.setAttribute("data-glyph",key);
    const path=document.createElementNS(svg.namespaceURI,"path");
    path.setAttribute("d",icons[key]);svg.append(path);return svg;
  }
  function create(choose){
    let tracked=null,mainTitle="",mainHint="";
    const compact=matchMedia("(max-width:970px), (pointer:coarse)");
    function update(s,title,hint,tactical,contested){
      const on=!!s.arc || !!s.front;
      const button=$("field-journal");
      if(button.hidden!==!on) button.hidden=!on;
      if(s.front){
        const {stage,radio}=s.front, count=Math.min(5,stage+1)+"/5";
        const eta=radio&&!radio.count ? Math.max(1,Math.ceil(radio.at-s.t))+" с" : "";
        // The narrow bar hides the subtitle. Reuse its existing flag for
        // the countdown, without displacing the map, orders or resources.
        const countdown=compact.matches && !!eta, badge=countdown?eta:count;
        if(!button.hasAttribute("data-front")){
          button.dataset.front="";
          button.dataset.tracked="";
        }
        if($("field-count").textContent!==badge) $("field-count").textContent=badge;
        const group=countdown?"Выход":"Район";
        if($("field-group").textContent!==group) $("field-group").textContent=group;
        if(button.hasAttribute("data-raid")!==!!radio) button.toggleAttribute("data-raid",!!radio);
        let label="Маршрут операции · район "+count;
        if(radio&&(!radio.count||s.t-radio.at<5)){
          const target=E.front.targetName(radio.goal,E.living(s,"base"));
          const alert=E.front.bases[radio.index].name+" → "+target+" · "+
            (radio.count?radio.count+" ед.":"через "+eta);
          if(!contested) hint=alert;
          label+=" · "+alert;
        }
        if(button.getAttribute("aria-label")!==label) button.setAttribute("aria-label",label);
        if(compact.matches && contested) title=stage===2
          ? (contested.x===E.front.array[0].x?"Бой · север":"Бой · юг")
          : stage===4?"Бой у станции":"Бой у створа";
      }else if(on){
        if(button.hasAttribute("data-front")){
          delete button.dataset.front;
          $("field-group").textContent="Задачи";
          button.removeAttribute("data-raid");
          button.removeAttribute("aria-label");
        }
        // A completed site can still be inspected from the journal. Return
        // to the live objective on resuming combat.
        if(!tactical&&tracked&&A.complete(s,tracked))tracked=null;
        const count=A.count(s)+"/"+A.names.length;
        if($("field-count").textContent!==count||!button.hasAttribute("aria-label")){
          $("field-count").textContent=count;
          button.setAttribute("aria-label","Задачи операции · дополнительных выполнено "+count);
        }
        if(button.dataset.tracked!==(tracked||""))button.dataset.tracked=tracked||"";
      }
      const phase=$("phase");
      if(tracked){
        if(phase.dataset.glyph!==tracked)phase.dataset.glyph=tracked;
      }else if(phase.hasAttribute("data-glyph"))phase.removeAttribute("data-glyph");
      mainTitle=title;mainHint=hint;
      const name=tracked?A.tasks[tracked].name:title,
        sub=!tracked?hint:A.complete(s,tracked)?A.tasks[tracked].reward:A.progress(s,E,tracked);
      if($("objective-text").textContent!==name)$("objective-text").textContent=name;
      if($("objective-sub").textContent!==sub)$("objective-sub").textContent=sub;
    }
    function openFront(s){
      const F=E.front, f=s.front, stage=f.stage, current=F.stages[stage],
        task=E.objective(s), destination=E.living(s,"base"),
        mapButton=(label,p)=>{
          const b=element("button","front-jump");
          b.type="button";
          b.append(icon("map"),document.createTextNode(label));
          b.setAttribute("aria-label","На карте · "+label);
          b.onclick=()=>choose(p,true);
          return b;
        };
      $("tasks-title").textContent="Дальний рубеж";
      $("tasks-group").textContent="Районы на связи";
      $("tasks-count").textContent=stage+" из 5";
      const head=element("div","field-row current front-current");
      head.append(element("b","",task.title),element("span","task-hint",current.detail));
      const links=element("div","front-links");
      for(const p of F.destinations(s,task)) links.append(mapButton(p.name,p));
      if(destination) links.append(mapButton("База",destination));
      head.append(links);
      $("primary-task").replaceChildren(head);
      const clock=t=>Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0");
      // A dispatch describes a launch, never the live position of a column.
      function dispatch(report,live){
        const origin=F.bases[report.index], alert=element("div","front-alert");
        const target=F.targetName(report.goal,destination);
        const copy=element("span","task-copy");
        const when=report.count ? (live ? "В пути" : clock(report.at))+" · "+report.count+" ед." :
          "Выход через "+Math.max(1,Math.ceil(report.at-s.t))+" с";
        copy.append(element("b","",origin.name+" → "+target),element("span","",when));
        alert.append(copy,
          mapButton("Откуда",{...origin,marker:origin.name}),mapButton("Куда",{...report.goal,marker:"Цель атаки"}));
        const [from,to]=alert.querySelectorAll("button");
        from.setAttribute("aria-label","Откуда · "+origin.name+" · "+clock(report.at));
        to.setAttribute("aria-label","Куда · "+target+" · "+clock(report.at));
        return alert;
      }
      if(f.radio) $("primary-task").append(dispatch(f.radio,true));
      const stops=F.stops;
      const rows=F.stages.map((site,i)=>{
        const b=element("button","field-row front-stop"+(i===stage?" current":i<stage?" finished":""));
        b.type="button";
        b.dataset.task="front-"+i;
        const copy=element("span","task-copy");
        copy.append(element("b","",site.name),element("span","task-hint",site.action));
        const status=i===stage?"Сейчас":i<stage?"На связи":"";
        b.append(i<stage?icon("done"):element("span","front-index",String(i+1)),copy,
          element("span","task-status",status),icon("map"));
        b.setAttribute("aria-label","На карте · "+site.name+" · "+site.action);
        if(i===stage)b.setAttribute("aria-current","step");
        b.onclick=()=>choose(i===stage?task.target:stops[i],true);
        return b;
      });
      $("side-tasks").replaceChildren(...rows,element("p","task-hint front-note",
        "Генератор ускоряет подготовку волн, тяжёлый цех даёт танки и миномёты. Разрушьте штаб, чтобы остановить выход колонн. Без обеих баз захват района идёт втрое быстрее."));
      const intel=$("front-intel");
      function showIntel(){
        const reports=(f.reports||[]).slice().reverse();
        if(f.radio && !reports.some(r=>r.at===f.radio.at))reports.unshift(f.radio);
        const bases=F.intelligence(s).sort((a,b)=>a.down-b.down);
        const heading=(name,detail)=>{
          const row=element("div","field-separator");
          row.append(element("span","",name),element("span","",detail));
          return row;
        };
        intel.replaceChildren(heading("Перехваты","Время операции "+clock(s.t)));
        if(reports.length)intel.append(...reports.map(r=>dispatch(r,false)));
        else intel.append(element("div","task-hint front-empty","Здесь появятся маршруты последних четырёх колонн."));
        intel.append(heading("Известные базы","Последнее наблюдение"));
        for(const site of bases){
          const b=element("button","field-row front-stop"+(site.down?" finished":""));
          b.type="button";
          const copy=element("span","task-copy");
          const detail=site.down?"Штаб разрушен":site.modules.join(" · ")||
            (site.seenAt!=null?"Замечен штаб":"Требуется разведка");
          copy.append(element("b","",site.name+" · "+F.stages[site.zone].name),element("span","task-hint",detail));
          b.append(site.down?icon("done"):icon("array"),copy,
            element("span","task-status",site.seenAt!=null?clock(site.seenAt):"—"),icon("map"));
          b.onclick=()=>choose({...site,marker:site.name},true);
          intel.append(b);
        }
        intel.append(element("p","task-hint front-note",
          "Время указано на момент выхода колонны или осмотра базы. Разрушение штаба останавливает новые волны. Уже вышедшие отряды продолжат марш."));
      }
      function page(enemy){
        if(enemy)showIntel();
        else intel.replaceChildren();
        $("front-route").setAttribute("aria-pressed",String(!enemy));
        $("front-enemy").setAttribute("aria-pressed",String(enemy));
        $("task-route").hidden=enemy;
        intel.hidden=!enemy;
        $("task-list").scrollTop=0;
      }
      $("front-route").onclick=()=>page(false);
      $("front-enemy").onclick=()=>page(true);
      page(false);
    }
    function open(s){
      $("front-pages").hidden=!s.front;
      $("task-list").scrollTop=0;
      if(s.front) return openFront(s);
      $("front-route").onclick=$("front-enemy").onclick=null;
      $("task-route").hidden=false;
      $("front-intel").hidden=true;
      $("front-intel").replaceChildren();
      $("tasks-title").textContent="Задачи операции";
      $("tasks-group").textContent="Дополнительные";
      function row(key,name,hint,status,reward,done=false){
        const primary=key==="main",chosen=primary?!tracked:key===tracked;
        const row=element("div","field-row");
        row.dataset.task=key;
        if(chosen)row.classList.add("current");
        if(done)row.classList.add("finished");
        const pick=element("button","task-pin"),copy=element("span","task-copy");
        pick.type="button";pick.setAttribute("aria-pressed",String(chosen));
        pick.title=done?"Задача выполнена":chosen&&!primary?"Снять отметку":"Отслеживать задачу";
        copy.append(element("b","",name));
        if(!done)copy.append(element("span","task-hint",hint));
        const meta=element("span","task-meta");
        if(status)meta.append(element("span","task-status",status));
        if(reward)meta.append(element("span","task-reward",reward));
        if(meta.childElementCount)copy.append(meta);
        pick.append(icon(done?"done":key),copy);
        pick.disabled=done;
        pick.onclick=()=>{
          tracked=chosen||primary?null:key;
          choose(tracked,false);
        };
        row.append(pick);
        if(!done||key==="ring"||key==="rim"||key==="array"){
          const reveal=element("button","task-map");
          reveal.type="button";
          reveal.setAttribute("aria-label","На карте · "+name);
          reveal.title="Показать на тактической карте";
          reveal.append(icon("map"),element("span","","Карта"));
          reveal.onclick=()=>{
            tracked=primary?null:key;
            choose(tracked,true);
          };
          row.append(reveal);
        }
        return row;
      }
      $("primary-task").replaceChildren(row("main",mainTitle,mainHint,"Основная цель",""));
      $("tasks-count").textContent=A.count(s)+" / "+A.names.length;
      $("side-tasks").replaceChildren(...A.names.map(key=>{
        const item=A.tasks[key];
        return row(key,item.name,key==="rescue"&&s.arc.rescue?"Подойдите с экипажем к посадочному модулю.":item.hint,
          A.progress(s,E,key),item.reward,A.complete(s,key));
      }));
    }
    function event(e){
      if(e.key==="rescue"&&e.stage==="return"){
        tracked="rescue";
        return "Экипаж с вами · вернитесь к посадочному модулю";
      }
      if(e.key==="ring"&&e.stage!=="done")
        return e.stage==="east"?"Кольцо · группа с востока":"Кольцо · группа с запада";
      if(tracked===e.key)tracked=null;
      return A.tasks[e.key].name+" · "+A.tasks[e.key].reward;
    }
    return {update,open,event,tracked:()=>tracked,reset:s=>{tracked=s.arc?.rescue===1?"rescue":null;}};
  }
  root.SignalFieldTasks={create};
})(window);
