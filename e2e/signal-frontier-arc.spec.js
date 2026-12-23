"use strict";
const { test, expect } = require("@playwright/test");
const E = require("../game-source/signal-frontier/src/engine.js");
const A = E.arc;
const url = "/games/signal-frontier/?renderer=pixel";
test.use({launchOptions:{args:["--enable-unsafe-swiftshader"]}});

function watch(page){
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if(m.type()==="error") errors.push(m.text()); });
  return errors;
}
for (const [width, height] of [[1440,900],[390,844],[320,568],[844,390],[568,320]]) {
  test("journal, pins and both tactical waypoints at "+width+"x"+height,async({browser},info)=>{
    test.setTimeout(80000);
    const mobile=width<900;
    const context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
    try{
      const page=await context.newPage(),errors=watch(page);
      const click=async selector=>mobile?page.locator(selector).tap():page.locator(selector).click();
      await page.goto(url);
      await click("#start");
      await page.waitForFunction(()=>window.SignalGame?.mode()==="tactical"&&SignalGame.cameraSettled());
      const initial=await page.evaluate(()=>SignalGame.snapshot());
      expect(initial.arc.rescue).toBe(0);
      expect(await page.evaluate(()=>SignalGame.renderer().active)).toBe("pixel");
      await expect(page.locator("#field-count")).toHaveText("0/5");
      if(mobile)await click("#field-journal");else await page.keyboard.press("j");
      await expect(page.getByRole("dialog",{name:"Задачи операции"})).toBeVisible();
      await expect(page.locator("#side-tasks .task-pin b")).toHaveText(A.names.map(k=>A.tasks[k].name));
      await expect(page.locator("#side-tasks .task-map")).toHaveCount(A.names.length);
      expect(await page.evaluate(()=>{
        const panel=document.querySelector("#dialog"),list=document.querySelector("#task-list");
        list.scrollTop=list.scrollHeight;
        const b=document.querySelector("#close-dialog").getBoundingClientRect();
        return panel.scrollWidth<=panel.clientWidth && list.scrollWidth<=list.clientWidth &&
          b.y>=0&&b.bottom<=innerHeight&&!!document.elementFromPoint(b.x+12,b.y+12)?.closest("#close-dialog");
      })).toBe(true);
      await click('[data-task="rim"] .task-pin');
      await expect(page.locator("#field-journal")).toHaveAttribute("data-tracked","rim");
      await expect(page.locator("#command-dock")).toBeVisible();
      await click("#field-journal");
      await expect(page.locator('[data-task="rim"] .task-pin')).toHaveAttribute("aria-pressed","true");
      await click('[data-task="array"] .task-map');
      await page.waitForFunction(()=>SignalGame.mode()==="tactical"&&SignalGame.cameraSettled());
      await expect(page.locator("#objective-text")).toHaveText("Стереосигнал");
      await expect(page.locator("#objective-text")).toBeVisible();
      await expect(page.locator("#objective-sub")).toBeVisible();
      await expect(page.locator("#command-dock")).toBeVisible({visible:!mobile});
      await expect(page.locator("#return-deck")).toBeVisible({visible:mobile});
      const positions=await page.evaluate(points=>{
        const top=document.querySelector(".topbar").getBoundingClientRect().bottom;
        const bottom=document.querySelector("#return-deck:not([hidden]), #command-dock:not([hidden])").getBoundingClientRect().top;
        return points.map(p=>{
          const {x,y}=SignalGame.screen(p.x,p.y);
          return {x,y,inField:x>15&&x<innerWidth-15&&y>top+12&&y<bottom-12,
            clear:!document.elementFromPoint(x,y)?.closest("button, #command-dock, #minimap-panel, .objective")};
        });
      },A.antennae);
      expect(positions.every(p=>p.inField&&p.clear),JSON.stringify(positions)).toBe(true);
      expect(positions[1].x-positions[0].x).toBeGreaterThan(50);
      await page.screenshot({path:info.outputPath("stereo.png")});
      if(mobile)await click("#return-deck");
      await expect(page.locator("#command-dock")).toBeVisible();
      await click("#field-journal");
      await click('[data-task="array"] .task-pin');
      await expect(page.locator("#objective-text")).toHaveText("Развернуть казармы");
      await click("#field-journal");
      await click('[data-task="rescue"] .task-map');
      await page.waitForFunction(()=>SignalGame.mode()==="tactical"&&SignalGame.cameraSettled());
      await page.screenshot({path:info.outputPath("pod.png")});
      if(mobile)await page.keyboard.press("Escape");
      await expect(page.locator("#return-deck")).toBeHidden();
      await expect(page.locator("#command-dock")).toBeVisible();
      expect(await page.evaluate(()=>SignalGame.snapshot())).toEqual(initial);
      expect(errors).toEqual([]);
    }finally{await context.close();}
  });
}

function approach(){
  const s=E.make("frontier-9",{resources:2,arc:true}),h=E.hero(s),p=A.capsule;
  for(let i=0;i<320&&E.dist(h,p)>5;i++){
    const d=E.dist(h,p);
    E.step(s,{x:(p.x-h.x)/d,y:(p.y-h.y)/d});
  }
  expect(E.interaction(s)?.type).toBe("rescue");
  return E.snapshot(s);
}

