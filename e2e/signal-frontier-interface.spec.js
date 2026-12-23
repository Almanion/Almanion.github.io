"use strict";
const {test,expect} = require("@playwright/test");
const {PNG} = require("pngjs");
const route = "/games/signal-frontier/?renderer=canvas";
test.use({ reducedMotion:"reduce" });

async function start(page,width,height) {
  await page.goto(route);
  await expect(page.locator("html")).toHaveClass(/hud-art/);
  const title=await page.locator("#home-title svg").boundingBox();
  expect(title.width).toBeGreaterThan(Math.min(275,width*.58,height*.32));
  expect(title.width/title.height).toBeCloseTo(89/34,1);
  await page.locator("#start").click();
  await expect(page.locator("#development-content")).toBeVisible();
  expect(await page.evaluate(()=>SignalGame.mode())).toBe("tactical");
}

// Visibility APIs report the buttons beneath a pointer-transparent overlay as
// visible. Check the actual lettering in the middle of every rendered tab.
async function tabInk(page) {
  const tabs=await page.locator(".shop-categories button").evaluateAll(nodes=>nodes.map(node=>{
    const r=node.getBoundingClientRect();
    return {name:node.textContent,x:r.x,y:r.y,w:r.width,h:r.height};
  }));
  expect(tabs.map(t=>t.name)).toEqual(["Стройка","Армия","Добыча","Технологии"]);
  const png=PNG.sync.read(await page.screenshot({scale:"css"}));
  for (const t of tabs) {
    let light=0;
    for(let y=Math.ceil(t.y+5);y<t.y+t.h-5;y++) for(let x=Math.ceil(t.x+2);x<t.x+t.w-2;x++){
      const n=(png.width*y+x)*4;
      if(png.data[n+1]>133 && png.data[n+2]>139) light++;
    }
    expect(light,t.name+" must be readable").toBeGreaterThan(t.name.length*3);
  }
}

async function clearOfControls(page) {
  const result=await page.evaluate(()=>{
    const ids=["move-stick","aim-stick"];
    const list=[];
    for(const id of ids) {
      const element=document.getElementById(id);
      const thumb=element.querySelector("span").getBoundingClientRect();
      const cx=thumb.left+thumb.width/2,cy=thumb.top+thumb.height/2;
      const radius=parseFloat(getComputedStyle(element,"::before").width)/2;
      const blocked=[];
      for(let j=0;j<=16;j++){
        const angle=j*Math.PI/8,r=j?radius:0;
        const el=document.elementFromPoint(cx+Math.cos(angle)*r,cy+Math.sin(angle)*r);
        if(el?.closest(".stick")?.id!==id)blocked.push(el?.id||el?.tagName||"out of view");
      }
      list.push({id,x:cx,y:cy,blocked});
    }
    return list;
  });
  for (const thumb of result) expect(thumb.blocked,thumb.id).toEqual([]);
  return result;
}

