/* Bounded, paginated roster. No canvas or per-frame portrait rendering. */
(function (root) {
  "use strict";
  const names = { condenser: "Конденсатор", carrier: "Носитель архива", logistics: "Узел снабжения", hero: "Разведчик", rifle: "Боец", medic: "Медик", shield: "Щитоносец", grenadier: "Гранатомётчик", scout: "Дозорный", armored: "Бронемашина", artillery: "Артиллерия", drone: "Зонд",
    base: "База", outpost: "Экстрактор", barracks: "Казармы", foundry: "Тяжёлый цех", arsenal: "Арсенал", bunker: "Бункер" };
  const shapes = {
    shield: '<path d="m9 25 18-6 15 6v18l-7 10-8 5-10-6-8-10Z"/><path d="m27 24 1 27m-13-21 9-3m7 0 6 3M26 16l3-7h13l5 6v11l-5 3m5 3 7 3v12l-8 1"/><path class="visor" d="M32 15h12v4H32Z"/>',
    grenadier: '<path d="m14 25 3-12 7-4 12 2 5 7-2 11-9 4-11-2Zm-3 4-4 4v15l9 6 12-3m11-18 9 3 8-1v12l-21 4-11-4-5-8 6-3 7 6 15-3"/><path d="m35 33 15-3 6 5m-9 1 1 11M11 34l8 2m-8 5 7 2"/><path class="visor" d="m23 17 13 1-1 5-13-1Z"/>',
    medic: '<path d="M9 46V15l6-5h8v21m1-11V12l6-5h11l6 6v13l-6 6H30l-6-6ZM25 33l-7 6-4 16h33l-2-17-5-5"/><path class="visor" d="M27 17h17v5H27Z"/><path d="M32 37v11m-5-6h10m6-7 7 4 4-8m-3-4 4 3 5-3M14 18v11"/>',
    carrier: '<path d="M8 22h48v26H8ZM15 16h34v28H15ZM9 49h46M12 55h12m16 0h12M23 25h18v10H23Z"/>',
    hero: '<path d="M22 27V15a10 10 0 0 1 20 0v12l-6 5h-8ZM24 8l16 2M21 30l-9 6-5 19h49l-5-19-9-6M21 34l11 8 11-8M24 43v10m16-10v10M11 35V19h8"/><path class="visor" d="M24 19h16v5H24Z"/><path d="m17 51 29-11 3 6-29 11Zm29-11 10-4 3 5-10 5M11 23v7"/>',
    logistics: "<path d=\"M7 55V24h19v31Zm31 0V24h19v31ZM7 35h19m12 0h19M13 44h7m24 0h7M32 13v30M22 13h20M29 7h6M32 7V3\"/><path class=\"visor\" d=\"M12 49h9v4h-9Zm31 0h9v4h-9ZM27 10h10v6H27Z\"/>",
    rifle: '<path d="M21 16 25 6h14l5 10v12l-7 5H28l-7-5ZM22 16h21M25 32l-11 5-6 18h48l-6-18-11-5M24 36l8 7 8-7M22 45v9m20-9v9M12 34V20h7"/><path class="visor" d="M24 20h17v5H24Z"/><path d="m15 51 31-12 3 6-31 12Zm31-12 10-4 3 5-10 5M12 25v6"/>',
    scout: '<path d="M21 7h22a3 3 0 0 1 3 3v6H18v-6a3 3 0 0 1 3-3ZM27 16v17h9V16M14 34l14-5 21 8v10l-21 6-14-9ZM27 34v10M14 38l-6-4-3 4 8 7m35-7 8-4 3 4-10 7M18 49l-7 8H5v-6l10-6m28 4 9 8h7v-6l-10-6"/><path class="visor" d="M42 10h4v5h-4ZM36 39h9v3h-9Z"/>',
    armored: '<path d="M5 36l4-10h22l6-5 9 3 12 10-2 8h-5m-31 0h4m12 0h4M16 26v-7l5-4h10l5 5-3 6m3-6 17-2 1 4-16 2"/><path class="visor" d="m37 27 7 1 6 5-14-1Z"/><circle cx="13" cy="42" r="6"/><circle cx="30" cy="42" r="6"/><circle cx="47" cy="42" r="6"/>',
    artillery: '<rect x="5" y="43" width="52" height="14" rx="7"/><path d="M10 43l6-7h30l7 7M18 36V26a5 5 0 0 1 5-5h13a5 5 0 0 1 5 5v10ZM41 28h14v5H41M55 25h5v11h-5M23 21v-5h10v5"/><path class="visor" d="M20 27h4v7h-4Z"/><circle cx="13" cy="50" r="3"/><circle cx="25" cy="50" r="3"/><circle cx="37" cy="50" r="3"/><circle cx="49" cy="50" r="3"/>',
    drone: '<rect x="12" y="18" width="28" height="28" rx="8"/><rect x="19" y="24" width="14" height="16" rx="2"/><path d="M26 24v16m-7-8h14M15 19l-6-8H4v8l8 8m23-7 3-9h8v8l-8 9M15 45l-6 8H4v-8l8-7m23 7 3 8h8v-8l-8-7M40 26l7-4 6 3m-1-4 7 3v5l-6 1m-13 8 7 4 6-3m-1 4 7-3v-5l-6-1"/><path class="visor" d="M36 29h3v6h-3Z"/>',
    base: '<path d="m32 7 13 9v12l12 7v19H7V35l12-7V16Zm-13 9 13 8 13-8M19 28v14h26V28M7 35l12 7m26 0 12-7"/><path class="visor" d="M27 29h10v13H27Z"/>',
    condenser: '<path d="M10 54V19h44v35ZM18 46h28M24 19V9m16 10V9M32 25v15m-9-8 9 8 9-8"/><circle class="visor" cx="32" cy="26" r="4"/>',
    outpost: '<path d="M5 47V25a9 9 0 0 1 9-9h21a8 8 0 0 1 8 8v23M5 47h54v10H5ZM43 27h5m-5 11h5M48 47V18a5 5 0 0 1 5-5h1a5 5 0 0 1 5 5v29M54 13V5M51 5h6M14 47V35h21v12M14 40h21"/><circle cx="31" cy="25" r="5"/><path class="visor" d="M19 33h11v3H19Zm32-9h5v12h-5ZM14 51h21v3H14Z"/>',
    bunker: '<path d="M5 56V32l10-14h34l10 14v24ZM5 32h54M25 56V42h14v14M15 18v-6h34v6"/><path class="visor" d="M14 25h8v4h-8Zm28 0h8v4h-8ZM11 38h8v5h-8Zm34 0h8v5h-8Z"/><path d="M9 50h11m24 0h11M29 18v14m6-14v14"/>',
    barracks: '<path d="M6 55V27l26-15 26 15v28ZM14 27l18-10 18 10M32 12V4m0 0h14v7H32"/><path class="visor" d="M25 36h14v19H25Z"/><path d="M13 36h6m26 0h6M13 43h6m26 0h6"/>',
    foundry: '<path d="M6 55V29l17 8V21l17 10V12h12l6 43ZM40 12V6h12v6"/><path class="visor" d="M14 43h7v7h-7Zm15-5h7v12h-7Zm15-5h7v17h-7Z"/>',
    arsenal: '<path d="M8 55V23l24-13 24 13v32ZM15 27l17-9 17 9M8 55h48"/><path class="visor" d="m32 26-10 15h8l-2 10 15-17h-9l2-8Z"/>',
  };
  const icon = (kind) => {
    const glyph = Object.prototype.hasOwnProperty.call(shapes, kind) ? kind : "base";
    return `<svg viewBox="0 0 64 64" data-glyph="${glyph}" aria-hidden="true">${shapes[glyph]}</svg>`;
  };
  const cardName = kind => ({ armored: "Броне<wbr>машина", artillery: "Артил<wbr>лерия", shield: "Щито<wbr>носец", grenadier: "Грана<wbr>то<wbr>мётчик", scout: "Дозор<wbr>ный" })[kind] || names[kind];
  function archiveCard(s, u) {
    const E = root.SignalEngine, dock = E.east.dock, e = s.east;
    const repairing = e.immobilized, unloading = e.upload > 0;
    const arrived = E.dist(u, dock) < E.east.dockRange, ordered = u.order?.x === dock.x && u.order.y === dock.y;
    const parked = arrived && (ordered || !u.order);
    const label = repairing ? "Нужен ремонт" : unloading ? "Передача · " + Math.floor(e.upload * 100) + "%"
      : parked ? "В доке" : ordered ? "Курс на док" : "Двигаться к доку";
    const hint = repairing ? "Подведите зонды или разведчика для ремонта."
      : e.transmitting && arrived ? "Защищайте площадку до конца передачи."
      : arrived ? "Подведите разведчика к пульту и отправьте архив."
      : !ordered && !e.power && !e.service && (e.solids & 1) ? "Отключите питание или откройте нижний путь."
      : "Для охраны укажите носитель отряду, для ремонта — зондам.";
    return '<button class="roster-inspect" data-archive-move="' + u.id + '"' + (repairing || unloading || parked ? ' disabled' : '') + '>' +
      label + '</button><small class="roster-note role-note">' + hint + '</small>';
  }
  function buildingRoles(items) {
    return {
      base: "Принимает сплав и выпускает зондов",
      barracks: items.medic ? "Выпускают пехоту, дозорных и медиков" : "Выпускают бойцов и дозорных",
      outpost: "Принимает сплав у свободного месторождения",
      condenser: "Добывает тёмную материю в кратере",
      logistics: "Добавляет 12 снабжения армии и 4 места для зондов",
      bunker: "Укрывает до четырёх бойцов и увеличивает их дальность и обзор на 25%",
      foundry: items.armored ? "Выпускает бронемашины и артиллерию" : "Выпускает артиллерию",
      arsenal: "Улучшает войска и открывает модуль проникновения",
    };
  }
  function profileFacts(s, kind, unit) {
    const E = root.SignalEngine, def = E.C[kind];
    if (!def) return [];
    const u = unit || { kind, team: 0 }, stats = E.stats(s, u) || def;
    const cells = (value) => (value / 40).toLocaleString("ru-RU", { maximumFractionDigits: 1 });
    const facts = unit ? [] : [["Прочность", def.hp]];
    const size = unit ? unit.construction && E.construction.shape(unit) : E.construction.shapes[kind];
    if (size) facts.push(["Площадка", size.join(" × ")]);
    if (stats.damage) facts.push(["Базовый урон", stats.damage], ["Дальность", cells(stats.range) + " кл."]);
    if (kind === "medic") facts.push(["Лечение", "+" + E.support.fieldCare.amount], ["Дальность", cells(E.support.fieldCare.range) + " кл."]);
    if (stats.speed) facts.push(["Скорость", cells(stats.speed) + " кл./с"]);
    const sight = E.sightRange(s, u);
    if (sight) facts.push(["Обзор", cells(sight) + " кл."]);
    if (kind === "condenser") facts.push(["Места зондов", 2]);
    if (kind === "bunker") facts.push(["Гарнизон", 4]);
    return facts;
  }
  function squadLine(E, s, units, kinds) {
    const hp = units.reduce((sum, u) => sum + Math.ceil(u.hp), 0);
    const max = units.reduce((sum, u) => sum + E.C[u.kind].hp, 0);
    const injured = units.filter(E.orders.wounded).length,
      label = "Выбрать раненых · " + injured + " из " + units.length,
      vitals = '<span class="squad-hp" title="Общая прочность"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4v4h4v4h-4v4H6v-4H2V6h4Z"/></svg>' +
        hp + ' / ' + max + '</span>',
      health = !injured ? vitals : '<button type="button" class="squad-hp" data-injured="true" title="' + label +
        '" aria-label="' + label + '"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4v4h4v4h-4v4H6v-4H2V6h4Z"/></svg>' +
        hp + ' / ' + max + '</button>';
    if (kinds.size > 1) {
      const items = s.campaign && E.development.items(s);
      const supply = items && units.reduce((sum,u) => sum + (items[u.kind]?.pop || 0), 0);
      const load = supply ? '<span>Снабжение ' + supply + '</span>' : '';
      return '<nav class="squad-types" aria-label="Выбрать войска одного типа">' +
        Array.from(kinds, ([kind, count]) => {
          const label = names[kind] + " × " + count;
          return '<button data-squad-type="' + kind + '" data-key="type-' + kind +
            '" title="Выбрать · ' + label + '" aria-label="Выбрать · ' + label + '">' +
            icon(kind) + '<span>' + names[kind] + '</span><b>×' + count + '</b></button>';
        }).join("") + '<div class="squad-total">' + health + load + '</div></nav>';
    }
    const following = units.every(u => u.order?.followId === s.heroId);
    const running = units.filter(u => u.path.length || u.target || u.order?.followId !== undefined || u.order?.post || u.buildingId || u.care || (u.kind === "drone" && u.work !== "idle")).length;
    const patrol = units.filter(u => u.patrol && !u.care).length, queue = Math.max(...units.map(E.orders.pending));
    const advancing = units.filter(u => u.advance && !u.care).length;
    const healing = units.filter(u => u.waitAid || (u.care && !u.care.garrison)).length;
    const task = healing ? "На лечении · " + healing : advancing ? "С боем · " + advancing : patrol ? "Патруль · " + patrol : queue ? "В очереди · " + queue : following ? "Следуют за разведчиком" : !running ? "Готовы к приказу"
      : running === units.length ? "Выполняют приказ" : "С приказом · " + running + " из " + units.length;
    return '<div class="squad-line"><span>' + task + '</span>' + health + '</div>';
  }
  function fieldTask(s, u) {
    if (u.care) {
      if (!u.care.inside) return u.care.garrison ? "Идёт в бункер" : "Идёт на лечение";
      if (u.care.exit) return "Ждёт выхода";
      return u.care.garrison ? "В гарнизоне · дальность и обзор +25%" : "Лечится · выйдет сам";
    }
    if (u.kind === "drone") {
      if (u.buildingId) return "Строит здание";
      if (u.eastRepair || u.workerTask?.kind === "repair") return "Ремонтирует здание";
      if (u.work === "return") return "Доставляет груз";
      if (u.work === "gather") {
        const mine = s.campaign?.mines?.find(m => m.id === u.mineId);
        return mine?.resource === "matter" ? "Добывает материю" : "Добывает сплав";
      }
      if (u.work === "out") return "К месторождению";
      if (u.work === "shelter") return "Уходит в укрытие";
    }
    if (u.order?.followId !== undefined) return u.order.followId === s.heroId
      ? "За разведчиком" : "За союзником";
    if (u.target) return "Атакует цель";
    if (u.path.length) return "Идёт к цели";
    return u.kind === "hero" ? "Личное управление" : "Готов к приказу";
  }
  function factList(facts) {
    return '<dl class="profile-facts">' + facts.map(([label, value]) =>
      '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>').join("") + '</dl>';
  }
  const barracksRoles = { rifle: "Пехота", scout: "Разведка", medic: "Лечение", shield: "Защита", grenadier: "Взрыв" },
    roles = { rifle: "Линейная пехота", medic: "Лечит пехоту и героя", shield: "Защита спереди", grenadier: "Огонь по площади", scout: "Разведка · без оружия", armored: "Защита фланга", artillery: "Дальнобойное орудие", drone: "Добыча · стройка · ремонт" },
    alloyIcon = '<svg class="production-alloy" data-glyph="alloy" viewBox="0 0 20 20" aria-hidden="true"><path d="m10 2 7 8-7 8-7-8Zm-7 8h14M10 2v16"/></svg>',
    escape = (text) => String(text).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
  // Patch only changed nodes/attributes, retaining focused buttons while timers tick.
  function patch(parent, html) {
    if (parent._html === html) return;
    parent._html = html;
    const template = document.createElement("template");
    template.innerHTML = html;
    const sync = (a, b) => {
      for (let i = 0; i < b.childNodes.length; i++) {
        const next = b.childNodes[i];
        let old = a.childNodes[i];
        if (!old) { a.append(next.cloneNode(true)); continue; }
        if (old.nodeType !== next.nodeType || old.nodeName !== next.nodeName ||
          (next.nodeType === 1 && old.dataset.key !== next.dataset.key)) {
          old.replaceWith(next.cloneNode(true)); continue;
        }
        if (next.nodeType === 3) { if (old.data !== next.data) old.data = next.data; continue; }
        for (const attr of [...old.attributes]) if (!next.hasAttribute(attr.name)) old.removeAttribute(attr.name);
        for (const attr of next.attributes) if (old.getAttribute(attr.name) !== attr.value) old.setAttribute(attr.name, attr.value);
        sync(old, next);
      }
      while (a.childNodes.length > b.childNodes.length) a.lastChild.remove();
    };
    sync(parent, template.content);
  }
  function queue(s, u, mobile = false) {
    const items = s.campaign ? root.SignalEngine.development.items(s) : {};
    return `<div class="${mobile ? "production-queue" : "roster-queue"}" aria-label="Очередь ${names[u.kind]}">${[0, 1, 2].map((i) => {
      const j = u.jobs?.[i];
      if (!j) return '<span class="roster-slot" aria-label="Свободное место очереди"><span>·</span></span>';
      const label = names[j.action] || items[j.action]?.label || j.action, progress = Math.round((1 - j.remaining / j.duration) * 100), blocked = root.SignalEngine.development.supplyBlocked(s, j);
      return `<button class="roster-job" data-key="j${j.id}" ${mobile ? "data-production-cancel" : "data-cancel-job"}="${u.id}:${j.id}" title="Отменить: ${label} · вернуть ${root.SignalEngine.development.matter.price({cost:root.SignalEngine.development.matter.refund(s,j).alloy,matter:root.SignalEngine.development.matter.refund(s,j).matter})}" aria-label="Отменить: ${label}, вернуть ${root.SignalEngine.development.matter.price({cost:root.SignalEngine.development.matter.refund(s,j).alloy,matter:root.SignalEngine.development.matter.refund(s,j).matter})}">${icon(j.action)}<strong>${label}</strong><span>${i ? "Ожидает" : blocked ? "Нет снабжения" : j.remaining ? Math.ceil(j.remaining) + " с" : "Выход занят"}</span><i style="--progress:${progress}%"></i></button>`;
    }).join("")}</div>`;
  }
  // Multi-selection has one catalogue and the buildings keep independent
  // queues. Inspecting a queue only breaks ties between equally fast sites.
  class ProductionGroup {
    constructor(el, tab, options) {
      this.el = el;
      this.tab = tab;
      this.options = options;
      this.reset();
      tab.addEventListener("click", () => {
        if (this.canGroup) {
          this.active = !this.active;
          options.refresh();
        } else options.selectIndustry();
      });
      el.addEventListener("click", (e) => {
        const button = e.target.closest("button");
        if (!button || !el.contains(button)) return;
        const s = options.state(), buildings = this.buildings(options.members(), s);
        if (!buildings.length) return options.refresh();
        const index = Math.max(0, buildings.findIndex((b) => b.id === this.show));
        if (button.dataset.productionPage) {
          this.show = buildings[(index + Number(button.dataset.productionPage) + buildings.length) % buildings.length].id;
          this.preferred = this.show;
          this.feedback = "";
        } else if (button.dataset.productionCancel) {
          const key = button.dataset.productionCancel, [id] = key.split(":").map(Number);
          if (!buildings.some((v) => v.id === id)) return options.refresh();
          const result = options.buy("cancel", key);
          this.feedback = result?.allowed ? "Вернули " +
            root.SignalEngine.development.matter.price({ cost: -result.cost, matter: -result.matter }) : "Заказ уже завершён";
        } else if (button.dataset.train) {
          const result = options.buy(button.dataset.train, this.site(buildings));
          if (result?.allowed) {
            this.show = result.producerId;
            this.feedback = names[button.dataset.train] + " · в очереди";
          } else {
            this.feedback = options.reason(result?.reason);
            options.notice(this.feedback);
          }
        } else if (button.dataset.onlyProducer) {
          return options.choose(Number(button.dataset.onlyProducer));
        } else if (button.dataset.sameProducer) {
          return options.selectIndustry(button.dataset.sameProducer);
        } else return;
        this.until = performance.now() + 2600;
        options.refresh();
      });
    }
    reset() {
      this.active = this.canGroup = false;
      this.show = this.preferred = this.key = null;
      this.feedback = "";
    }
    site(buildings) {
      return { producers: buildings.map((u) => u.id), preferred: this.preferred };
    }
    buildings(units, s) {
      const E = root.SignalEngine;
      if (!E.construction.enabled(s)) return [];
      const items = E.development.items(s);
      return units.filter((u) => !u.team && u.hp > 0 && productionTypesFor(u.kind, items).length);
    }
    render(s, members, available) {
      const E = root.SignalEngine, dock = this.el.closest(".command-dock"),
        sites = available ? this.buildings(members, s) : [],
        key = sites.map((u) => u.id).join(",");
      this.canGroup = sites.length > 1 || (sites.length === 1 && members.length > 1);
      if (this.key !== key) {
        this.reset();
        this.key = key;
        this.canGroup = sites.length > 1 || (sites.length === 1 && members.length > 1);
        this.active = this.canGroup && members.every((u) => !E.C[u.kind].speed);
      }
      const show = this.active && this.canGroup, first = sites[0],
        shortcut = available && !members.length && E.construction.enabled(s) &&
          s.units.some((u) => !u.team && u.hp > 0 && /^(barracks|foundry)$/.test(u.kind));
      this.tab.hidden = !this.canGroup && !shortcut;
      const title = shortcut ? "Все казармы и цехи · F3" : "Производство выбранных зданий";
      if (this.tab.title !== title) {
        this.tab.title = title;
        this.tab.setAttribute("aria-label", title);
        this.tab.querySelector("span").textContent = shortcut ? "Все цехи" : "Выпуск";
      }
      this.tab.setAttribute("aria-pressed", String(show));
      dock.toggleAttribute("data-factory", show);
      this.el.hidden = !show;
      if (!show) {
        if (this.el.firstChild) patch(this.el, "");
        return false;
      }
      const u = sites.find((v) => v.id === this.show) || first, i = sites.indexOf(u);
      this.show = u.id;
      const items = E.development.items(s), site = this.site(sites),
        types = [...new Set(sites.map((v) => v.kind))],
        actions = [...new Set(types.flatMap((kind) => productionTypesFor(kind, items)))],
        jobs = sites.reduce((n, v) => n + (v.jobs?.length || 0), 0),
        ready = sites.filter((v) => !v.build).length,
        same = s.units.filter((v) => v.hp > 0 && !v.team && v.kind === u.kind).length,
        feedback = this.feedback && performance.now() < this.until ? this.feedback :
          ready ? "В очереди · " + jobs + " / " + ready * 3 : "Идёт стройка";
      const grid = actions.map((a) => {
        const item = items[a], offer = E.supplyStatus(s, a, site), next = sites.indexOf(offer.producer),
          reason = offer.allowed ? "" : this.options.reason(offer.reason),
          state = offer.allowed ? (barracksRoles[a] || { armored:"Фланг", artillery:"Обстрел", drone:"Добыча" }[a]) :
            ({ queue: "Занято", funds: "Сплав", matter: "Материя", capacity: "Снабжение",
              construction: "Стройка", network: "II уровень", command: "III уровень",
              relay: "Связь", "worker-limit": "Лимит" })[offer.reason] || "Недоступно",
          title = names[a] + " · " + E.development.matter.price(item) + " · " + item.time + " с" +
            (item.pop ? " · снабжение " + item.pop : "") + " · " + roles[a] + " · " +
            (offer.allowed ? names[offer.producer.kind] + " " + (next + 1) + "/" + sites.length : reason);
        return '<button type="button" class="factory-card" data-key="recruit-' + a + '" data-train="' + a +
          '" aria-disabled="' + !offer.allowed + '" title="' + escape(title) + '" aria-label="' + escape(title) + '">' +
          icon(a) + '<strong>' + cardName(a) + '</strong><span class="production-cost">' + alloyIcon + item.cost +
          (item.matter ? '<em class="matter-cost">◇ ' + item.matter + '</em>' : '') +
          '<small>' + item.time + ' с</small></span><small class="production-lock">' + state + '</small></button>';
      }).join("");
      const pager = '<nav class="producer-pager" aria-label="Очереди выбранных зданий">' +
        '<button data-production-page="-1" data-producer-page="-1" aria-label="Предыдущая очередь">‹</button>' +
        '<button data-only-producer="' + u.id + '" title="Выделить только это здание"><strong>' + names[u.kind] +
        '</strong><small>' + (i + 1) + '/' + sites.length + '</small></button>' +
        '<button data-production-page="1" data-producer-page="1" aria-label="Следующая очередь">›</button></nav>';
      patch(this.el, '<section class="factory-info"><div class="roster-detail-head">' + pager + '</div>' +
        queue(s, u, true) + '<div class="factory-footer"><span role="status">' + escape(feedback) + '</span>' +
        (same > 1 ? '<button data-same-producer="' + u.kind + '" title="Выбрать все здания этого типа">Все ×' + same + '</button>' : '') +
        '</div></section><section class="factory-grid" style="--units:' + Math.min(4, actions.length) +
        '" aria-label="Заказать войска">' + grid + '</section>');
      return true;
    }
  }
  const productionTypesFor = (kind, items) => root.SignalEngine.development.recruitsFor(kind, items);
  root.SignalProductionGroup = ProductionGroup;
  class SelectionPanel {
    constructor(el, options) {
      this.el = el; this.options = options; this.page = 0; this.producer = 0; this.membersKey = ""; this.memberIds = new Set(); this.careView = null;
      this.feedback = null;
      this.rosterView = "auto";
      // Damage and reload refreshes do not change the size of the dock.
      // Avoid forcing layout between HUD writes on every combat update.
      this.size = null;
      new ResizeObserver(() => { this.size = null; }).observe(el);
      this.pages = el.closest(".command-dock")?.querySelector("#squad-pages");
      this.pages?.addEventListener("click", (e) => {
        const button = e.target.closest("[data-roster-page]");
        if (button && !button.disabled) {
          this.page += Number(button.dataset.rosterPage);
          this.render();
        }
      });
      options.production?.addEventListener("click", (e) => {
        const pager = e.target.closest("[data-production-page]");
        if (pager) { this.producer += Number(pager.dataset.productionPage); this.render(); return; }
        const cancel = e.target.closest("[data-production-cancel]");
        if (cancel) {
          const result = options.buy("cancel", cancel.dataset.productionCancel);
          this.feedback = { id: Number(cancel.dataset.productionCancel.split(":")[0]), until: performance.now() + 2600,
            message: result?.allowed ? `Возвращено ${root.SignalEngine.development.matter.price({cost:-result.cost,matter:-result.matter})}` : this.reason(result?.reason) };
          this.render(); return;
        }
        const b = e.target.closest("[data-train]");
        if (!b || !options.production.contains(b)) return;
        // Revalidate through the normal transaction even if funds or selection changed since the last paint.
        const result = options.buy(b.dataset.train, Number(b.dataset.site));
        this.feedback = { id: Number(b.dataset.site), until: performance.now() + 2600,
          message: result?.allowed ? names[b.dataset.train] + " · в очереди" : this.reason(result?.reason) };
        this.render();
      });
      el.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b || !el.contains(b)) return;
        if (b.dataset.archiveMove) options.moveToDock(Number(b.dataset.archiveMove));
        else if (b.dataset.injured)
          options.select(options.members().filter(root.SignalEngine.orders.wounded).map(u => u.id));
        else if (b.dataset.squadType)
          options.select(options.members().filter(u => u.kind === b.dataset.squadType).map(u => u.id));
        else if (b.dataset.rosterView) this.rosterView = b.dataset.rosterView;
        else if (b.dataset.careView) this.careView = this.careView === Number(b.dataset.careView) ? null : Number(b.dataset.careView);
        else if (b.dataset.care) options.care(b.dataset.care, Number(b.dataset.careId));
        else if (b.dataset.rosterPage) this.page += Number(b.dataset.rosterPage);
        else if (b.dataset.producerPage) this.producer += Number(b.dataset.producerPage);
        else if (b.dataset.member) {
          const id = Number(b.dataset.member), members = options.members();
          if (e.detail === 2 && !e.shiftKey && !e.ctrlKey && !e.metaKey) options.selectType(members.find((u) => u.id === id)?.kind, false);
          else if (e.ctrlKey || e.metaKey) {
            const kind = members.find((u) => u.id === id)?.kind;
            options.select(members.filter((u) => u.kind === kind).map((u) => u.id));
          } else options.select(e.shiftKey ? members.filter((u) => u.id !== id).map((u) => u.id) : [id]);
        } else if (b.dataset.cancelJob) {
          const result = options.buy("cancel", b.dataset.cancelJob);
          this.feedback = { id: Number(b.dataset.cancelJob.split(":")[0]), until: performance.now() + 2600,
            message: result?.allowed ? `Возвращено ${root.SignalEngine.development.matter.price({cost:-result.cost,matter:-result.matter})}` : this.reason(result?.reason) };
        }
        else if (b.dataset.purchase) options.buy(b.dataset.purchase, b.dataset.site);
        else if (b.dataset.inspect) options.inspect(Number(b.dataset.inspect));
        this.render();
      });
    }
    reason(code) {
      if (["capacity", "worker-limit"].includes(code) && this.options.reason?.(code)) return this.options.reason(code);
      return ({ funds: "Не хватает сплава", queue: "Очередь заполнена", capacity: "Не хватает снабжения",
        "worker-limit": "Лимит зондов: нужен узел снабжения", "scout-limit": "Лимит: 4 дозорных",
        "squad-full": "Лимит бойцов", "artillery-limit": "Лимит артиллерии",
        network: "Нужна сеть управления", command: "Нужен оперативный контур", relay: "Запустите узел связи" })[code]
        || this.options.reason?.(code) || "Заказ недоступен";
    }
    renderProduction(s, detail, buildings = []) {
      const el = this.options.production;
      if (!el) return;
      const E = root.SignalEngine, items = s.campaign ? E.development.items(s) : {},
        actions = SelectionPanel.recruits(detail?.kind, items),
        active = !!this.options.combat?.() && !!detail && !!s.campaign && (actions.length > 0 || buildings.length > 1);
      el.hidden = !active;
      document.body.classList.toggle("has-production", active);
      this.options.productionState?.(active);
      if (!active) { this.feedback = null; return; }
      const u = detail;
      if (this.feedback?.id !== u.id) this.feedback = null;
      const slots = u.jobs?.length || 0, full = slots === 3 && (actions.length > 2 || actions.includes("armored"));
      const cards = actions.map((a) => {
        const item = items[a], offer = E.supplyStatus(s, a, u.id),
          allowed = !u.build && offer.allowed,
          reason = u.build ? "Здание строится" : this.reason(offer.reason),
          label = `${names[a]} · ${E.development.matter.price(item)} · ${item.time} с · ${item.pop ? item.pop + " снабжения · " : ""}${roles[a]}${allowed ? "" : " · " + reason}`;
        return `<button class="production-card" data-key="train${u.id}-${a}" data-train="${a}" data-site="${u.id}" aria-disabled="${!allowed}" aria-label="${escape(label)}" title="${escape(label)}">${icon(a)}<strong>${cardName(a)}</strong><span class="production-cost">${alloyIcon}${item.cost}${item.matter ? `<em class="matter-cost"> ◇ ${item.matter}</em>` : ""}<small>${item.time} с</small></span><span class="production-lock"${full && offer.reason === "queue" ? " hidden" : ""}>${allowed ? ((actions.length > 2 && barracksRoles[a]) || roles[a]) : escape(reason)}</span></button>`;
      }).join("");
      const message = this.feedback && performance.now() < this.feedback.until ? this.feedback.message : "";
      const pager = buildings.length > 1 ? `<div class="production-pager"><button data-production-page="-1" aria-label="Предыдущее производство">‹</button><span>${buildings.indexOf(u) + 1}/${buildings.length}</span><button data-production-page="1" aria-label="Следующее производство">›</button></div>` : "";
      patch(el, `<div class="production-heading"><span title="${names[u.kind]} №${u.id}">${names[u.kind]}</span>${pager}<small title="Занято мест в очереди">${actions.length ? (full ? "Очередь заполнена · " : "") + slots + "/3" : ""}</small></div><div class="production-grid${actions.length > 2 ? " multi" : ""}">${cards || '<span class="production-empty">Это здание не выпускает войска</span>'}</div>${actions.length ? queue(s, u, true) : ""}<p class="production-feedback" role="status" aria-live="polite">${escape(message)}</p>`);
    }
    render(periodic = false) {
      const E = root.SignalEngine, s = this.options.state(), members = this.options.members(),
        key = members.map((u) => u.id).join(","), dock = this.el.closest(".command-dock");
      if (key !== this.membersKey) {
        this.size = null;
        if (members.length <= 1 || members.length >= this.memberIds.size || !members.every((u) => this.memberIds.has(u.id))) this.page = 0;
        this.producer = 0; this.rosterView = "auto"; this.membersKey = key; this.memberIds = new Set(members.map((u) => u.id));
      }
      const buildings = members.filter((u) => !E.C[u.kind].speed),
        single = members.length === 1 ? members[0] : null,
        detail = single || (buildings.length ? buildings[((this.producer % buildings.length) + buildings.length) % buildings.length] : !members.length ? E.hero(s) : null),
        showDetail = !!detail && (members.length <= 1 || this.rosterView === "building" || (this.rosterView === "auto" && buildings.length === members.length));
      this.renderProduction(s, detail, buildings);
      const orders = dock?.hasAttribute("data-plans"),
        squad = ["squad", "force"].includes(dock?.dataset.formation);
      const kinds = new Map();
      if (squad) for (const u of members) kinds.set(u.kind,(kinds.get(u.kind) || 0) + 1);
      const filters = kinds.size > 1;
      if (dock?.hasAttribute("data-mixed") !== filters) dock?.toggleAttribute("data-mixed",filters);
      if (!periodic || !this.size) {
        this.size = { width: this.el.clientWidth || dock?.clientWidth || 300, height: this.el.clientHeight || 136 };
      }
      const { width, height } = this.size, compact = width < 430,
        tabs = members.length > 1 && buildings.length,
        columns = Math.max(1, Math.min(16, Math.floor((width - 20) / 48))),
        // Reserve the page controls only when the full set will not fit.
        inset = orders ? (filters ? 58 : squad ? 32 : 10) : filters ? 61 : 34,
        fits = squad && Math.ceil(members.length / columns) * 48 + inset <= height,
        rows = Math.max(1, Math.min(3, Math.floor((height - (orders ? inset : squad ? inset + (fits ? 0 : 48) : tabs ? 60 : 46)) / 48))),
        size = columns * rows, pages = Math.max(1, Math.ceil(members.length / size));
      dock?.toggleAttribute("data-one-row", squad && members.length <= columns);
      this.page = Math.max(0, Math.min(pages - 1, this.page));
      const data = this.el.dataset, one = String(!!single || !members.length);
      if (data.single !== one) data.single = one;
      if (data.compact !== String(compact)) data.compact = String(compact);
      if (data.detail !== String(showDetail)) data.detail = String(showDetail);
      const health = (u) => Math.max(0, Math.min(100, Math.ceil(u.hp / E.C[u.kind].hp * 100))),
        hp = (u) => '<i class="roster-health" style="--health:' + health(u) + '%;--health-color:' + (health(u) > 55 ? 'var(--accent)' : health(u) > 25 ? 'var(--amber)' : 'var(--danger)') + '"></i>',
        labelled = members.length > 1 && members.length <= 5 && (squad ? width >= members.length * 111 + 22 : width >= Math.max(490, members.length * 164 + 24)),
        caption = u => !labelled ? "" : '<span class="roster-caption">' + names[u.kind] + '<small>' + Math.ceil(u.hp) + ' / ' + E.C[u.kind].hp + '</small></span>',
        cards = members.slice(this.page * size, (this.page + 1) * size).map((u) =>
          '<button class="roster-unit" data-key="u' + u.id + '" data-member="' + u.id + '" title="' + names[u.kind] + ' №' + u.id + ' · ' + Math.ceil(u.hp) + '/' + E.C[u.kind].hp + '\nНажать — выбрать · Shift — убрать · Ctrl — выбрать этот тип" aria-label="' + names[u.kind] + ' №' + u.id + ', прочность ' + Math.ceil(u.hp) + ' из ' + E.C[u.kind].hp + '">' + icon(u.kind) + caption(u) + hp(u) + (u.care ? '<small class="roster-badge">' + (u.care.garrison ? '◆' : '+') + '</small>' : u.jobs?.length ? '<small class="roster-badge">' + u.jobs.length + '</small>' : u.build ? '<small class="roster-badge">⌁</small>' : '') + '</button>').join("");
      const nav = tabs ? '<nav class="roster-switch" aria-label="Содержимое выделения"><button data-roster-view="members" aria-pressed="' + !showDetail + '">Состав <b>' + members.length + '</b></button><button data-roster-view="building" aria-pressed="' + showDetail + '">Здания <b>' + buildings.length + '</b></button></nav>' : '';
      let info = "";
      if (showDetail) {
        const u = detail, items = s.campaign ? E.development.items(s) : {}, building = !E.C[u.kind].speed,
          jobs = u.jobs || [], max = E.C[u.kind].hp, bunker = u.kind === "bunker",
          facility = E.support.enabled(s) && E.support.facility(u), care = facility && (bunker || this.careView === u.id),
          patients = facility ? E.support.occupants(s, u.id) : [];
        let head = '<div class="roster-detail-head">' + (building ? '<button class="roster-profile" data-inspect="' + u.id + '" aria-label="Развитие: ' + names[u.kind] + '" title="Открыть полное меню здания · тактическая пауза">' : '') + icon(u.kind) + '<div class="roster-identity"><strong>' + cardName(u.kind) + '</strong><span>' + Math.ceil(u.hp) + ' / ' + max + '</span>' + hp(u) + '</div>' + (building ? '</button>' : '');
        if (buildings.length > 1) head += '<div class="producer-pager"><button data-producer-page="-1" aria-label="Предыдущее выбранное здание">‹</button><small>' + (buildings.indexOf(u) + 1) + '/' + buildings.length + '</small><button data-producer-page="1" aria-label="Следующее выбранное здание">›</button></div>';
        head += '</div>';
        let body = "";
        if (u.kind === "carrier") body = archiveCard(s, u);
        else if (building && this.options.shop?.() && s.campaign) {
          const facts = profileFacts(s, u.kind, u);
          if (u.build) facts.unshift(["Построено", Math.floor(100 * (1 - u.build / items[u.kind].time)) + "%"]);
          else if (["base", "barracks", "outpost", "foundry", "arsenal"].includes(u.kind)) facts.unshift(["Очередь", jobs.length + " / 3"]);
          body = '<p class="roster-task">' + buildingRoles(items)[u.kind] + '</p>' + factList(facts);
        } else if (building) {
          body = '<div class="roster-section-heading"><strong>' + (care ? bunker ? 'Гарнизон' : 'Лечение' : u.build ? 'Строительство' : u.kind === 'logistics' ? 'Снабжение' : u.kind === 'condenser' ? 'Добыча' : 'Очередь') + '</strong>';
          if (facility && !bunker) body += '<button class="care-toggle" data-care-view="' + u.id + '" aria-pressed="' + care + '">' + (care ? '‹ Очередь' : 'Лечение ' + patients.length + '/4') + '</button>';
          else body += ' <span>' + (care ? patients.length + '/4' : u.build || ['logistics', 'condenser'].includes(u.kind) ? '' : jobs.length + '/3') + '</span>';
          body += '</div>';
          if (care) {
            body += '<div class="roster-queue care-slots">' + [0, 1, 2, 3].map((i) => {
              const v = bunker ? patients.find((v) => v.care.slot === i) : patients[i];
              return v ? '<button class="roster-unit" data-key="patient' + v.id + '" data-care="exit" data-care-id="' + v.id + '" aria-label="Вывести: ' + names[v.kind] + ' №' + v.id + '" title="' + names[v.kind] + ' · ' + Math.ceil(v.hp) + '/' + E.C[v.kind].hp + ' · ' + (v.care.exit ? 'Ожидает выхода' : !v.care.inside ? 'Идёт ко входу' : bunker ? 'В гарнизоне · дальность и обзор +25%' : 'Лечится · выход автоматически') + ' · нажмите для выхода">' + icon(v.kind) + hp(v) + '<small class="roster-badge">' + (v.care.inside ? bunker ? '◆' : '+' : '↗') + '</small></button>' : '<span class="roster-slot" aria-label="Свободное место">·</span>';
            }).join('') + '</div>';
            const h = E.hero(s);
            body += '<div class="care-actions"><button class="roster-inspect" data-care="admit" data-care-id="' + u.id + '" ' + ((!bunker && h.hp >= E.C.hero.hp) || h.care || patients.length >= 4 ? 'disabled' : '') + '>' + (bunker ? 'Занять героем' : 'Лечить героя') + '</button><button class="roster-inspect" data-care="evacuate" data-care-id="' + u.id + '" ' + (patients.length ? '' : 'disabled') + '>Вывести всех</button></div>';
          } else if (u.build) {
            const progress = Math.round((1 - u.build / (items[u.kind]?.time || u.build)) * 100);
            body += '<div class="roster-build"><span>' + progress + '%</span><progress value="' + progress + '" max="100"></progress><small>' + (u.construction?.builderId === null ? 'Ожидает строителя' : 'Зонд работает') + '</small></div>';
          } else if (u.kind === 'condenser') body += '<p class="roster-task">Тёмная материя · зонды ' + E.development.mineWorkers(s, E.development.mineFor(s, u)).length + '/2</p><button class="roster-job" data-purchase="staff-condenser" data-site="' + u.id + '" ' + (E.supplyStatus(s,'staff-condenser',u.id).allowed ? '' : 'disabled') + '>Назначить зондов</button>';
          else if (u.kind === 'logistics') body += '<p class="roster-task">+12 снабжения армии · +4 зонда</p><div class="roster-stats"><span>Армия<b>' + E.development.capacity(s) + '/120</b></span><span>Зонды<b>' + E.development.workerCapacity(s) + '/48</b></span></div>';
          else body += queue(s, u) + '<small class="roster-note">' + (jobs.length ? E.development.matter.enabled(s) ? 'Отмена до начала — 100% · после — 75%' : 'Нажмите на заказ для отмены · возврат 75%' : 'Новые заказы появятся здесь') + '</small>';
        } else {
          const stat = E.stats(s, u), task = fieldTask(s, u);
          const duty = u.kind === 'medic' && !u.care && (u.flash > 0 ? 'Оказывает помощь' :
            u.triage ? "Идёт к раненому" : !u.path.length && u.order?.followId === undefined ? "Ищет раненых рядом" : null);
          const guard = u.guard && !u.care && (u.guard.lift === 1 ? "Держит щит" :
            u.guard.watch ? "Поднимает щит" : null);
          const launcher = u.kind === "grenadier" && !u.care && (u.grenadeAim ? "Целится" : u.cool > 0 && !u.path.length ? "Перезаряжает" : null);
          const patrol = u.order?.post && (u.target ? "Перехватывает налётчика" : "Охраняет экстрактор");
          const route = u.waitAid ? "Ждёт места лечения" : !u.care && u.patrol ? "Патруль · точка " + (u.patrol.index + 1) + "/" + u.patrol.stops.length
            : !u.care && u.advance ? duty || launcher || (u.advance.hold > s.t ? "В бою на маршруте" : "Наступает")
            : u.workerTask?.automatic ? "Авторемонт" : null;
          body += '<p class="roster-task">' + (route || guard || duty || launcher || patrol || task) +
            (u.nextOrders ? ' · +' + u.nextOrders.length : u.autoCare ? ' · отход при 30%' : '') + '</p>';
          if (u.care) {
            const label = u.care.inside ? (u.care.garrison ? "Выйти из бункера" : "Выйти из экстрактора")
              : u.care.garrison ? "Отменить вход" : "Отменить лечение";
            if (!u.care.exit) body += '<button class="roster-inspect" data-care="exit" data-care-id="' + u.id + '">' + label + '</button>';
          } else if (u.kind === "drone") {
            body += '<div class="roster-stats"><span>Груз<b>' + u.cargo + '/4</b></span><span>Ремонт<b>+' + E.construction.service.rate + '/с</b></span></div>';
          } else if (u.kind === "scout") {
            const cells = n => (n / 40).toLocaleString("ru-RU", { maximumFractionDigits: 1 });
            body += '<div class="roster-stats"><span>Обзор<b>' + cells(E.sightRange(s, u)) + ' кл.</b></span><span>Скорость<b>' + cells(stat.speed) + ' кл./с</b></span></div>';
          } else if (u.guard) {
            const plate = E.support.plate;
            body += '<div class="roster-stats"><span>Спереди<b>' + Math.round(plate.reduction * 100) + '%</b></span><span>Сектор<b>' + Math.round(plate.halfAngle * 360 / Math.PI) + '°</b></span><span>Огонь<b>' + stat.range / 40 + ' кл.</b></span></div><small class="roster-note role-note">Щит задерживает пули. Фланги открыты. Ракеты и взрывы наносят полный урон.</small>';
          } else if (u.kind === "armored") {
            body += '<div class="roster-stats"><span>Скорость<b>' + (stat.speed / 40).toLocaleString("ru-RU", {maximumFractionDigits: 1}) + ' кл./с</b></span><span>Огонь<b>' + stat.range / 40 + ' кл.</b></span><span>От пуль<b>−' + E.development.lightArmor * 100 + '%</b></span></div><small class="roster-note role-note">Приказ на экстрактор — охрана и ремонт. Броня гасит пули дозорных и стражей.</small>';
          } else if (u.kind === "grenadier") {
            body += '<div class="roster-stats"><span>Урон<b>' + Math.round(stat.damage * (s.campaign.weapons ? 1.2 : 1)) + '</b></span><span>Радиус<b>' + E.GRENADE.radius / 40 + ' кл.</b></span><span>Огонь<b>' + stat.range / 40 + ' кл.</b></span></div><small class="roster-note role-note">Бьёт по отмеченному месту. Быстрый противник может выйти из круга.</small>';
          } else if (u.kind === "medic") {
            const care = E.support.fieldCare;
            body += '<div class="roster-stats"><span>Лечение<b>+' + care.amount + '</b></span><span>Интервал<b>' + care.interval.toLocaleString('ru-RU') + ' с</b></span><span>Дальность<b>' + care.range / 40 + ' кл.</b></span></div><small class="roster-note">Автоматически подходит к раненым и лечит пехоту и разведчика.</small>';
          }
          else body += '<div class="roster-stats"><span>Урон<b>' + (stat.damage || '—') + '</b></span><span>Дальность<b>' + (stat.range ? (stat.range / 40).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) : '—') + '</b></span><span>Обзор<b>' + (E.sightRange(s, u) / 40).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + '</b></span></div>';
        }
        info = '<aside class="roster-detail" data-kind="' + u.kind + '" data-key="detail' + u.id + '">' + head + '<div class="roster-detail-body">' + body + '</div></aside>';
      }
      const pager = pages > 1 ?
        '<button data-roster-page="-1" ' + (this.page ? '' : 'disabled') + ' aria-label="Предыдущая страница выделения">‹</button>' +
        '<span>' + (this.page + 1) + '/' + pages + '</span>' +
        '<button data-roster-page="1" ' + (this.page < pages - 1 ? '' : 'disabled') + ' aria-label="Следующая страница выделения">›</button>' : '';
      if (this.pages) {
        this.pages.hidden = !orders || !pager;
        patch(this.pages, orders ? pager : "");
      }
      const roster = '<div class="roster-list"><div class="roster-grid' + (labelled ? ' named-roster' : '') +
        '" style="--columns:' + (labelled ? members.length : columns) + '">' + cards + '</div>' +
        (orders ? '' : '<nav class="roster-pages" aria-label="Страницы выделения">' +
          (pager || '<span>' + members.length + ' в выделении</span><small>Нажать — выбрать · Shift — убрать</small>') +
          '</nav>') + '</div>';
      const group = squad ? squadLine(E, s, members, kinds) : "";
      patch(this.el, nav + (showDetail ? info : group + roster));
    }
  }
  SelectionPanel.icon = icon;
  SelectionPanel.patch = patch;
  SelectionPanel.buildingRoles = buildingRoles;
  SelectionPanel.profileFacts = profileFacts;
  SelectionPanel.factList = factList;
  SelectionPanel.recruits = (kind, items) => root.SignalEngine.development.recruitsFor(kind, items);
  SelectionPanel.queue = queue;
  SelectionPanel.unitName = (kind) => names[kind];
  SelectionPanel.cardName = cardName;
  root.SignalSelectionPanel = SelectionPanel;
})(window);