test("hold to evacuate on a phone, reload, escort, get the reward once",async({browser},info)=>{
  test.setTimeout(90000);
  const c=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try{
    const page=await c.newPage(),errors=watch(page);
    const save=approach(),key="signal-frontier-v1";
    await page.addInitScript(({key,save})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({save,settings:{volume:0,reduced:true}}));
    },{key,save});
    await page.goto(url);
    await page.locator("#continue").tap();
    const button=page.locator("#interact");
    await expect(button).toBeVisible();
    await expect(button).toHaveAccessibleName(/Забрать экипаж/);
    const b=await button.boundingBox();
    const cdp=await c.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]});
    await page.waitForFunction(()=>SignalGame.snapshot().arc.rescue===1);
    await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await expect(button).toBeHidden();
    await expect(page.locator("#objective-sub")).toHaveText("Верните экипаж на базу");
    expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).save.arc.rescue,key)).toBe(1);
    await page.reload();
    await page.locator("#continue").tap();
    await expect(page.locator("#field-journal")).toHaveAttribute("data-tracked","rescue");
    await page.screenshot({path:info.outputPath("escort.png")});
    await page.keyboard.down("w");
    await page.waitForFunction(()=>SignalGame.snapshot().arc.rescue===2);
    await page.keyboard.up("w");
    await page.locator("#field-journal").tap();
    await expect(page.locator("#field-count")).toHaveText("1/5");
    await expect(page.locator('[data-task="rescue"] .task-pin')).toBeDisabled();
    await expect(page.locator('[data-task="rescue"] .task-status')).toHaveText("Завершено");
    const result=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).save,key);
    expect(result.arc.rescue).toBe(2);
    expect(result.economy.alloy).toBeGreaterThanOrEqual(save.economy.alloy+A.ALLOY);
    expect(E.restore(result)).toBeTruthy();
    await page.reload();
    await page.locator("#continue").tap();
    await expect(page.locator("#field-count")).toHaveText("1/5");
    await expect(page.locator("#field-journal")).toHaveAttribute("data-tracked","");
    expect((await page.evaluate(()=>SignalGame.snapshot())).economy.alloy).toBeLessThan(result.economy.alloy+A.ALLOY);
    expect(errors).toEqual([]);
  }finally{await c.close();}
});

test("the classic fallback draws equipment in sight without loading the GPU pages",async({page})=>{
  const errors=watch(page),requests=[];
  page.on("request",r=>requests.push(new URL(r.url()).pathname));
  await page.addInitScript(()=>{
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    window.propRows=new Set();
    CanvasRenderingContext2D.prototype.drawImage=function(image,x,y,...args){
      if(image.src?.includes("/landscape/sites.png"))window.propRows.add(y/80);
      return draw.call(this,image,x,y,...args);
    };
  });
  await page.goto("/games/signal-frontier/?renderer=canvas");
  await page.locator("#start").click();
  await page.locator("#field-journal").click();
  await page.locator('[data-task="rescue"] .task-map').click();
  await page.waitForFunction(()=>SignalGame.cameraSettled()&&propRows.has(0));
  await page.locator("#field-journal").click();
  await page.locator('[data-task="array"] .task-map').click();
  await page.waitForFunction(()=>SignalGame.cameraSettled());
  expect(await page.evaluate(()=>[...propRows])).toEqual([0]);
  expect(requests.filter(path=>path.includes("/landscape/sites.png"))).toHaveLength(1);
  expect(requests.filter(path=>path.includes("/assets/sprites/"))).toEqual([]);
  expect(errors).toEqual([]);
});

test("the completed bypass is inspectable on the map and releases focus on returning to combat",async({page})=>{
  const s=E.make("frontier-9",{resources:2,arc:true}),errors=watch(page);
  for(const u of s.units)
    if(u.kind==="turret"&&A.locks.some(p=>p.x===u.x&&p.y===u.y))u.hp=0;
  E.step(s);
  const save=E.snapshot(s);
  expect(E.restore(save)?.arc.open).toBe(true);
  await page.addInitScript(save=>localStorage.setItem("signal-frontier-v1",JSON.stringify({save})),save);
  await page.goto(url);
  await page.locator("#continue").click();
  await page.locator("#field-journal").click();
  await expect(page.locator('[data-task="rim"] .task-pin')).toBeDisabled();
  await page.locator('[data-task="rim"] .task-map').click();
  await page.waitForFunction(()=>SignalGame.mode()==="tactical"&&SignalGame.cameraSettled());
  await expect(page.locator("#field-journal")).toHaveAttribute("data-tracked","rim");
  await expect(page.locator("#objective-sub")).toHaveText(A.tasks.rim.reward);
  const marker=await page.evaluate(()=>{
    const s=SignalGame.snapshot();
    return SignalMiniMap.collect(s,[],"rim").find(m=>m.key==="task:rim:0");
  });
  expect(marker).toMatchObject({x:A.gate.x+A.gate.w/2,y:A.gate.y+A.gate.h/2,complete:true});
  await page.locator("#tactical").click();
  await expect(page.locator("#field-journal")).toHaveAttribute("data-tracked","");
  expect(errors).toEqual([]);
});

test("saved western sectors and the eastern archive keep their own geography and HUD",async({page})=>{
  const errors=watch(page);
  await page.goto(url);
  await page.waitForFunction(()=>!!window.SignalGame);
  for(const [id,profile,version] of [["districts","frontier-9",13],["districts-east","frontier-10",14]]){
    const save=E.snapshot(E.make(profile,{resources:2}));
    await page.evaluate(save=>localStorage.setItem("signal-frontier-v1",JSON.stringify({save})),save);
    await page.reload();
    await page.locator("#continue").click();
    await page.waitForFunction(()=>SignalGame.mode()==="playing");
    await expect(page.locator("#field-journal")).toBeHidden();
    const state=await page.evaluate(()=>SignalGame.snapshot());
    expect(state.version).toBe(version);expect(state.arc).toBeUndefined();
    expect(E.map(state).id).toBe(id);
    await page.goto("about:blank");
    await page.goto(url);
    await page.waitForFunction(()=>!!window.SignalGame);
  }
  expect(errors).toEqual([]);
});
