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
    function update(s,title,hint,tactical){
      const on=!!s.arc;
      const button=$("field-journal");
      button.hidden=!on;
      if(on){
        // A completed site can still be inspected from the journal. Return
        // to the live objective on resuming combat.
        if(!tactical&&tracked&&A.complete(s,tracked))tracked=null;
        const count=A.count(s)+"/"+A.names.length;
        $("field-count").textContent=count;
        button.setAttribute("aria-label","Задачи операции · дополнительных выполнено "+count);
        button.dataset.tracked=tracked||"";
      }
      const phase=$("phase");
      if (tracked) phase.dataset.glyph=tracked;
      else if (phase.hasAttribute("data-glyph")) phase.removeAttribute("data-glyph");
      mainTitle=title;mainHint=hint;
      $("objective-text").textContent=tracked?A.tasks[tracked].name:title;
      $("objective-sub").textContent=!tracked?hint:A.complete(s,tracked)?A.tasks[tracked].reward:A.progress(s,E,tracked);
    }
    function open(s){
      $("task-list").scrollTop=0;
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
