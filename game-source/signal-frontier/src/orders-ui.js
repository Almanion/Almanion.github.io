/* Contextual command card shared by keyboard, mouse and touch. */
(function (root) {
  "use strict";
  // F2 and both army shortcuts select field troops. A reserved bunker
  // slot is already an assignment, even while its owner walks to the door.
  function fieldTroop(E, s, u) {
    return E.orders.army(u) && !u.care?.garrison && (u.kind !== "carrier" || s.east?.claimed);
  }
  // Keep the pad in sync with what the selection can do *now*. A soldier
  // is a patient, not the healer. Medics give field aid on their own.
  function context(E, s, units, groups, keys) {
    const Q = E.orders, fighters = units.filter(Q.army), workers = units.filter(u => u.kind === "drone"),
      patients = fighters.filter(Q.eligible), policy = patients.filter(u => u.autoCare).length,
      infirmary = E.support.enabled(s) && patients.length > 0 &&
        s.units.some(u => u.kind === "outpost" && E.support.facility(u)),
      hero = E.hero(s), probes = workers.length === units.length, ids = new Set(fighters.map(u => u.id));
    const hurt = infirmary ? patients.filter(Q.needsCare).length : 0;
    const free = keys.length - groups.size;
    let shared = false, subset = false, reusable = false;
    for (const list of groups.values()) {
      if (!list.some(id => ids.has(id))) continue;
      if (list.every(id => ids.has(id))) {
        reusable = true;
        if (list.length !== ids.size) subset = true;
      } else shared = true;
    }
    const split = fighters.length > 1 && (free >= 2 ||
      !!divide(new Map(groups), keys, Q.split(fighters)));
    const moving = units.some(u => u.nextOrders || u.patrol || u.advance || u.target || u.grenadeAim ||
      u.waitAid || u.care && !u.care.inside || u.order?.followId !== undefined || u.order?.post ||
      u.buildingId || u.eastRepair || (u.kind === "drone" ? u.work !== "idle" : u.path.length));
    return {
      probes, moving, split, hurt, policy, patients: patients.length,
      armed: fighters.some(u => E.C[u.kind].damage),
      undo: units.some(u => u.nextOrders || u.patrol?.stops.length > 2 && u.patrol.index < u.patrol.stops.length - 1),
      detach: (shared || subset) && (reusable || free > 0), merge: subset && !shared,
      follow: !workers.length && !!hero && hero.hp > 0 && !hero.care?.inside &&
        fighters.some(u => u.order?.followId !== hero.id || u.nextOrders),
      all: !workers.length && s.units.some(u => fieldTroop(E, s, u) && !ids.has(u.id)),
      auto: !!(infirmary || policy),
      repair: probes && E.support.enabled(s),
      repairing: probes && workers.some(u => !u.manualRepair) &&
        (workers.every(u => !u.manualRepair) || "mixed"),
      mine: workers.some(u => u.workerTask || u.buildingId || u.eastRepair),
      depth: Math.max(...units.map(Q.pending)),
    };
  }
  function create(E, $) {
    const Q = E.orders, page = $("squad-plans"),
      dock = $("command-dock"), actions = [
        ["advance", "С боем", "Держать строй, останавливаться для боя и продолжать путь", "T",
          "M4 11V5h6m4 0h6v6m0 3v5h-6m-4 0H4v-5M2 12h5m10 0h5M12 2v5m0 10v5", "M8 12l4-4 4 4-4 4z"],
        ["chain", "Маршрут", "Задать несколько точек по порядку. Повторное нажатие завершает маршрут", "Shift",
          "M8 18h8a4 4 0 0 0 0-8H8a2 2 0 0 1 0-4h5M2 15h6v6H2z", "M15 1l8 5-8 5z"],
        ["patrol", "Патруль", "Патрулировать от текущего места до указанной точки и обратно", "P",
          "M3 11V9l2-2h13m3 6v2l-2 2H6", "M15 2l7 5-7 5zm-6 10-7 5 7 5z"],
        ["undo", "Шаг назад", "Убрать последний отложенный приказ", "Z",
          "M4 9h11a6 6 0 0 1 0 12h-4M9 4 4 9l5 5"],
        ["stop", "Стоп", "Остановить отряд и очистить маршрут", "X",
          "M8 3h8l5 5v8l-5 5H8l-5-5V8z", "M8 8h8v8H8z"],
        ["split", "Пополам", "Разделить поровну по типам и прочности. Обе группы сохранятся", "V",
          "M12 21v-7L5 7m7 7 7-7", "M2 4h9l-9 9zm20 0h-9l9 9z"],
        ["detach", "Отделить", "Выделить в отдельную группу и убрать из остальных групп", "",
          "M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v7H3zM14 15h7v7h-7zM13 18h4m-2-2 2 2-2 2"],
        ["treat", "На лечение", "Отправить раненых в экстрактор с возвратом к заданию", "H",
          "M3 21 12 12M4 12h8v8", "M15 1h4v4h4v4h-4v4h-4V9h-4V5h4z"],
        ["auto", "Авто<wbr>отход", "При 30% прочности отойти в экстрактор, вылечиться и вернуться", "",
          "M12 3 3 6v5c0 5 5 9 9 11 4-2 9-6 9-11V6zM9 12h6m-3-3v6"],
        ["mine", "К добыче", "Вернуть занятые зонды к добыче с грузом", "",
          "M4 7 11 3l7 4v5m-14-5v9l6 4m-6-13 7 4 7-4m-7 4v4m3 2 3-3m-3 3 3 3m-3-3h7"],
        ["repair", "Авто<wbr>ремонт", "Свободные зонды ремонтируют соседние здания, оставляя 20 сплава", "",
          "M15 4a5 5 0 0 0-5 6L3 17v4h4l7-7a5 5 0 0 0 6-6l-4 3-3-3z"],
      ];
    page.innerHTML = actions.map(([name, label, title, key, path, solid]) =>
      '<button type="button" id="plan-' + name + '" data-plan="' + name + '" title="' + title +
      (key ? " · " + key : "") + '"' + (key && key !== "Shift" ? ' aria-keyshortcuts="' + key + '"' : "") + '>' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/>' +
      (solid ? '<path class="solid" d="' + solid + '"/>' : "") + '</svg>' +
      '<span>' + label + '</span><small></small>' + (key ? '<kbd>' + key + '</kbd>' : "") + '</button>'
    ).join("");
    const stop = $("plan-stop"), stopTitle = stop.title;
    const flags = { chain: false, patrol: false, advance: false, appendNext: false };
    function cancel() {
      flags.chain = flags.patrol = flags.advance = flags.appendNext = false;
    }
    function text(el, str) {
      if (el.textContent !== str) el.textContent = str;
    }
    function pressed(el, on) {
      const value = String(on);
      if (el.getAttribute("aria-pressed") !== value) el.setAttribute("aria-pressed", value);
    }
    function render(s, units, available, groups, keys) {
      const field = available && units.length > 0 && units.every(u => Q.army(u) || u.kind === "drone"),
        compact = field && dock.dataset.strip === "compact", visible = field && !compact,
        info = field && context(E, s, units, groups, keys),
        armed = visible && info.armed, quick = compact && info.armed,
        inlineUndo = visible && units.length === 1 && dock.dataset.strip === "open",
        undo = $("plan-undo"), advance = $("plan-advance");
      let changed = false;
      function flag(name, on) {
        if (dock.hasAttribute(name) === on) return;
        dock.toggleAttribute(name, on);
        changed = true;
      }
      function show(button, on) {
        if (button.hidden === !on) return;
        button.hidden = !on;
        changed = true;
      }
      flag("data-plans", visible);
      flag("data-assault", armed);
      flag("data-quick", quick);
      // A combat strip has room for one primary action beside Move. Reuse
      // the same button, pointer capture and shortcut as the full card.
      if (quick && advance.parentNode === page) $("order-move").after(advance);
      else if (!quick && advance.parentNode !== page) page.prepend(advance);
      if (visible && !inlineUndo) {
        if (undo.parentNode === page) { $("squad-tools").before(undo); changed = true; }
      } else if (undo.parentNode !== page) { page.append(undo); changed = true; }
      show(page, visible);
      show($("select-army"), !field || visible && info.all);
      show($("follow-scout"), visible && info.follow);
      show(undo, visible && info.undo);
      undo.disabled = undo.hidden;
      show(advance, armed || quick);
      if (!field) return changed;
      const set = (id, shown, detail = "", on = null) => {
        const button = $("plan-" + id);
        show(button, shown);
        if (!shown) return;
        if (on !== null) pressed(button, on);
        text(button.querySelector("small"), detail);
      };
      set("advance", info.armed, units.some(u => u.advance) ? "»" : "", flags.advance);
      if (!visible) return changed;
      const kind = info.probes ? "workers" : "troops";
      if (page.dataset.kind !== kind) page.dataset.kind = kind;
      set("chain", flags.chain || info.depth < Q.limit, info.depth ? "+" + info.depth : "", flags.chain);
      set("patrol", !info.probes, units.some(u => u.patrol) ? "↔" : "", flags.patrol);
      set("stop", info.moving);
      if (info.moving) {
        const title = info.probes ? "Остановить работу зондов и очистить маршрут · X" : stopTitle;
        if (stop.title !== title) stop.title = title;
      }
      set("split", info.split);
      set("detach", info.detach);
      if (info.detach) {
        const button = $("plan-detach"), title = info.merge
          ? "Объединить выделенных в одну группу" : "Отделить выделенных от остальных групп";
        const label = button.querySelector("span");
        if (label.textContent !== (info.merge ? "Объединить" : "Отделить"))
          label.innerHTML = info.merge ? "Объе<wbr>динить" : "Отделить";
        if (button.title !== title) button.title = title;
      }
      set("treat", info.hurt > 0, String(info.hurt));
      set("auto", info.auto, "30%", info.policy && info.policy < info.patients ? "mixed" : info.policy > 0);
      set("repair", info.repair, "", info.repairing);
      set("mine", info.mine);
      if (changed || !dock.dataset.actions) {
        // Count real controls only. The route undo lives outside the grid
        // except on the narrow, single-soldier combat card.
        let count = 2 + Number(info.follow) + Number(info.all);
        for (const button of page.children) if (!button.hidden) count++;
        dock.dataset.actions = count;
      }
      return changed;
    }
    return { flags, cancel, render };
  }
  // Choose both slots before committing anything. Existing unrelated groups
  // are not overwritten. Repeating a split reuses the same two slots.
  function divide(groups, keys, sides) {
    const exact = (ids) => {
      const set = new Set(ids);
      return keys.find((n) => groups.get(n)?.length === ids.length && groups.get(n).every((id) => set.has(id)));
    };
    const used = new Set(), reserved = sides.map(exact),
      whole = exact(sides.flat()), slots = [];
    for (let i = 0; i < sides.length; i++) {
      const n = reserved[i] ?? (whole !== undefined && !used.has(whole) ? whole : undefined) ??
        keys.find((k) => !groups.has(k) && !used.has(k));
      if (n === undefined) return null;
      used.add(n);
      slots.push(n);
    }
    slots.forEach((n, i) => groups.set(n, sides[i]));
    return slots;
  }
  function detach(groups, keys, ids) {
    const selected = new Set(ids);
    const slot = keys.find((n) => groups.has(n) && groups.get(n).every((id) => selected.has(id))) ??
      keys.find((n) => !groups.has(n));
    if (slot === undefined) return null;
    for (const [n, list] of groups) {
      const keep = list.filter((id) => !selected.has(id));
      if (keep.length) groups.set(n, keep);
      else groups.delete(n);
    }
    groups.set(slot, ids);
    return slot;
  }
  const api = { create, context, fieldTroop, divide, detach };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SignalOrdersUI = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