for(const [width,height] of [[1440,900],[800,600],[668,893],[390,844],[320,568],[568,320],[844,390]]) {
  const touch=width<760||height<501;
  test.describe("pixel command interface "+width+"×"+height,()=>{
    test.use({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
    test("labels, affordable path, map space and orders",async({page})=>{
      const errors=[];
      page.on("pageerror",error=>errors.push(String(error)));
      const activate=async selector=>{
        const el=page.locator(selector);
        return touch?el.tap():el.click();
      };
      await start(page,width,height);
      await tabInk(page);
      const data=()=>page.evaluate(()=>JSON.stringify([SignalGame.snapshot(),SignalGame.selection().ids]));
      const initial=await data();
      const panel=page.locator("#command-dock"), foundry=page.locator("#develop-foundry");
      await expect(foundry).toBeDisabled();
      await expect(foundry.locator("svg")).toHaveAttribute("data-glyph","foundry");
      await expect(page.locator("#develop-barracks .cost-alloy")).toHaveText("120");
      const visibleStats=await page.locator("#selection-content").evaluate(el=>{
        const edge=el.getBoundingClientRect().bottom;
        return Array.from(el.querySelectorAll(".roster-stats b")).map(b=>b.getBoundingClientRect().bottom<=edge+1);
      });
      expect(visibleStats).toEqual([true,true,true]);
      const offer=foundry.locator("..");
      await offer.scrollIntoViewIfNeeded();
      if(touch) await offer.tap({position:{x:12,y:18}});
      else await offer.click({position:{x:12,y:18}});
      const info=page.locator("#shop-inspector");
      await expect(info.getByRole("heading")).toHaveText("Тяжёлый цех");
      await expect(info.locator(".profile-jump")).toContainText("Исследуйте сеть управления");
      await activate(".profile-jump");
      await expect(page.locator("#develop-tab-research")).toHaveAttribute("aria-selected","true");
      await expect(info.getByRole("heading")).toHaveText("Сеть управления");
      await expect(info.locator(".profile-jump")).toContainText("Нужны готовые казармы");
      await expect(page.locator("#develop-network")).toBeInViewport();
      await activate("#collapse-deck");
      await expect(panel).toBeHidden();
      await expect(page.locator("#return-deck")).toBeVisible();
      await activate("#menu-button");
      await activate("#resume");
      await expect(panel).toBeHidden();
      await activate("#return-deck");
      await expect(info.getByRole("heading")).toHaveText("Сеть управления");
      expect(await data()).toBe(initial);
      await activate(".profile-jump");
      await expect(page.locator("#develop-tab-build")).toHaveAttribute("aria-selected","true");
      await expect(info.getByRole("heading")).toHaveText("Казармы");
      await expect(page.locator("#develop-barracks")).toBeInViewport();
      expect(await data()).toBe(initial);
      await activate("#develop-barracks");
      const placement=page.locator("#placement-panel");
      await expect(placement).toBeVisible();
      await expect(page.locator("#placement-confirm")).toBeEnabled();
      await expect(page.locator("#placement-status")).toContainText("Место подходит");
      await expect(page.locator("#placement-symbol")).toHaveAttribute("data-glyph","barracks");
      const box=await placement.boundingBox(),map=await page.locator("#minimap-panel").boundingBox();
      expect(map.x+map.width<=box.x || map.y+map.height<=box.y).toBe(true);
      await activate("#placement-cancel");
      await expect(info.getByRole("heading")).toHaveText("Казармы");
      expect(await data()).toBe(initial);
      await activate("#menu-button");
      await expect(page.locator("#pause-completed")).toHaveText("0/5");
      await activate("#pause-journal");
      await expect(page.locator("#side-tasks svg[data-glyph]")).toHaveCount(5);
      await activate(".field-row[data-task=rescue] .task-pin");
      await expect(page.locator("#objective-text")).toHaveText("Последняя капсула");
      expect(await data()).toBe(initial);
      expect(errors).toEqual([]);
    });

    if(touch) test("the visible stick origins accept a simultaneous move and shot",async({page})=>{
      await start(page,width,height);
      await page.locator("#tactical").tap();
      await expect(page.locator("#combat-vitals")).toBeVisible();
      await clearOfControls(page);
      await page.locator("#select-army").tap();
      await expect(page.locator("#dock-count")).toHaveText("3");
      const sticks=await clearOfControls(page);
      const inputs=sticks.map(({x,y},i)=>({x,y,id:i+1}));
      const session=await page.context().newCDPSession(page);
      const send=(type,touchPoints)=>session.send("Input.dispatchTouchEvent",{type,touchPoints});
      const before=await page.evaluate(()=>{
        const state=SignalGame.snapshot();
        return [SignalEngine.hero(state).x,state.shots];
      });
      await send("touchStart",inputs);
      await send("touchMove",inputs.map(p=>({...p,x:p.x+29})));
      await expect(page.locator(".stick.active")).toHaveCount(2);
      await expect.poll(()=>page.evaluate(([x,shots])=>{
        const state=SignalGame.snapshot();
        return SignalEngine.hero(state).x>x && state.shots>shots;
      },before)).toBe(true);
      await send("touchEnd",[]);
      await expect(page.locator(".stick.engaged")).toHaveCount(0);
    });
  });
}

test("unavailable pixel atlas keeps the vector controls functional",async({page})=>{
  await page.route("**/interface/commands.png*",r=>r.abort());
  await page.goto(route);await page.locator("#start").click();
  await expect(page.locator("html")).not.toHaveClass(/hud-art/);
  await expect(page.locator("#develop-barracks svg path").first()).toHaveCSS("visibility","visible");
  await page.locator("#develop-barracks").click();
  await expect(page.locator("#placement-panel")).toBeVisible();
});
