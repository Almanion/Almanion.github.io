(async function () {
  "use strict";
  // Keep the inline vector symbols until the small pixel atlas has loaded.
  // This request does not block the menu or the graphics fallback.
  const glyphAtlas = new Image();
  glyphAtlas.onload = () => document.documentElement.classList.add("hud-art");
  glyphAtlas.src = "assets/interface/commands.png?v=0.47.0";
  if(window.SignalGraphics)await window.SignalGraphics.ready;
  const E = window.SignalEngine,
    $ = (id) => document.getElementById(id),
    canvas = $("field"),
    view = window.SignalGraphics ? window.SignalGraphics.create(canvas) : new SignalView(canvas),
    miniCanvas = $("minimap-canvas"),
    minimap = new SignalMiniMap.MiniMap(miniCanvas),
    KEY = "signal-frontier-v1",
    coarse = matchMedia("(pointer:coarse)"),
    motionPref = matchMedia("(prefers-reduced-motion:reduce)"),
    mission = new URLSearchParams(location.search).get("mission"),
    defaultProfile = mission==="east"?"frontier-10":mission==="west"?"frontier-9":E.front.profile,
    plans = SignalOrdersUI.create(E, $), plan = plans.flags,
    journal = window.SignalFieldTasks.create(chooseFieldTask);
  let state = E.make(defaultProfile, { resources: 2, arc: true, tactics: 1 }),
    mode = "menu",
    group = 1,
    selected = [],
    selectionVisible = false,
    orderDrag = null,
    orderMode = false,
    selectedBuilding = null,
    placement = null,
    mapArea = null,
    aim = { x: 700, y: 650 },
    mousePoint = null,
    firePointer = null,
    pendingShot = null,
    saved = null,
    settings = { volume: 40, reduced: motionPref.matches, assist: true, leftHand: false, travel: 38 },
    lastMode = "playing",
    dialogTrigger = null,
    saveAvailable = true,
    noticeUntil = 0,
    lastSaved = 0,
    lastUI = 0,
    lastFrame = performance.now(),
    lastDraw = lastFrame,
    nextDraw = lastFrame,
    renderDirty = true,
    tacticalScene = null,
    noticeTimer = 0,
    acc = 0,
    phase = -1,
    resultShown = false;
  let foldedOffer = null, lastArmyKey = -Infinity, combatDetails = false;
  let keepOrdersOpen = false;
  let pendingDash = null;
  let combatFocus = null,
    miniDrag = null,
    miniRect = null;
  const mapPointers = new Map();
  const controlGroups = new Map(), groupKeys = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
  let dockTab = "shop", selectionPanel, factory, mobileDockView = "selection", productionContext = null, keyboardShop = false;
  const actionPointers = new Map();
  let edge = null,
    pinch = null,
    buildingPress = null,
    rallyBuilding = null;
  const siteLocks = {},
    keys = new Set(),
    input = { dash: false, reload: false, interact: false },
    moveStick = { x: 0, y: 0, id: null },
    aimStick = { x: 1, y: 0, id: null, active: false };
  let localStore = null,
    storageConflict = false,
    account = null;
  try {
    localStore = new SignalLocalStore(localStorage, KEY);
    const raw = localStore.baseline;
    if (raw && raw.length <= 2000000) {
      const data = JSON.parse(raw);
      saved = E.restore(data.save);
      if (data.settings) {
        if (Number.isFinite(data.settings.volume))
          settings.volume = E.clamp(data.settings.volume, 0, 100);
        if (typeof data.settings.reduced === "boolean")
          settings.reduced = data.settings.reduced;
        for (const key of ["minimapFold", "assist", "leftHand"])
          if (typeof data.settings[key] === "boolean") settings[key] = data.settings[key];
        if ([30, 38, 42].includes(data.settings.travel)) settings.travel = data.settings.travel;
        if (
          data.settings.controlGroups &&
          typeof data.settings.controlGroups === "object"
        )
          for (const [key, ids] of Object.entries(data.settings.controlGroups))
            if (/^[0-9]$/.test(key) && Array.isArray(ids))
              controlGroups.set(
                Number(key),
                [...new Set(ids.filter((id) => Number.isSafeInteger(id) && id > 0))].slice(0, 512),
              );
      }
    }
  } catch (_) {
    saveAvailable = false;
  }
  const sound = new SignalAudio({ volume: () => settings.volume });
  function persist() {
    try {
      settings.controlGroups = Object.fromEntries(controlGroups);
      if (!localStore) localStore = new SignalLocalStore(localStorage, KEY);
      if (!localStore.write({ settings, save: saved })) {
        if (!storageConflict) {
          storageConflict = true;
          queueMicrotask(showStorageConflict);
        }
        return;
      }
      saveAvailable = true;
    } catch (_) {
      if (saveAvailable)
        notice("Не удалось сохранить прогресс на этом устройстве");
      saveAvailable = false;
    }
  }
  function save() {
    if (mode !== "menu") saved = E.snapshot(state);
    persist();
    if (saveAvailable && !storageConflict) {
      account?.localChanged();
      if (mode !== "playing") account?.changed();
    }
  }
  function showStorageConflict() {
    storageConflict = true;
    if (mode !== "menu") setMode("tactical");
    openDialog("storage");
  }
  addEventListener("storage", (e) => {
    if (e.key === KEY && localStore?.stale()) showStorageConflict();
  });
  function loadOperation(text) {
    const next = E.restore(JSON.parse(text));
    if (!next) throw Error("Не удалось прочитать сохранение.");
    if (placement) cancelPlacement();
    saved = next;
    state = E.restore(next);
    // Object ids are local to an operation, so another save cannot inherit them.
    controlGroups.clear();
    settings.controlGroups = {};
    development.reset();
    resultShown = false;
    phase = -1;
    group = 1;
    resetInput();
    selected = [];
    selectedBuilding = null;
    selectionVisible = false;
    view.reset(state);
    minimap.reset();
    persist();
    updateHome();
    updateUI();
  }
  function notice(text, announceOnly = false) {
    $("notice").textContent = text;
    $("notice").classList.toggle("visible", !announceOnly);
    clearTimeout(noticeTimer);
    if (announceOnly) { noticeUntil = 0; return; }
    noticeUntil = performance.now() + 4200;
    noticeTimer = setTimeout(
      () => $("notice").classList.remove("visible"),
      4200,
    );
  }
  function resetInput() {
    pendingDash = null;
    cancelPointing();
    lastNumber = groupTouch = heldNumber = null;
    touchOrders.cancel();
    for (const p of mapPointers.values()) restorePlot(p);
    cancelMiniGesture();
    closeMiniLegend();
    keys.clear();
    cancelSelection();
    firePointer = pendingShot = null;
    buildingPress = null;
    for (const id of mapPointers.keys())
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    mapPointers.clear();
    edge = pinch = null;
    input.dash = input.reload = input.interact = false;
    clearStick(moveStick, $("move-stick"));
    clearStick(aimStick, $("aim-stick"));
    for (const [pointer, button] of actionPointers) {
      button.classList.remove("pressed");
      if (button.hasPointerCapture(pointer))
        button.releasePointerCapture(pointer);
    }
    actionPointers.clear();
  }
  function setMode(next) {
    if(next!=="tactical" && !(next==="paused" && mode==="tactical")) {
      $("return-deck").hidden = true;
      foldedOffer = null;
    }
    if (placement && next !== "tactical") cancelPlacement();
    if (
      mode === "playing" &&
      next === "tactical" &&
      E.hasRelief(E.map(state).id)
    ) {
      view.tactical = {
        overview: false,
        x: view.camera.x,
        y: view.camera.y,
        zoom: view.camera.scale,
      };
    }
    resetInput();
    combatFocus = null;
    view.resetInterpolation?.();
    if (next === "tactical" && mode !== "paused") {
      // F2 or an explicitly opened squad should stay one tap away from its orders.
      const troops = mode === "playing" && dockTab === "selection" ? selectedUnits() : [];
      if (!troops.length || (!troops.every(inArmy) && !factory?.active)) dockTab = "shop";
    }
    if (mode !== "paused" && next !== "paused") combatDetails = keepOrdersOpen = false;
    mode = next;
    lastArmyKey = -Infinity;
    document.body.dataset.mode = mode;
    $("home").hidden = mode !== "menu";
    $("hud").hidden = mode === "menu";
    $("command-dock").hidden = !dockVisible();
    $("minimap-panel").hidden = !["playing", "tactical"].includes(mode);
    $("map-tools").hidden = !["playing", "tactical"].includes(mode);
    $("tactical").setAttribute("aria-pressed", String(mode === "tactical"));
    $("tactical").querySelector("span").textContent =
      mode === "tactical" ? "В бой" : "Приказы";
    sound.update(E.observe(state), mode, settings.volume);
    if (mode === "playing") sound.start();
    else if (mode !== "tactical") sound.stop();
    acc = 0;
    updateUI();
    measureMapArea();
  }
  function measureMapArea() {
    if (!["playing", "tactical"].includes(mode)) {
      miniRect = null;
      return;
    }
    layoutMiniMap();
    const panel = (placement ? $("placement-panel") : !$("return-deck").hidden ? $("return-deck") : $("command-dock")).getBoundingClientRect(),
      topbar = document.querySelector(".topbar").getBoundingClientRect(),
      objective = document.querySelector(".objective").getBoundingClientRect(),
      headerBottom = Math.max(topbar.bottom, objective.bottom);
    const obstructions = [panel.top];
    if (!placement && $("return-deck").hidden) {
      if (!$("control-groups").hidden) obstructions.push($("control-groups").getBoundingClientRect().top);
      if (mode === "playing") obstructions.push($("combat-vitals").getBoundingClientRect().top);
    }
    const next = {
      x: coarse.matches ? Math.max(14, $("minimap-panel").getBoundingClientRect().left) : 14,
      y: headerBottom + 12,
      right: coarse.matches ? Math.min(innerWidth - 14, topbar.right) : innerWidth - 14,
      bottom: Math.min(...obstructions) - 12,
    };
    if (JSON.stringify(next) !== JSON.stringify(mapArea)) renderDirty = true;
    mapArea = next;
  }
  let mapMeasureFrame = 0;
  const mapLayout = new ResizeObserver(() => {
    // Read geometry after the browser finishes this layout notification batch.
    cancelAnimationFrame(mapMeasureFrame);
    mapMeasureFrame = requestAnimationFrame(measureMapArea);
  });
  for (const el of [
    $("command-dock"),
    $("control-groups"),
    $("combat-vitals"),
    $("map-tools"),
    document.querySelector(".objective"),
  ])
    mapLayout.observe(el);
  mapLayout.observe($("dialog"));
  mapLayout.observe($("placement-panel"));
  mapLayout.observe($("minimap-panel"));
  mapLayout.observe(miniCanvas);
  function missionName(operation) {
    if (operation?.front) return "Дальний рубеж";
    return operation?.campaign?.id === "frontier-10" ? "Доставка архива" : "Пепельный узел";
  }
  function updateHome() {
    const active = saved?.status === "playing";
    $("continue").hidden = !active;
    $("continue").toggleAttribute("data-front", Boolean(active && saved.front));
    $("new-operation-label").textContent = active ? "Новая операция" : "Операции";
    $("continue-detail").textContent = active ? missionName(saved) + (saved.front?" · "+(saved.front.stage+1)+"/5":"") + " · " + formatTime(saved.t) : "";
    $("new-game").hidden = !active;
    $("start").hidden = active;
    const preferred = $(defaultProfile===E.front.profile ? "start-front" : defaultProfile === "frontier-10" ? "start-east" : active ? "new-game" : "start");
    const list = preferred.parentElement;
    if (list.firstElementChild !== preferred) list.prepend(preferred);
    for (const button of list.children) button.classList.toggle("primary", !active && button === preferred);
    if(mode==="menu"&&view.preloadTerrain)
      view.preloadTerrain(saved?.status==="playing" ? E.map(saved).id :
        defaultProfile===E.front.profile ? E.front.id : defaultProfile==="frontier-9" ? E.arc.id : "districts-east");
  }
  let consoleStyles, consoleReady = false, launching = false;
  function loadConsoleStyles() {
    if (consoleStyles) return consoleStyles;
    const base = new URL($("signal-style").href);
    // Start both requests together. Link order preserves the CSS cascade
    // regardless of which response arrives first.
    const links = ["console", "commands"].map(name => {
      const link = document.createElement("link"), url = new URL(name + ".css", base);
      url.search = base.search;
      link.id = "signal-" + name + "-style";
      link.rel = "stylesheet";
      link.href = url.href;
      return link;
    });
    consoleStyles = new Promise((resolve, reject) => {
      let pending = links.length;
      const cleanup = () => {
        clearTimeout(timer);
        for (const link of links) link.onload = link.onerror = null;
      };
      const fail = () => {
        cleanup();
        for (const link of links) link.remove();
        consoleStyles = null;
        reject(Error("Командная панель не загрузилась. Повтори запуск."));
      };
      const timer = setTimeout(fail, 15000);
      for (const link of links) {
        link.onerror = fail;
        link.onload = () => {
          if (--pending) return;
          cleanup();
          consoleReady = true;
          resolve();
        };
      }
      document.head.append(...links);
    });
    return consoleStyles;
  }
  async function begin(resume = false, profile = defaultProfile) {
    if (launching || storageConflict) return false;
    if (!consoleReady) {
      launching = true;
      const status = $("operation-loading");
      status.textContent = "Готовим командную панель…";
      status.hidden = false;
      sound.start();
      try {
        await loadConsoleStyles();
      } catch (error) {
        status.textContent = error.message;
        return false;
      } finally {
        launching = false;
      }
      status.hidden = true;
      if (storageConflict) return false;
    }
    minimap.reset();
    if (!resume) {
      controlGroups.clear();
      settings.controlGroups = {};
    }
    state = resume && saved ? E.restore(saved) : E.make(profile, { resources: 2, arc: true, tactics: 1 });
    if (!state) state = E.make(profile, { resources: 2, arc: true, tactics: 1 });
    view.preloadTerrain?.(E.map(state).id);
    journal.reset(state);
    development.reset();
    dockTab = "shop";
    group = 1;
    selected = [];
    selectedBuilding = null;
    selectionVisible = false;
    phase = -1;
    resultShown = false;
    aim = { x: E.hero(state).x + 280, y: E.hero(state).y - 80 };
    mousePoint = null;
    view.reset(state);
    view.camera.x = E.hero(state).x;
    view.camera.y =
      E.hero(state).y -
      E.elevation(E.hero(state).x, E.hero(state).y, E.map(state));
    view.camera.scale = 0.7;
    if ($("dialog").open) $("dialog").close();
    sound.start();
    setMode(resume ? "playing" : "tactical");
    if (!resume && (state.arc || state.front)) frameLanding();
    save();
    return true;
  }
  function frameLanding() {
    // Measure after the command dock is laid out. On short screens keep the
    // scout and the landing pad usable. Taller views also fit the first rescue.
    const height = mapArea.bottom - mapArea.y, compact = height < 285;
    const base = E.living(state, "base"), scout = E.hero(state);
    const last = compact || state.front ? base : E.arc.capsule;
    const top = scout.y - E.elevation(scout.x, scout.y, state);
    const bottom = last.y - E.elevation(last.x, last.y, state);
    const maxZoom = innerWidth < 600 ? .78 : .95;
    const camera = view.tactical;
    camera.zoom = E.clamp(height / ((bottom - top) * .73 + (compact ? 124 : 96)), .31, maxZoom);
    camera.x = innerWidth < 600 ? base.x : scout.x + E.clamp((innerWidth - 860) * .28, 0, 205);
    camera.y = (top + bottom) / 2 + (compact ? 20 : -15);
    if (height < 80 && innerWidth > innerHeight) {
      // The clear strip between the flag and resource meters extends above
      // the rest of the map on the smallest landscape screens.
      const flag = $("field-journal").getBoundingClientRect();
      const meters = document.querySelector(".field-economy").getBoundingClientRect();
      if (meters.left - flag.right > 86) {
        camera.x = scout.x + (innerWidth - flag.right - meters.left) / (2 * camera.zoom);
        camera.y += 39;
      }
    }
  }
  function toggleTactical() {
    if (!["playing", "tactical"].includes(mode)) return;
    setMode(mode === "playing" ? "tactical" : "playing");
    save();
  }
  function chooseFieldTask(key, inspect) {
    if (storageConflict || view.lost) return;
    if (inspect) {
      lastMode = "tactical";
      $("return-deck").hidden = innerWidth>=760 && innerHeight>=640;
    }
    closeDialog();
    if (!inspect) return;
    measureMapArea();
    // A previous, already settled camera can still be on screen between
    // closing the journal and the first frame of the new transition.
    view.cameraSettled=false;
    renderDirty=true;
    const points = state.front ? [key || E.objective(state).target] : key ? E.arc.points(state,key) : [E.observe(state).observationTask.target].filter(Boolean);
    if (!points.length) { view.tactical.overview=true; return; }
    // Include the scout as a reference when a signal is beyond explored ground.
    // The points array may be part of the immutable world definition.
    const markers=state.front || points.every(p=>E.explored(state,0,p)) ? points : [...points,E.hero(state)];
    const xs=markers.map(p=>p.x), ys=markers.map(p=>p.y-E.elevation(p.x,p.y,state));
    const l=Math.min(...xs), r=Math.max(...xs), top=Math.min(...ys), bottom=Math.max(...ys);
    const zoom=E.clamp(Math.min((mapArea.right-mapArea.x-50)/(r-l+200),
      (mapArea.bottom-mapArea.y-70)/((bottom-top+180)*.73)),state.front ? .33:.04,state.front ? .7:.97);
    view.tactical={x:(l+r)*.5,y:(top+bottom)*.5-16/zoom,zoom,overview:false};
    if (state.front && key?.marker) view.tactical.signal={x:key.x,y:key.y,name:key.marker};
  }
  function collapseDeck(fromKeyboard) {
    if(mode!=="tactical" || placement || $("command-dock").hidden) return;
    cancelMapGesture();
    foldedOffer = development.inspected;
    $("return-deck").hidden = false;
    $("command-dock").hidden = true;
    measureMapArea();
    if(fromKeyboard) $("return-deck").focus({preventScroll:true});
  }
  function returnDeck(fromKeyboard = false) {
    if($("return-deck").hidden)return;
    $("return-deck").hidden=true;
    $("command-dock").hidden=false;
    updateUI();
    if (foldedOffer && development.shopVisible && development.offers.has(foldedOffer))
      development.inspect(foldedOffer);
    foldedOffer = null;
    measureMapArea();
    if (fromKeyboard) {
      const opener = $("collapse-deck");
      (opener.offsetWidth ? opener : $("dock-shop")).focus({preventScroll:true});
    }
  }
  // A held number is the touch equivalent of Shift + digit. Scrolling the
  // group strip or cancelling a touch must never change the selection.
  const numbers = $("control-groups");
  let groupTouch = null, heldNumber = null, lastNumber = null;
  numbers.addEventListener("pointerdown", (e) => {
    heldNumber = null;
    const slot = e.target.closest("[data-control-group]");
    if (slot && e.pointerType === "touch")
      groupTouch = { id: e.pointerId, slot, x: e.clientX, y: e.clientY, time: performance.now() };
  });
  numbers.addEventListener("pointermove", (e) => {
    if (groupTouch?.id === e.pointerId && Math.hypot(groupTouch.x - e.clientX, groupTouch.y - e.clientY) > 10)
      groupTouch = null;
  });
  numbers.addEventListener("pointerup", (e) => {
    const press = groupTouch;
    groupTouch = null;
    if (press?.id !== e.pointerId || performance.now() - press.time < 420) return;
    heldNumber = press.slot;
    recallGroup(Number(press.slot.dataset.controlGroup), true);
  });
  numbers.addEventListener("pointercancel", () => { groupTouch = null; });
  numbers.addEventListener("contextmenu", (e) => e.preventDefault());
  numbers.addEventListener("click", (e) => {
    const button = e.target.closest("[data-control-group]");
    if (button && button !== heldNumber) recallGroup(Number(button.dataset.controlGroup), e.shiftKey);
    heldNumber = null;
  });
  const inArmy = (u) => u.group === 1 || u.group === 2;
  function selectable(u) {
    return !u.team && !(u.kind==='carrier'&&!state.east?.claimed) && u.hp > 0 &&
      (inArmy(u) || u.kind === "drone" ||
        ["base", "outpost", "barracks", "foundry", "arsenal", "bunker", "logistics", "condenser"].includes(u.kind));
  }
  function groupMatches(ids, selection) {
    return ids?.length === selection.size && ids.every(id => selection.has(id));
  }
  function refreshControlGroups(members) {
    const live = new Map();
    if (controlGroups.size)
      for (const u of state.units) if (selectable(u)) live.set(u.id, u);
    const selectedIds = new Set(members.map((u) => u.id)),
      el = $("control-groups");
    if (mode !== "menu") {
      let changed = false;
      for (const [n, ids] of controlGroups) {
        const alive = ids.filter((id) => live.has(id));
        if (alive.length !== ids.length) changed = true;
        if (alive.length) controlGroups.set(n, alive);
        else { controlGroups.delete(n); changed = true; }
      }
      if (changed) settings.controlGroups = Object.fromEntries(controlGroups);
    }
    const buttons = new Map([...el.children].map((b) => [Number(b.dataset.controlGroup), b]));
    let index = 0, pinned;
    for (const n of groupKeys) {
      const ids = controlGroups.get(n);
      if (!ids?.length) { buttons.get(n)?.remove(); continue; }
      let button = buttons.get(n);
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.dataset.controlGroup = n;
        button.innerHTML = `<kbd>${n}</kbd><small aria-hidden="true"></small>`;
        button.setAttribute("aria-keyshortcuts", String(n));
      }
      if (el.children[index] !== button) el.insertBefore(button, el.children[index] || null);
      index++;
      const count = button.querySelector("small"),
        active = groupMatches(ids, selectedIds),
        buildings = ids.filter((id) => !E.C[live.get(id)?.kind]?.speed).length,
        label = `Группа ${n} · объектов: ${ids.length} · войск: ${ids.length - buildings} · зданий: ${buildings}`;
      if (active) pinned ??= n;
      if (count.textContent !== String(ids.length)) count.textContent = ids.length;
      if (button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
      if (button.getAttribute("aria-pressed") !== String(active)) button.setAttribute("aria-pressed", String(active));
      const title = `${label}. ${n} — выбрать · дважды — на карте · Shift + ${n} — добавить к выделению · Ctrl + ${n} — заменить группу`;
      if (button.title !== title) button.title = title;
    }
    el.hidden = !controlGroups.size || !["playing", "tactical"].includes(mode) || !!placement || $("dialog").open;
    if (mode === "tactical" && members.length) {
      const pin = $("pin-group"), active = pinned !== undefined,
        label = active ? "Открепить" : "Закрепить",
        title = active ? "Открепить группу " + pinned : "Закрепить группу";
      pin.hidden = !active && controlGroups.size >= groupKeys.length;
      if (pin.title !== title) {
        pin.title = title;
        pin.setAttribute("aria-label", title);
        pin.setAttribute("aria-pressed", String(active));
        pin.querySelector("text").textContent = pinned ?? "";
        pin.querySelector("span").textContent = label;
      }
    }
    if (document.body.classList.contains("has-control-groups") !== !el.hidden) {
      document.body.classList.toggle("has-control-groups", !el.hidden);
      measureMapArea();
    }
  }
  $("pin-group").onclick = () => {
    if (mode !== "tactical" || placement || orderMode || rallyBuilding) return;
    const selection = new Set(selectedUnits().map(u => u.id));
    if (!selection.size) return;
    // Share the keyboard slots. Never overwrite another squad on a phone.
    const pinned = groupKeys.find(n => groupMatches(controlGroups.get(n), selection));
    if (pinned !== undefined) return assignGroup(pinned, false, []);
    const free = groupKeys.find(n => !controlGroups.has(n));
    if (free === undefined) return notice("Все 10 групп заняты. Выберите группу и открепите её.");
    assignGroup(free, false, [...selection]);
    $("control-groups").querySelector('[data-control-group="' + free + '"]')
      ?.scrollIntoView({ block:"nearest", inline:"nearest" });
  };
  function assignGroup(n, add, ids = selectedUnits().map(u => u.id)) {
    const before = controlGroups.get(n) || [];
    if (!ids.length && add) return;
    if (ids.length) controlGroups.set(n, [...new Set([...(add ? before : []), ...ids])]);
    else controlGroups.delete(n);
    settings.controlGroups = Object.fromEntries(controlGroups);
    save();
    refreshSelection();
    notice(ids.length ? `Группа ${n} сохранена · объектов: ${controlGroups.get(n).length}` : `Группа ${n} очищена`);
  }
  function recallGroup(n, add) {
    const ids = controlGroups.get(n);
    if (!ids) return;
    cancelMapGesture();
    const now = performance.now(), frame = !add && mode === "tactical" &&
      lastNumber?.n === n && now - lastNumber.time < 430 && groupMatches(ids, new Set(selected));
    if (coarse.matches && !add && ids.every(id => state.units.some(u => u.id === id && inArmy(u))))
      mobileDockView = dockTab = "selection";
    selectHits(ids, add);
    lastNumber = add || frame ? null : { n, time: now };
    if (frame) frameSelection();
  }
  // A hidden targeting cursor must never intercept the next map click.
  // Leave orders that have already been sent to the units untouched.
  function cancelPointing() {
    plans.cancel();
    orderMode = false;
    rallyBuilding = null;
  }
  function showOrders() {
    if (!selectedUnits().some((u) => inArmy(u) || u.kind === "drone")) return;
    cancelMapGesture();
    returnDeck();
    cancelPointing();
    combatDetails = true;
    keepOrdersOpen = mode === "playing" && coarse.matches;
    keyboardShop = false;
    mobileDockView = dockTab = "selection";
    refreshSelection();
    measureMapArea();
  }
  function organize(action, units) {
    const army = units.filter(inArmy), ids = army.map((u) => u.id);
    if (!army.length || (action === "split" && army.length < 2)) return;
    let message, pick;
    if (action === "split") {
      const sides = E.orders.split(army), slots = SignalOrdersUI.divide(controlGroups, groupKeys, sides);
      if (!slots) return notice("Нужны два места для групп. Открепите лишние группы.");
      message = "Группа " + slots[0] + " · " + sides[0].length + "   /   Группа " + slots[1] + " · " + sides[1].length;
      pick = slots[0];
    } else {
      pick = SignalOrdersUI.detach(controlGroups, groupKeys, ids);
      if (pick === null) return notice("Нет свободного номера. Открепите лишнюю группу.");
      message = "Отдельная группа " + pick + " · бойцов " + ids.length;
    }
    settings.controlGroups = Object.fromEntries(controlGroups);
    mobileDockView = dockTab = "selection";
    selectHits(controlGroups.get(pick), false);
    numbers.querySelector('[data-control-group="' + pick + '"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    notice(message);
    save();
  }
  function planAction(action, shift = false) {
    if (placement || storageConflict || $("dialog").open || !["playing", "tactical"].includes(mode)) return;
    const units = selectedUnits(), ids = units.map((u) => u.id);
    if (!units.length || !units.every((u) => inArmy(u) || u.kind === "drone")) return;
    if (action === "page") return showOrders();
    cancelMapGesture();
    if (action === "split" || action === "detach") return organize(action, units);
    if (action === "chain" || action === "patrol" || action === "advance") {
      if (action === "patrol" && !units.some(inArmy)) return;
      if (action === "advance" && !units.some((u) => inArmy(u) && E.C[u.kind].damage))
        return notice("Для наступления выберите бойцов с оружием");
      if (action === "chain") {
        plan.chain = !plan.chain;
        if (!plan.chain) cancelPointing();
      } else {
        const wasOn = plan[action];
        plan.patrol = plan.advance = false;
        plan[action] = !wasOn;
        plan.appendNext = !wasOn && shift;
      }
      orderMode = plan.chain || plan.patrol || plan.advance;
      rallyBuilding = null;
      refreshSelection();
      return;
    }
    let message;
    if (action === "undo") {
      if (!E.orders.undo(state, ids)) return notice("В очереди нет следующего шага");
      message = "Последний шаг убран";
    } else if (action === "stop") {
      cancelPointing();
      E.orders.stop(state, ids);
      message = "Стоп · маршрут очищен";
    } else if (action === "auto") {
      const ready = state.units.some(u => u.kind === "outpost" && E.support.facility(u)),
        enabled = ready && units.some(u => E.orders.eligible(u) && !u.autoCare);
      if (!E.orders.setAutoCare(state, ids, enabled)) return;
      message = enabled ? "При 30% прочности бойцы уйдут в экстрактор и вернутся" : "Автоотход выключен";
    } else if (action === "mine") {
      const workers = units.filter(u => u.kind === "drone" && (u.workerTask || u.buildingId || u.eastRepair));
      if (!workers.length) return;
      for (const u of workers) E.construction.resumeWorker(state, u);
      message = "К добыче · груз сохранён";
    } else if (action === "repair") {
      const enabled = units.some((u) => u.manualRepair);
      if (!E.construction.setAutoRepair(state, ids, enabled)) return;
      message = enabled ? "Авторемонт · 1 сплава за 8 прочности · в запасе останется 20" : "Авторемонт отключён";
    } else if (action === "treat") {
      const result = E.orders.treat(state, ids, shift || plan.chain);
      if (!result.allowed) return notice(({
        "no-infirmary": "Для лечения нужен готовый экстрактор",
        "queue-full": "Очередь заполнена · до " + E.orders.limit + " приказов",
        "no-route": "Нет пути к свободному экстрактору",
      })[result.reason] || "Нет раненых для отправки на лечение");
      message = result.queued ? "В очередь на лечение · " + result.count
        : !result.count ? "Ждут места в экстракторе · " + result.waiting
        : "На лечение в экстрактор · " + result.count + (result.waiting ? "   Ждут места · " + result.waiting : "");
    } else return;
    view.add(E.knownEvents(state), settings.reduced);
    state.events = [];
    save();
    refreshSelection();
    // The patient card already shows the trip and its cancel button.
    // Keep the live announcement without covering the touch controls.
    const inCard = action === "treat" && coarse.matches && units.length === 1 && !!units[0].care &&
      !orderMode && $("command-dock").hasAttribute("data-plans");
    notice(message, inCard);
  }
  $("command-dock").addEventListener("click", (e) => {
    const button = e.target.closest("[data-plan]");
    if (button && !button.hidden && !button.disabled && !["advance", "patrol"].includes(button.dataset.plan))
      planAction(button.dataset.plan, e.shiftKey);
  });
  function setText(el, value) {
    const next = String(value);
    if (el.textContent !== next) el.textContent = next;
  }
  function refreshSelection(periodic = false) {
    // All tactical orders, purchases and state changes refresh the roster.
    // Camera motion alone can reuse the same fog-filtered world.
    tacticalScene = null;
    const members = selectedUnits(),
      building = state.units.find((u) => u.id === selectedBuilding && u.hp > 0),
      workers = members.filter((u) => u.kind === "drone"),
      onlyWorkers = workers.length > 0 && workers.length === members.length,
      servicing = workers.filter((u) => u.workerTask?.kind === "repair"),
      armed = members.some(u => inArmy(u) && E.C[u.kind].damage);
    // The last armed member can fall while a touch order is waiting.
    if ((plan.advance && !armed) || (plan.patrol && !members.some(inArmy))) {
      plan.advance = plan.patrol = plan.appendNext = false;
      orderMode = plan.chain && members.length > 0;
    }
    if (!building) selectedBuilding = null;
    const producer =
      building && ["barracks", "foundry"].includes(building.kind);
    const tracking = (u) =>
      E.C[u.kind].speed ? u.order?.followId : u.rally?.followId;
    const following = members.map(tracking).find((id) => id !== undefined),
      leader =
        following !== undefined &&
        members.every((u) => u.id === following || tracking(u) === following)
          ? state.units.find((u) => u.id === following && u.hp > 0)
          : null;
    const leaderName = leader?.kind === "hero" ? "разведчиком" : "бойцом";
    const selectionText = building
      ? {
          barracks: "Казармы",
          foundry: "Тяжёлый цех",
          base: "База",
          outpost: E.construction.enabled(state) ? "Экстрактор" : "Узел",
          arsenal: "Арсенал",
          bunker: "Бункер",
          logistics: "Узел снабжения",
          condenser: "Конденсатор",
        }[building.kind]
      : onlyWorkers
        ? (workers.length === 1 ? "Зонд" : "Зонды: " + workers.length) +
          (servicing.length ? " · ремонт" : workers.some((u) => u.buildingId) ? " · стройка" : "")
      : members.length
        ? "Выбрано: " + members.length + (leader ? " · следуют" : "")
        : "Нет выбранных войск";
    setText($("selection-count"), selectionText);
    const moveButton = $("order-move"), rally = members.length && members.every(u => !E.C[u.kind].speed),
      title = onlyWorkers ? "Укажите месторождение для добычи, здание для ремонта или точку на карте"
        : rally ? "Задать точку сбора подкреплений"
        : armed ? "Перейти к точке, атаковать врага или следовать за союзником"
        : "Перейти к точке или следовать за союзником";
    const disabled = !members.length && !producer;
    if (moveButton.disabled !== disabled) moveButton.disabled = disabled;
    if (moveButton.title !== title) moveButton.title = title;
    setText(moveButton.querySelector("span"), onlyWorkers ? "К цели" : rally ? "Сбор" : "Идти");
    refreshControlGroups(members);
    refreshDock(members, periodic);
    const pressed = String((orderMode && !plan.chain && !plan.patrol && !plan.advance) || !!rallyBuilding);
    if (moveButton.getAttribute("aria-pressed") !== pressed) moveButton.setAttribute("aria-pressed", pressed);
    const cancel = $("order-cancel"), pointing = orderMode || rallyBuilding;
    cancel.hidden = !pointing && !building && !members.length;
    cancel.toggleAttribute("data-done", plan.chain);
    const cancelTitle = plan.chain ? "Завершить ввод маршрута" : pointing ? "Отменить подготовку приказа"
      : "Снять выделение · F1 / Esc";
    if (cancel.title !== cancelTitle) cancel.title = cancelTitle;
    setText(cancel.querySelector("span"), plan.chain ? "Готово" : pointing ? "Отмена" : "Снять");
    const touch = coarse.matches || innerWidth < 700;
    setText($("tactical-hint"),
      plan.advance ? "Укажите точку наступления" : plan.patrol ? "Укажите точку разворота патруля"
        : plan.chain ? "Добавляйте цели по порядку · «Готово» завершит ввод"
        : !members.length ? touch ? "Два пальца — карта · здание — управление"
        : mode === "tactical" ? "ЛКМ — выделить · ПКМ — приказ" : "WASD — движение · ЛКМ — огонь" : onlyWorkers
        ? orderMode
          ? "Ресурс — добывать · постройка — ремонт · земля — перейти"
          : touch ? "Касание ресурса — добыча · «К цели» → здание — ремонт"
            : "Ресурс — добыча · ПКМ по своей постройке — ремонт"
      : orderMode || rallyBuilding
        ? producer
          ? "Укажите точку сбора · Отмена"
          : armed ? "Земля — идти · враг — атаковать · союзник — следовать"
            : "Земля — идти · союзник — следовать"
        : leader
          ? "Следуют за " +
            leaderName +
            (touch ? " · «Идти» — новый приказ" : " · ПКМ — новый приказ")
          : touch
            ? "Касание / рамка — выбор · два пальца — карта"
            : "ПКМ · приказ   Shift + ПКМ · очередь");
    document.body.classList.toggle("issuing-order", mode === "playing" && (orderMode || !!rallyBuilding));
  }
  function dockVisible() {
    return ["playing", "tactical"].includes(mode) && !placement && $("return-deck").hidden;
  }
  // The field stays at the same height when switching from pilot to squad.
  // Facilities, workers and passengers keep their live contextual actions.
  function combatStrip(panel, members) {
    const canFold = coarse.matches && mode === "playing" &&
      (members.length ? members.every(inArmy) && (members.length > 1 ||
        (!members[0].care && members[0].kind !== "carrier")) : !E.hero(state).care);
    if (!canFold && !panel.hasAttribute("data-strip")) return false;
    const toggle = $("dock-selection"), strip = combatDetails ? "open" : "compact";
    if (!canFold) {
      panel.removeAttribute("data-strip");
      toggle.removeAttribute("aria-expanded");
      toggle.setAttribute("aria-label", "Выделение");
      toggle.title = "Выделение";
      return true;
    }
    const label = members.length ? "Отряд" : "Разведчик",
      kind = members[0]?.kind || "hero",
      title = (combatDetails ? "Свернуть" : "Показать") +
        (members.length ? " состав отряда" : " характеристики разведчика");
    if ($("strip-label").textContent !== label) $("strip-label").textContent = label;
    if ($("strip-portrait").dataset.glyph !== kind) $("strip-portrait").dataset.glyph = kind;
    if (toggle.title !== title) {
      toggle.setAttribute("aria-label", title);
      toggle.setAttribute("aria-expanded", String(combatDetails));
      toggle.title = title;
    }
    if (panel.dataset.strip === strip) return false;
    panel.dataset.strip = strip;
    return true;
  }
  function refreshDock(members = selectedUnits(), periodic = false) {
    const active = dockVisible(),
      shop = mode === "tactical" && dockTab === "shop" && !!state.campaign,
      panel = $("command-dock"), next = shop ? "shop" : "selection",
      changed = panel.hidden !== !active || panel.dataset.view !== next;
    if (panel.hidden !== !active) panel.hidden = !active;
    if (panel.dataset.view !== next) panel.dataset.view = next;
    if ($("development-content").hidden !== !shop) $("development-content").hidden = !shop;
    development.setContext(active && shop, members.length);
    $("dock-shop").hidden = false;
    $("shop-shortcuts").hidden = !active || shop || !E.construction.enabled(state);
    if ($("dock-shop").getAttribute("aria-pressed") !== String(shop)) $("dock-shop").setAttribute("aria-pressed", String(shop));
    if ($("dock-count").textContent !== String(members.length)) $("dock-count").textContent = members.length;
    $("dock-count").hidden = !members.length;
    if (panel.dataset.empty !== String(!members.length)) panel.dataset.empty = String(!members.length);
    const field = active && !shop && mode === "tactical";
    const moving = field && members.every(u => E.C[u.kind].speed);
    const format = !moving ? "" : members.length < 2 ? "unit"
      : members.length <= 5 ? "squad" : "force";
    if (panel.dataset.formation !== format) panel.dataset.formation = format;
    $("squad-tools").hidden = !field || !members.length;
    const cue = $("order-cue");
    cue.hidden = !field || !(orderMode || rallyBuilding);
    panel.toggleAttribute("data-pointing", !cue.hidden);
    if (!cue.hidden) {
      const instruction = plan.advance ? (plan.chain ? "С боем · маршрут" : "Куда наступать") : plan.patrol ? "Точка патруля" : plan.chain ? "Добавьте цель" :
        rallyBuilding || members.every(u => !E.C[u.kind].speed)
          ? "Точка сбора" : coarse.matches ? "Коснитесь цели" : "Укажите цель";
      if (cue.textContent !== instruction) cue.textContent = instruction;
    }
    const label = mode === "tactical" ? "Пауза" : "Бой";
    if ($("dock-mode").textContent !== label) $("dock-mode").textContent = label;
    const stripChanged = combatStrip(panel, members);
    const pageChanged = plans.render(state, members, active && !shop, controlGroups, groupKeys);
    const previousFactory = panel.hasAttribute("data-factory"),
      pooled = factory?.render(state, members, active && !shop && panel.dataset.strip !== "compact");
    if (previousFactory !== pooled) {
      // Keep drag-to-rally, hotkeys and cancellation on the same controls.
      const commands = panel.querySelector(".dock-orders");
      if (pooled) $("squad-tools").after(commands);
      else panel.querySelector(".dock-workspace").append(commands);
    }
    if (pooled) {
      SignalSelectionPanel.patch($("selection-content"), "");
      SignalSelectionPanel.patch($("combat-production"), "");
    }
    if (active && shop) development.render();
    // The compact combat strip hides the roster and never has a producer.
    // Opening the strip rebuilds the cards from the live selection immediately.
    if (active && !pooled && panel.dataset.strip !== "compact" && !$("selection-content").hidden)
      selectionPanel?.render(periodic && !changed && !stripChanged && !pageChanged && previousFactory === pooled);
    else if (selectionPanel && productionContext !== null) selectionPanel.renderProduction(state, null);
    const narrow = matchMedia("(max-width:759px) and (orientation:portrait), (max-width:809px) and (orientation:landscape) and (max-height:500px)").matches,
      production = narrow && document.body.classList.contains("has-production") && !shop;
    $("dock-production").hidden = !production;
    const showingProduction = production && mobileDockView === "production";
    const mobileView = showingProduction ? "production" : "selection",
      selectionActive = String(!shop && !pooled && !showingProduction);
    if (panel.dataset.mobileView !== mobileView) panel.dataset.mobileView = mobileView;
    if ($("dock-production").getAttribute("aria-pressed") !== String(showingProduction))
      $("dock-production").setAttribute("aria-pressed", String(showingProduction));
    if ($("dock-selection").getAttribute("aria-pressed") !== selectionActive)
      $("dock-selection").setAttribute("aria-pressed", selectionActive);
    if (changed || stripChanged || pageChanged || previousFactory !== pooled) measureMapArea();
  }
  function selectedUnits() {
    const ids = new Set(selected || []);
    return state.units.filter(
      (u) =>
        selectable(u) &&
        ids.has(u.id),
    );
  }
  function cancelSelection(release = true) {
    const drag = orderDrag;
    orderDrag = null;
    $("selection-box").hidden = true;
    if (release && drag && canvas.hasPointerCapture(drag.id))
      canvas.releasePointerCapture(drag.id);
  }
  function paintSelection() {
    const box = $("selection-box"),
      d = orderDrag;
    box.hidden = !d?.moved;
    if (!d) return;
    box.style.left = Math.min(d.startX, d.x) + "px";
    box.style.top = Math.min(d.startY, d.y) + "px";
    box.style.width = Math.abs(d.x - d.startX) + "px";
    box.style.height = Math.abs(d.y - d.startY) + "px";
  }
  function cancelMapGesture() {
    touchOrders.cancel();
    for (const p of mapPointers.values()) restorePlot(p);
    cancelSelection();
    const ids = [...mapPointers.keys()];
    mapPointers.clear();
    edge = pinch = null;
    for (const id of ids)
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  function clearSelection() {
    cancelMapGesture();
    cancelPointing();
    combatDetails = keepOrdersOpen = false;
    selected = [];
    selectedBuilding = null;
    development.setBuilding();
    selectionVisible = true;
    refreshSelection();
  }
  function troopAt(e, enemy = false, includeHero = false) {
    const pad = e.pointerType === "touch" ? 24 : 14;
    // An overview must not turn a distant enemy into a large invisible target.
    const hitPad = enemy
      ? Math.max(4, Math.min(pad, 30 * view.camera.scale))
      : pad;
    return state.units
      .filter(
        (u) =>
          (u.hp > 0 || (u.kind==="carrier"&&state.east?.claimed)) && !u.care?.inside &&
          (enemy
            ? u.team
            : !u.team &&
              ([1, 2].includes(u.group) || u.kind === "drone" || (includeHero && u.kind === "hero"))),
      )
      .map((u) => {
        const p = view.screen(u.x, u.y);
        return {
          u,
          d: Math.hypot(
            e.clientX - p.x,
            (e.clientY - p.y + 8 * view.camera.scale) / 0.85,
          ),
          r: Math.max(hitPad, E.C[u.kind].r * view.camera.scale),
        };
      })
      .filter((v) => v.d <= v.r && (!enemy || E.visible(state, 0, v.u)))
      .sort((a, b) => a.d - b.d)[0]?.u;
  }
  function resourceAt(e) {
    if (!E.support.enabled(state) || !selectedUnits().some((u) => u.kind === "drone")) return null;
    return state.campaign.mines.filter((m) => E.explored(state, 0, m)).map((m) => {
      const p = view.screen(m.x, m.y);
      return { ...m, kind: "resource", distance: Math.hypot(e.clientX - p.x, e.clientY - p.y + 8 * view.camera.scale) };
    }).filter((m) => m.distance <= Math.max(e.pointerType === "touch" ? 28 : 18, 48 * view.camera.scale))
      .sort((a, b) => a.distance - b.distance)[0] || null;
  }
  function orderTargetAt(e) {
    const resource = resourceAt(e);
    if (resource) return resource;
    const ally = troopAt(e, false, true) || buildingAt(e),
      enemy = troopAt(e, true);
    if (!ally || !enemy) return ally || enemy;
    const distance = (u) => {
      const p = view.screen(u.x, u.y);
      return Math.hypot(
        e.clientX - p.x,
        (e.clientY - p.y + 8 * view.camera.scale) / 0.85,
      );
    };
    return distance(ally) < distance(enemy) ? ally : enemy;
  }
  // Use the very same visible hit as the order itself. This is a label, not a
  // trial command: no route search or simulation step on a mouse movement.
  const orderPreview = $("order-preview");
  let hoverPoint = null;
  function clearOrderPreview() {
    hoverPoint = null;
    if (!orderPreview.hidden) orderPreview.hidden = true;
  }
  function orderLabel(target, members) {
    if (!target || members.some(u => u.id === target.id && target.kind !== "resource")) return;
    if (members.every(inArmy)) {
      if (target.team) {
        if (!members.some(u => E.C[u.kind].damage)) return ["blocked", "Нет оружия"];
        if (target.kind === "citadel" && E.shielded(state)) return ["attack", "Под щитом"];
        return ["attack", "Атака"];
      }
      if (target.kind === "hero" || inArmy(target)) return ["follow", "Следовать"];
      if (!E.support.enabled(state) || !E.support.facility(target)) return;
      const patients = members.filter(E.support.patient);
      if (target.kind === "outpost" && patients.some(u => u.drive && u.hp === E.C.armored.hp))
        return ["follow", "Охрана"];
      if (E.support.occupants(state, target.id).length >= E.support.capacity) return;
      if (target.kind === "bunker" && patients.some(u => !u.drive)) return ["follow", "В гарнизон"];
      if (target.kind === "outpost" && patients.some(u => u.hp < E.C[u.kind].hp)) return ["follow", "Лечение"];
    } else if (members.every(u => u.kind === "drone") && !target.team) {
      if (target.kind === "resource" || (target.kind === "condenser" && !target.build && target.hp === E.C.condenser.hp))
        return ["worker", "Добыча"];
      if (E.construction.repairable(target) && target.hp < E.C[target.kind].hp) return ["worker", "Ремонт"];
    }
  }
  function previewOrder() {
    const point = hoverPoint;
    hoverPoint = null;
    const target = plan.patrol || plan.advance ? null : orderTargetAt(point);
    const label = plan.advance ? ["advance", "С боем"] : plan.patrol ? ["patrol", "Патруль"] : orderLabel(target, selectedUnits()) ||
      (plan.chain || point.shiftKey ? ["move", "Идти"] : null);
    if (!label) return clearOrderPreview();
    const at = target ? view.screen(target.x, target.y) : { x: point.clientX, y: point.clientY };
    const x = E.clamp(Math.round(at.x), 85, innerWidth - 85);
    const h = Math.round((E.C[target?.kind]?.r || 26) * view.camera.scale);
    const above = at.y - h - 43;
    const y = Math.round(above >= mapArea.y ? above : at.y + h + 8);
    const text = (plan.chain || point.shiftKey ? "+ Шаг" : orderMode ? "ЛКМ" : "ПКМ") + " · " + label[1];
    if (orderPreview.textContent !== text) orderPreview.textContent = text;
    orderPreview.dataset.kind = label[0];
    orderPreview.style.transform = "translate(" + x + "px," + y + "px) translateX(-50%)";
    orderPreview.hidden = false;
  }
  function issueOrder(point, target = null, shift = false, advance = plan.advance, patrol = plan.patrol) {
    const producer = rallyBuilding || selectedBuilding;
    if (patrol || advance) target = null;
    if (target) point = { x: target.x, y: target.y };
    const map = E.map(state);
    if (
      point.x < 24 ||
      point.y < 24 ||
      point.x > map.W - 24 ||
      point.y > map.H - 24
    )
      return false;
    if (!producer && !selectedUnits().length) {
      if (E.support.enabled(state) && E.support.facility(target)) return careAction("admit", target.id, [state.heroId]);
      return false;
    }
    const ids = rallyBuilding
      ? [rallyBuilding]
      : selectedUnits().map((u) => u.id);
    if (!ids.length && producer) ids.push(producer);
    const mine = target?.kind === "resource" ? target.id : null;
    if (!producer && target?.team && selectedUnits().every(u => inArmy(u) && !E.C[u.kind].damage)) {
      notice("Для атаки выберите бойцов с оружием");
      return false;
    }
    const result = E.orders.issue(state, ids, point, target?.id ?? null,
      { append: plan.chain || plan.appendNext || shift, advance, patrol: patrol && !advance, mine });
    const success = result.allowed, mining = mine ? result : null;
    if (success) {
      rallyBuilding = null;
      plan.advance = plan.chain && advance;
      plan.patrol = plan.appendNext = false;
      orderMode = plan.chain;
      view.add(E.knownEvents(state), settings.reduced);
      sound.start();
      sound.play({ type: "order", ...point });
      state.events = [];
      save();
      if (result.queued) {
        if (!plan.chain) notice("В очереди · " + result.depth + " / " + E.orders.limit);
      } else if (result.advancing) notice("С боем · после контакта отряд продолжит путь");
      else if (result.patrolling) notice("Патруль · до отмеченной точки и обратно");
      else if (mining) notice(`Добыча назначена · зондов ${mining.count} из ${mining.requested}`);
      else if (target?.kind === "bunker" && state.units.some((u) => ids.includes(u.id) && u.care?.facility === target.id))
        notice("Ко входу бункера · дальность и обзор внутри +25%");
      else if (target?.kind === "outpost" && state.units.some((u) => ids.includes(u.id) && u.care?.facility === target.id))
        notice("Ко входу экстрактора · лечение внутри · 8 прочности/с");
      else if (target?.kind === "outpost" && state.units.some(u => ids.includes(u.id) && u.order?.post === target.id))
        notice("Охрана экстрактора · перехват налётчиков");
      else if (target && state.units.some((u) => ids.includes(u.id) && u.workerTask?.targetId === target.id))
        notice("Зонд назначен на ремонт · 12 прочности/с · 1 сплава за 8 прочности");
      else if (
        target &&
        !target.team &&
        (target.kind === "hero" || [1, 2].includes(target.group))
      )
        notice(
          "Следовать за " + (target.kind === "hero" ? "разведчиком" : "бойцом"),
        );
    } else
      notice(
        result.reason === "queue-full" ? "Очередь заполнена · до " + E.orders.limit + " приказов"
        : result.reason === "no-guns" ? "Для наступления выберите бойцов с оружием"
        : result.reason === "patrol-short" ? "Укажите точку дальше от отряда"
        : mining ? (mining.reason === "empty-resource" ? "Месторождение истощено" : "Нет доступного экстрактора: проверьте места для зондов и путь")
        : target?.kind === "bunker" && selectedUnits().every(u => u.kind === "armored") ? "Бронемашина остаётся снаружи. Для ремонта направьте её в экстрактор"
        : target?.kind === "bunker" && selectedUnits().some(E.support.patient) ? "Нужны готовый бункер, свободное место из четырёх и путь ко входу"
        : target?.kind === "outpost" && selectedUnits().some(u => u.drive && u.hp === E.C.armored.hp) ? "Нужен готовый экстрактор и свободный подъезд"
        : target?.kind === "outpost" && selectedUnits().some(E.support.patient) ? "Нужны раненые бойцы, свободное место лечения и путь ко входу"
        : producer
          ? "Здесь нельзя поставить точку сбора"
          : ids.some((id) => state.units.some((u) => u.id === id && u.kind === "drone"))
            ? target?.team ? "Зонды ремонтируют только свои постройки"
              : target && E.construction.repairable(target) && target.hp >= E.C[target.kind].hp
                ? "Корпус не повреждён" : "Нет пути или все места ремонта заняты"
          : target && !target.team
            ? "Для следования выберите других бойцов · ведущий не должен следовать за ними"
            : "Нет доступного пути",
      );
    refreshSelection();
    return success;
  }
  function selectHits(hits, add, toggle = false) {
    touchOrders.cancel();
    cancelPointing();
    if(hits.length)returnDeck();
    const before = add ? selectedUnits().map((u) => u.id) : [];
    selected =
      toggle && hits.length === 1 && before.includes(hits[0])
        ? before.filter((id) => id !== hits[0])
        : [...new Set([...before, ...hits])];
    selectedBuilding =
      selected.length === 1 &&
      state.units.some((u) => u.id === selected[0] && !E.C[u.kind].speed)
        ? selected[0]
        : null;
    selectionVisible = true;
    // A manually opened command pad stays put when the other thumb switches
    // groups. Inspecting a single soldier does not pin the pad by itself.
    if (keepOrdersOpen && (!selected.length || !selectedUnits().every(inArmy))) keepOrdersOpen = false;
    combatDetails = keepOrdersOpen || selected.length === 1;
    // Picking one soldier or probe on the field should expose its entire
    // command pad in the same gesture, just like selecting a formation.
    if (mode === "tactical" && dockTab === "shop" && selected.length && !selectedBuilding) {
      development.setBuilding();
      keyboardShop = false;
      dockTab = "selection";
    } else if (mode === "tactical" && dockTab === "shop" && E.construction.enabled(state)) development.setBuilding(selectedBuilding);
    else if (mode === "tactical" && selected.length) dockTab = "selection";
    refreshSelection();
  }
  let lastEntityTap = null;
  function selectType(kind, add = false) {
    const hits = state.units.filter((u) => {
      if (!selectable(u) || u.care?.inside || u.kind !== kind || !E.visible(state, 0, u)) return false;
      const p = view.screen(u.x, u.y), y = p.y - 8 * view.camera.scale;
      if (p.x < 0 || p.x >= innerWidth || y < 0 || y >= innerHeight) return false;
      const el = document.elementFromPoint(p.x, y);
      return el === canvas || !!el?.closest(".stick");
    });
    selectHits(hits.map((u) => u.id), add);
    notice("Выбран тип на экране · " + hits.length);
  }
  function selectEntity(u, e, add = false) {
    returnDeck();
    if (u.kind === "resource") { issueOrder(u, u, e.shiftKey); lastEntityTap = null; return; }
    const now = performance.now(), previous = lastEntityTap;
    lastEntityTap = { id: u.id, time: now, x: e.clientX, y: e.clientY };
    if (previous?.id === u.id && now - previous.time < 360 &&
      Math.hypot(e.clientX - previous.x, e.clientY - previous.y) < 28) {
      lastEntityTap = null; selectType(u.kind, add);
    } else if (!E.C[u.kind].speed && !add) openBuilding(u);
    else selectHits([u.id], add, true);
  }
  function careAction(action, id, ids = [state.heroId]) {
    let success = false, message;
    const bunker = state.units.some((u) => u.id === id && u.kind === "bunker");
    if (action === "admit") {
      const result = E.support.admit(state, ids, id); success = result.allowed;
      message = bunker ? result.reason === "bunker-full" ? "Все четыре места бункера заняты" : "Бункер недоступен или нет пути ко входу" : result.reason === "infirmary-full" ? "Все четыре места лечения заняты" : "Боец здоров или нет пути ко входу";
    } else if (action === "exit") {
      const u = state.units.find((u) => u.id === id);
      if (u?.care) {
        if (!u.care.inside) message = u.care.garrison ? "Вход в бункер отменён" : "Лечение отменено";
        u.care.exit = true;
        E.support.leave(state, u);
        success = true;
      }
    } else success = E.support.evacuate(state, id);
    notice(success ? action === "admit" ? bunker ? "Занять бункер · дальность и обзор внутри +25%" : "Лечение внутри экстрактора · 8 прочности/с" : message || "Приказ на выход · освободите вход, если он занят" : message || "Нет бойцов внутри");
    if (success) {
      E.refreshRecon(state); view.add(E.knownEvents(state), settings.reduced); state.events = [];
      save(); renderDirty = true; updateUI();
    }
    return success;
  }
  function finishSelection(d, e) {
    if (d.moved) {
      const left = Math.min(d.startX, d.x),
        right = Math.max(d.startX, d.x),
        top = Math.min(d.startY, d.y),
        bottom = Math.max(d.startY, d.y);
      const hits = state.units
        .filter((u) => {
          if (
            u.team ||
            u.hp <= 0 || u.care?.inside || (d.buildingsOnly && E.C[u.kind].speed) ||
            (![1, 2].includes(u.group) && u.kind !== "drone" &&
              !["base", "outpost", "barracks", "foundry", "arsenal", "bunker", "logistics", "condenser"].includes(
                u.kind,
              ))
          )
            return false;
          const footprint = u.construction && E.construction.rect(u);
          if (footprint) {
            const a = view.screen(footprint.x, footprint.y),
              b = view.screen(footprint.x + footprint.w, footprint.y + footprint.h);
            return b.x >= left && a.x <= right && b.y >= top && a.y <= bottom;
          }
          const p = view.screen(u.x, u.y),
            r = E.C[u.kind].r * view.camera.scale;
          return (
            p.x + r >= left &&
            p.x - r <= right &&
            p.y + r * 0.73 >= top &&
            p.y - r * 0.73 <= bottom
          );
        })
        .map((u) => u.id);
      selectHits(hits, d.add);
    } else if (onField(e)) {
      if (mode === "playing")
        issueOrder(view.world(e.clientX, e.clientY), orderTargetAt(e), d.append || e.shiftKey);
      else {
        if(state.front && view.camera.scale<.125 && !d.add){
          // The overview is a radio chart. A tap on a stop or its caption
          // focuses that district without clearing the current selection.
          let stop=null, nearest=e.pointerType==="touch"?22:15;
          for(const [i,p] of E.front.stops.entries()){
            const pt=view.screen(p.x,p.y),dx=e.clientX-pt.x,dy=e.clientY-pt.y,
              distance=Math.min(Math.hypot(dx,dy),Math.hypot(dx*.5,dy-(i%2?25:-25)));
            if(distance<nearest){nearest=distance;stop=p;}
          }
          if(stop){
            view.focus(stop.x,stop.y);
            view.tactical.zoom=coarse.matches ? .46 : .64;
            edge=null;
            renderDirty=true;
            view.cameraSettled=false;
            measureMapArea();
            return;
          }
        }
        const unit = d.buildingsOnly ? buildingAt(e) : selectionAt(e);
        if (unit) selectEntity(unit, e, d.add);
        else if (!d.add) clearSelection();
      }
    }
  }
  function onField(e) {
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    return (
      e.clientX >= 0 &&
      e.clientX < innerWidth &&
      e.clientY >= 0 &&
      e.clientY < innerHeight &&
      (hit === canvas || (mode === "playing" && e.pointerType !== "touch" &&
        !!hit?.closest("#touch-controls .stick")))
    );
  }
  function openDialog(which, trigger = document.activeElement) {
    const dialog = $("dialog");
    if (storageConflict && which !== "storage") which = "storage";
    const entering = !dialog.open;
    if (entering) {
      dialogTrigger = trigger;
      lastMode =
        mode === "tactical" ? "tactical" : mode === "menu" ? "menu" : "playing";
      if (mode !== "menu") save();
      setMode(mode === "menu" ? "menu" : "paused");
      account?.changed();
    }
    dialog.dataset.panel = which;
    const menu = $("menu-sections"), tab = $("menu-tab-" + which);
    menu.hidden = !tab;
    $("menu-tab-pause").hidden = lastMode === "menu";
    for (const button of menu.children) {
      button.setAttribute("aria-selected", String(button === tab));
      button.tabIndex = button === tab ? 0 : -1;
    }
    if (which === "pause") {
      $("pause-content").dataset.mission = state.front ? "front" : state.campaign?.id === "frontier-10" ? "east" : "west";
      $("pause-mission").textContent = missionName(state) + " · " + formatTime(state.t);
      $("pause-journal").hidden = !state.arc && !state.front;
      if (state.arc || state.front) {
        $("pause-objective").textContent = $("objective-text").textContent;
        $("pause-group").textContent = state.front ? "Район" : "Задачи";
        $("pause-completed").textContent = state.front ? (state.front.stage+1)+"/5" : E.arc.count(state) + "/" + E.arc.names.length;
      }
      $("resume").textContent = lastMode === "tactical" ? "Вернуться к приказам" : "Вернуться в бой";
    }
    for (const section of dialog.querySelectorAll("section"))
      section.hidden = section.id !== which + "-content";
    dialog.setAttribute("aria-label", $(which + "-content").querySelector("h2")?.textContent || "Меню игры");
    if (entering) dialog.showModal();
    if (tab) {
      const panel = $(which + "-content");
      if (entering) panel.scrollTop = 0;
      tab.focus({ preventScroll: true });
    }
    $("close-dialog").hidden = which === "result";
    if (which === "account") account.render();
    if (which === "supply") updateSupply();
    if (which === "tasks") {
      journal.open(state);
      dialog.scrollTop = 0;
      $("close-dialog").focus({preventScroll:true});
    }
    if (which === "help") updateHelp(lastMode === "menu" && saved?.status === "playing" ? saved : state);
    if (which === "settings") {
      updateVolumeControl();
      $("motion").checked = settings.reduced;
      updateTouchSettings();
    }
  }
  function updateHelp(operation) {
    $("archive-help").hidden = operation.campaign?.id !== "frontier-10";
    $("front-help").hidden = !operation.front;
    $("siege-help").hidden = $("bypass-help").hidden = !!operation.front;
    $("recon-help").hidden = !E.fogged(operation);
    $("economy-help").textContent = E.construction.enabled(operation)
        ? "В «Стройке» или «Добыче» выберите «Экстрактор» размером 4×4 и поставьте у свободного разведанного месторождения. Золотая линия показывает путь дронов: поверните выход к источнику, чтобы сократить доставку. R или кнопка поворота перебирает четыре стороны. Один дрон отправится строить; погибшего строителя можно заменить в карточке здания. Для добычи закажите зондов или выделите существующих и нажмите на ресурс: они выберут ближайший доступный экстрактор. " + (E.development.logistics(operation) ? "На одном источнике работают до шести зондов; лишние ищут свободное месторождение с экстрактором. Узел снабжения стоит 90 сплава, строится 24 секунды и добавляет 12 снабжения армии и 4 места для зондов. Стартовые лимиты — 24 и 16, максимальные — 120 и 48 при восьми узлах. Боец и дозорный занимают 1 снабжения, артиллерия — 4. Очереди резервируют места заранее. Потеря узла сохраняет войска, но при превышении лимита приостанавливает производство." : "У каждого узла четыре рабочих места.") + " Выбранных бойцов можно направить ПКМ в экстрактор, на телефоне — кнопкой «Идти» и касанием здания. Внутри четыре места лечения, стрелять нельзя; после полного восстановления бойцы автоматически выходят, а если выход занят — ждут свободного места. Вкладка «Лечение» позволяет отправить разведчика или вывести пациентов досрочно. В разделе «Стройка» есть бункер на четыре бойца: отправьте их ПКМ или кнопкой приказа. Внутри дальность и обзор повышаются на 25%; огонь ведётся с крыши, лечения нет. Выберите бункер: нажатие на портрет выводит бойца, «Вывести всех» освобождает гарнизон. Разведчик стреляет вручную и выходит при движении. Двойное нажатие выбирает все объекты этого типа на видимой части экрана. На телефоне подтвердите место кнопкой; на компьютере — щелчком. Shift + ЛКМ размещает несколько зданий, Esc отменяет. У каждого производства своя очередь и точка сбора. Арсенал после II ступени открывает улучшения. Для III ступени нужны два экстрактора и подавленная внешняя база. Зондов можно выделить и отправить чинить своё повреждённое здание: ПКМ, а на телефоне — «К цели» и касание здания. Ремонт расходует 1 сплава на 8 прочности; завершив его, зонд вернётся к добыче. «К добыче» отзывает работника. Стройка, ремонт и очереди продолжаются после выхода из паузы."
        : E.development.expedition(operation)
          ? "Разверните добычу и казармы. Второй узел и подавление северного бастиона или южного арсенала откроют оперативный контур. Вражеские базы собирают отряды; их уничтожение прекращает подкрепления. Выберите осаду с артиллерией или проникновение через терминал. Нажмите на своё здание, чтобы открыть очередь. Очереди работают только вне паузы."
          : E.development.extended(operation)
            ? "Дроны доставляют сплав в узлы. Развивайте добычу и казармы, исследуйте сеть управления. Второй добывающий узел и уничтоженный глушитель либо южная батарея откроют оперативный контур — артиллерию и проникновение. В разделе добычи доступны защита узлов и ремонт. Очереди работают только вне паузы."
            : operation.campaign
              ? "Дроны доставляют сплав из конечных месторождений. Постройте казармы и добывающий узел, затем исследуйте сеть управления. Выберите тяжёлый цех для осады или модуль проникновения. Очереди работают только в бою. Приказ группе задаёт точку сбора подкреплений."
              : "Сплав находится в контейнерах. Опорные пункты восстанавливают отряд; снабжение позволяет выбрать артиллерию или модуль взлома.";
    if (E.development.matter.enabled(operation)) $("economy-help").textContent = "Материя нужна для III ступени, артиллерии, улучшений и проникновения. Конденсатор строится на фиолетовом кратере. Его строитель начнёт добычу; второго зонда назначьте в панели здания. Оба ресурса зачисляются после доставки. Отмена до начала заказа возвращает 100% обеих цен, после — 75%. " + $("economy-help").textContent;
    if (operation.front) $("economy-help").textContent = $("economy-help").textContent.replace(
      "два экстрактора и подавленная внешняя база", "два экстрактора и 80 материи");
  }
  function closeDialog() {
    if (storageConflict) return;
    if(view.lost){notice("Изображение ещё восстанавливается. Игра остаётся на паузе.");return;}
    if (state.status !== "playing" && mode !== "menu") return;
    $("dialog").close();
    setMode(lastMode);
    account?.changed();
    if (dialogTrigger?.getClientRects().length) dialogTrigger.focus({ preventScroll: true });
    else if (lastMode !== "menu") $("menu-button").focus({ preventScroll: true });
    dialogTrigger = null;
  }
  function home() {
    save();
    $("dialog").close();
    setMode("menu");
    updateHome();
  }
  function reportEnd() {
    resultShown = true;
    save();
    sound.update(E.observe(state), mode, settings.volume);
    openDialog("result");
    $("result-mission").textContent = missionName(state);
    $("result-title").textContent =
      state.status === "won" ? state.front ? "Сигнал передан" : state.east ? "Архив передан" : "Цитадель подавлена" : "Операция потеряна";
    $("result-description").textContent =
      state.status === "won"
        ? state.front ? (state.front.approach==="infiltration" ? "Северный терминал открыл обход. " : "Блокада прорвана. ") +
            "Передатчик на востоке вывел сигнал за пределы кольца." : state.east ? "Носитель достиг орбитального дока. Архив связи отправлен, операция завершена." : state.approach === "infiltration"
          ? "Обход через терминал. Отряд прошёл оборону под прикрытием взлома."
          : "Осада через узел связи. Коридор для следующей высадки открыт."
        : E.hero(state).hp <= 0
          ? "Связь с разведчиком потеряна. Используйте укрытия и рывок; огневая группа может прикрыть проход."
          : "Посадочный модуль уничтожен. Оставьте прикрытие на западном фланге.";
    $("result-time").textContent = formatTime(state.t);
    $("result-tasks").hidden = !state.arc && !state.front;
    if(state.front) $("result-tasks").textContent = "Районов на связи · "+state.front.stage+" из 5 · Волн отправлено · "+state.campaign.squadSeq;
    if(state.arc) $("result-tasks").textContent = "Дополнительные задачи · " + E.arc.count(state) + " из " + E.arc.names.length;
    const allies = state.units.filter(
      (u) => u.team === 0 && u.group && u.hp > 0,
    );
    $("result-squad").textContent =
      allies.length +
      " / " +
      (state.units.filter((u) => u.team === 0 && u.group).length + (state.campaign?.retired?.allies || 0));
    $("result-spent").textContent =
      state.economy.spent - state.economy.recovered;
    const endedState = state;
    sound.start().then(() => {
      if (state !== endedState || !resultShown) return;
      sound.play({ type: "end", x: E.hero(state).x, y: E.hero(state).y });
      setTimeout(() => {
        if (state === endedState && resultShown && mode === "paused")
          sound.stop();
      }, 1500);
    });
  }
  function formatTime(t) {
    return (
      Math.floor(t / 60) + ":" + String(Math.floor(t) % 60).padStart(2, "0")
    );
  }
  function updateUI(periodic = false) {
    renderDirty = true;
    if (selected) selected = selectedUnits().map((u) => u.id);
    refreshSelection(periodic);
    const h = E.hero(state),
      n = state.phase;
    const task = E.objective(state);
    const titles = {
      develop: "Развернуть казармы",
      expand: "Расширить добычу",
      network: "Связать узлы",
      "expand-network": "Закрепиться во втором секторе",
      secure: "Подавить вражеский опорный пункт",
      fortress: "Подавить вражескую базу",
      command: "Подготовить наступление",
      jammer: "Отключить защиту",
      relay: "Запустить узел",
      defend: "Удержать узел",
      terminal: "Взломать терминал",
      citadel: "Подавить цитадель",
    };
    const hints = {
      develop: "Магазин · производство",
      expand: "Разведчик строит узел у месторождения",
      network: "Технологии · исследуйте сеть управления",
      "expand-network": "Постройте второй добывающий узел",
      secure: "Южная батарея или северный глушитель",
      fortress: "Северный бастион или южный арсенал",
      command: "Технологии · исследуйте оперативный контур",
      jammer: "Глушитель или обход через терминал",
      relay: "Удерживайте действие рядом с узлом",
      defend:
        "Запуск канала · " + Math.floor(state.relay.stability * 100) + "%",
      terminal: "Удерживайте взлом; отряд прикрывает",
      citadel:
        state.terminal.window > 0
          ? state.terminal.channeling
            ? "Удерживайте взлом; отряд атакует"
            : "Защита вернётся через " + Math.ceil(state.terminal.window) + " с"
          : state.units.some((u) => u.kind === "artillery" && u.hp > 0)
            ? "Прикажите артиллерии выдвинуться"
            : "Артиллерия доступна в снабжении",
    };
    if (
      state.campaign &&
      task.id === "citadel" &&
      !state.terminal.window &&
      !E.living(state, "artillery")
    )
      hints.citadel = E.living(state, "foundry")
        ? "Закажите артиллерию в тяжёлом цехе"
        : "Постройте тяжёлый цех";
    if (E.construction.enabled(state)) {
      hints.develop = "Стройка · выберите площадку для казарм";
      hints.expand = "Стройка · поставьте экстрактор у свободной жилы";
      hints["expand-network"] = "Постройте экстрактор у второй свободной жилы";
    }
    journal.update(state,task.title || titles[task.id],task.hint || hints[task.id],mode==="tactical",task.contested && task.target);
    if (n !== phase) {
      phase = n;
      if (!state.front && state.approach === "siege") {
        if (n === 1) notice("Глушитель снят. Узел связи доступен");
        if (n === 2)
          notice(
            state.campaign
              ? "Идёт запуск. Удерживайте сектор вокруг узла"
              : "Идёт запуск узла. Противник идёт с юга",
          );
        if (n === 3) notice("Канал открыт. Доступна артиллерия");
      }
    }
    setText($("field-alloy"), state.economy.alloy);
    $("matter-counter").hidden = !E.development.matter.enabled(state);
    setText($("field-matter"), state.economy.matter || 0);
    const economy = state.campaign ? E.development.summary(state) : null;
    $("field-army-denominator").hidden = !economy;
    $("worker-capacity-counter").hidden = !economy;
    if (!economy) {
      setText($("field-army-used"), selectedUnits().length);
      $("army-shortcut").title = $("select-army").title;
    } else {
      for (const [id, assigned, reserved, capacity] of [
        ["army", economy.population - economy.armyReserved, economy.armyReserved, economy.capacity],
        ["worker", economy.workers, economy.workerReserved, economy.workerCapacity],
      ]) {
        const used = assigned + reserved;
        setText($("field-" + id + "-used"), assigned);
        setText($("field-" + id + "-limit"), capacity);
        const queue = $(id + "-reserved");
        if (queue.hidden !== !reserved) queue.hidden = !reserved;
        if (reserved) setText(queue.firstElementChild, "+" + reserved);
        const counter = $(id + "-capacity-counter");
        counter.classList.toggle("capacity-full", used >= capacity);
        counter.title = `${used} занято с очередью из ${capacity}` +
          (E.development.logistics(state) ? ` · максимум ${id === "army" ? 120 : 48}` : "");
        if (id === "army") $("army-shortcut").title = $("select-army").title + "\nСнабжение · " + counter.title;
      }
    }
    $("map-overview").setAttribute(
      "aria-pressed",
      String(mode === "tactical" && view.tactical.overview),
    );
    $("health-fill").style.transform = `scaleX(${E.clamp(h.hp / E.C.hero.hp, 0, 1)})`;
    $("health-meter").classList.toggle("danger", h.hp < E.C.hero.hp / 3);
    $("health-meter").setAttribute("aria-valuenow", Math.max(0, Math.ceil(h.hp)));
    $("health-meter").setAttribute("aria-valuemax", E.C.hero.hp);
    $("ammo-fill").style.transform = `scaleX(${state.ammo / 12})`;
    $("ammo-meter").setAttribute("aria-valuenow", state.ammo);
    $("ammo-meter").setAttribute("aria-valuetext", state.reload > 0
      ? `${state.ammo} из 12 · перезарядка` : `${state.ammo} из 12`);
    $("reload-fill").style.transform = `scaleX(${state.reload > 0 ? E.clamp(1 - state.reload / 1.1, 0, 1) : 0})`;
    $("dash-cooldown").style.width = (state.dash / 3.2) * 100 + "%";
    $("dash").style.setProperty("--cooldown", (state.dash / 3.2) * 100 + "%");
    $("reload").style.setProperty(
      "--cooldown",
      (state.reload / 1.1) * 100 + "%",
    );
    $("dash").disabled = state.dash > 0;
    $("reload").disabled = state.reload > 0 || state.ammo === 12;
    const act = E.interaction(state);
    $("interact-panel").hidden = !act || mode !== "playing";
    $("interact").disabled = !!act && !act.allowed;
    if (act) {
      setText($("interact-label"),
        act.label ? act.label : act.type === "cache"
          ? "Забрать сплав · +" +
            (state.campaign ? E.development.cacheValue(state,act.target) : 40)
          : act.type === "terminal"
            ? act.allowed
              ? state.terminal.window > 0
                ? "Удерживать взлом"
                : "Взломать терминал"
              : "Нужен модуль взлома"
            : "Запустить узел");
      const progress = act.progress * 100 + "%", key = coarse.matches ? SignalTouch.actionName(act.type) : "E";
      if ($("interact-key").textContent !== key) $("interact-key").textContent = key;
      if ($("interact-progress").style.width !== progress) {
        $("interact-progress").style.width = progress;
        $("interact").style.setProperty("--cooldown", progress);
      }
      const label = $("interact-label").textContent +
        (act.allowed ? coarse.matches ? " · удерживайте кнопку" : " · удерживайте E или кнопку" : "");
      $("interact").title = label;
      $("interact").setAttribute("aria-label", label);
      if ($("interact").dataset.type !== act.type) {
        $("interact").dataset.type = act.type;
        $("interact-icon").setAttribute("d", ({
          rescue: "M8 3H16L20 9V16L15 21H9L4 16V9Z M9 11H15M12 8V14",
          cache: "m4 9 8-4 8 4v10l-8 3-8-3Zm0 0 8 4 8-4m-8 4v9M12 1v7m-3-3 3 3 3-3",
          relay: "M12 10v10m-4 1h8M8 5a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 2a10 10 0 0 0 0 14m14-14a10 10 0 0 1 0 14M12 7v4m-2-2h4",
          terminal: "M8 4H4v16h4m8-16h4v16h-4M9 9l-3 3 3 3m6-6 3 3-3 3m-2-7-2 10",
        })[act.type] || "M4 5h16v14H4ZM8 9h8v6H8Z");
      }
    }
    $("interact").classList.toggle("pressed", !!act?.allowed && (input.interact || keys.has("KeyE")));
    if ($("dialog").open && !$("supply-content").hidden) updateSupply();
    if (performance.now() > noticeUntil)
      $("notice").classList.remove("visible");
  }
  const reasons = {
    matter: "Не хватает тёмной материи · назначьте зонды конденсатору",
    "matter-site": "Разместите конденсатор на разведанном кратере",
    "staff-full": "На кратере уже работают два зонда",
    unexplored: "Сначала разведайте площадку",
    "scout-limit": "В отряде уже четыре дозорных",
    network: "Исследуйте сеть управления",
    command: "Исследуйте оперативный контур",
    "second-node": "Нужны два готовых добывающих узла",
    secure: "Уничтожьте южную батарею или глушитель",
    intact: "Корпус не повреждён",
    barracks: "Нужны готовые казармы",
    foundry: "Нужен готовый тяжёлый цех",
    expansion: "Постройте добывающий узел",
    get "worker-limit"() { return E.development.logistics(state)
      ? E.development.workerCapacity(state) === 48 ? "Достигнут предел: 48 зондов" : "Достигнут лимит зондов: постройте узел снабжения"
      : "Нет свободных мест для зондов на этом узле"; },
    get capacity() { return E.development.logistics(state)
      ? E.development.capacity(state) === 120 ? "Достигнут предел: 120 снабжения" : "Не хватает снабжения: постройте узел снабжения"
      : "Не хватает мест в отряде: постройте добывающий узел"; },
    "supply-maximum": "Максимум: 8 узлов, 120 снабжения и 48 зондов",
    queue: "Очередь заполнена",
    exhausted: "Месторождение исчерпано",
    researching: "Уже в очереди",
    order: "Заказ уже завершён или отменён",
    ended: "Операция завершена",
    funds: "Недостаточно сплава",
    distance: "Подведите разведчика к площадке",
    hostiles: "Сначала очистите площадку",
    relay: "Сначала запустите узел связи",
    post: "Нужен готовый опорный пункт",
    installed: "Модуль установлен",
    "squad-full": "Все три бойца в строю",
    "artillery-limit": "Орудие уже в строю",
    "post-limit": "Уже построены два пункта",
    blocked: "Освободите место для высадки",
    fortress: "Подавите северный бастион или южный арсенал",
    limit: "Лимит подкреплений",
    arsenal: "Нужен готовый арсенал",
    builder: "Нужен свободный дрон",
    "builder-route": "Дрон не может добраться до стройки",
    "repair-target": "Выберите готовую повреждённую постройку союзников",
    "repair-crew": "У здания уже работают четыре зонда",
    "no-vision": "Площадка должна быть видна сейчас",
    support: "Нужна ровная площадка вдали от обрыва и перехода",
    occupied: "Площадка занята · оставьте свободное место вокруг",
    "objective-space": "Оставьте доступ к руде и объектам операции",
    "ore-distance":
      "Экстрактору нужно разведанное месторождение в пределах 320",
    "occupied-mine": "У этого месторождения уже есть экстрактор",
    "ore-clearance": "Отодвиньте экстрактор: нужен проход между зданием и месторождением",
    "ore-route": "Дроны не смогут добраться от выхода до месторождения",
    exit: "Освободите выход здания",
    passage: "Постройка перекроет проход",
    placement: "Выберите место на карте",
    construction: "Стройка уже завершена или уничтожена",
  };
  const development = new SignalDevelopmentPanel($("development-panel"), {
    state: () => state,
    inspector: $("shop-inspector"), roster: $("selection-content"),
    showSelection: () => selectionPanel?.render(),
    buy, care: careAction, selectIndustry,
    selectWorkers: (ids) => selectHits(ids, false),
    place: beginPlacement,
    layout: measureMapArea,
    select: (id) => {
      selectedBuilding = id;
      if (id !== null) {
        selected = [id];
        selectionVisible = true;
      }
      refreshSelection();
    },
    reason: (code) =>
      code === "squad-full"
        ? "Лимит огневой группы"
        : code === "artillery-limit"
          ? "Лимит тяжёлой группы"
          : reasons[code] || "Недоступно",
    rally: (id) => {
      selectedBuilding = rallyBuilding = id;
      selected = [id];
      refreshSelection();
    },
    focus: (x, y) => {
      if (E.explored(state, 0, { x, y })) view.focus(x, y);
      else notice("Сначала разведайте район");
    },
  });
  selectionPanel = new SignalSelectionPanel($("selection-content"), {
    state: () => state, members: selectedUnits, buy, care: careAction, selectType,
    moveToDock: (id) => {
      const members = selectedUnits(), carrier = members[0];
      if (members.length !== 1 || carrier.id !== id || carrier.kind !== "carrier") return;
      // Ordinary ground orders may stop at the nearest reachable point.
      // The one-tap dock command must actually reach the loading area.
      const { dock, dockRange } = E.east;
      const end = E.pathTo(carrier, dock, E.C.carrier.r).at(-1);
      if (!end || E.dist(end, dock) >= dockRange) {
        notice(!state.east.power && !state.east.service
          ? "Путь к доку закрыт. Отключите питание или откройте нижний путь"
          : "Нет пути к доку. Проверьте проходы");
        return;
      }
      issueOrder(dock);
    },
    shop: () => mode === "tactical" && dockTab === "shop",
    production: $("combat-production"), combat: () => mode === "playing", reason: (code) => reasons[code],
    productionState: (active) => {
      // Selection normalization may reorder IDs on the next tick; keep the user's tab.
      const key = active ? selectedUnits().map((u) => u.id).join(",") : null;
      if (key !== productionContext) { productionContext = key; mobileDockView = active ? "production" : "selection"; }
    },
    select: (ids) => selectHits(ids, false),
    inspect: (id) => {
      development.select(id);
      openShop(false);
    },
  });
  function selectIndustry(kind = "") {
    if (placement || storageConflict || $("dialog").open ||
        !["playing", "tactical"].includes(mode) || !E.construction.enabled(state)) return;
    const buildings = state.units.filter((u) => !u.team && u.hp > 0 &&
      (kind ? u.kind === kind : ["barracks", "foundry"].includes(u.kind)));
    if (!buildings.length) return notice("Сначала постройте казармы или тяжёлый цех");
    cancelMapGesture();
    keyboardShop = false;
    mobileDockView = dockTab = "selection";
    factory.reset();
    if (buildings.length === 1 && mode === "tactical") {
      returnDeck();
      dockTab = "shop";
      development.select(buildings[0].id);
    } else selectHits(buildings.map((u) => u.id), false);
    renderDirty = true;
  }
  factory = new SignalProductionGroup($("joint-production"), $("dock-factory"), {
    state: () => state, members: selectedUnits, selectIndustry, buy, notice,
    reason: (code) => code === "construction" ? "Здание строится" : selectionPanel.reason(code),
    choose: (id) => {
      if (mode === "tactical") { dockTab = "shop"; development.select(id); }
      else selectHits([id], false);
    },
    refresh: refreshSelection,
  });
  function updateSupply() {
    $("supply-alloy").textContent = state.economy.alloy;
    const descriptions = {
      artillery: "Тяжёлый огонь против брони цитадели",
      hack: "Взлом терминала отключает щит и орудие",
      rifle: "Один боец в огневую группу",
    };
    for (const action of ["artillery", "hack", "rifle"]) {
      const offer = E.supplyStatus(state, action);
      $("buy-" + action).disabled = !offer.allowed;
      $(action + "-reason").textContent = offer.allowed
        ? descriptions[action]
        : reasons[offer.reason] || "Недоступно";
      $(action + "-price").textContent =
        offer.reason === "installed" ? "✓" : E.COSTS[action];
    }
    for (const pad of E.PADS) {
      const post = state.units.find(
          (u) => u.kind === "outpost" && u.site === pad.id && u.hp > 0,
        ),
        button = $("site-" + pad.id);
      const offer = E.supplyStatus(state, post ? "salvage" : "outpost", pad.id);
      button.disabled =
        !offer.allowed || performance.now() < (siteLocks[pad.id] || 0);
      button.textContent = post
        ? post.build > 0
          ? "Отменить · +25"
          : "Разобрать · +25"
        : "Построить · 50";
      $("site-" + pad.id + "-status").textContent = post
        ? post.build > 0
          ? E.dist(E.hero(state), post) > 210
            ? "Стройка ждёт разведчика"
            : "Строительство · " + Math.floor((1 - post.build / 6) * 100) + "%"
          : "Работает · " + Math.ceil(post.hp) + " / " + E.C.outpost.hp
        : offer.allowed
          ? "Площадка доступна"
          : reasons[offer.reason] || "Недоступно";
    }
  }
  function cancelPlacement() {
    const back = placement?.back;
    placement = null;
    document.body.classList.remove("placing");
    $("placement-panel").hidden = true;
    if (back) {
      Object.assign(view.tactical, back.camera);
      $("map-overview").setAttribute("aria-pressed", String(view.tactical.overview));
    }
    $("command-dock").hidden = !dockVisible();
    refreshSelection();
    if (back?.offer && development.shopVisible && development.offers.has(back.offer))
      development.inspect(back.offer);
    if (back?.keyboard) $(back.trigger)?.focus({ preventScroll: true });
    resetInput();
    measureMapArea();
    renderDirty = true;
  }
  function initialPlot(kind, target) {
    // Suggest once, on open. The next pointer move, tap or rotation always
    // uses the exact requested tile. A preview never reserves a worker or ore.
    const options = kind === "condenser"
      ? [[0, 0], [20, -20], [-20, -20], [-20, 20]]
      : kind === "outpost"
        ? [[-240, 80], [240, 80], [-240, -80], [240, -80], [0, -240], [0, 240]]
        : [[-120, -120], [160, -160], [0, -200], [200, -80], [-180, 0], [120, 120]];
    let first;
    for (const [dx, dy] of options) {
      const point = { x: target.x + dx, y: target.y + dy, turn: 0 };
      const result = E.construction.check(state, kind, point);
      if (result.allowed) return { point, result };
      first ??= { point, result };
      if (result.reason === "unexplored" && kind === "condenser" && target === E.hero(state)) break;
    }
    return first;
  }
  function previewPlacement(point, checked = null) {
    if (!placement || !point) return;
    placement.anchor = { x: point.x, y: point.y };
    const p = E.construction.snap(
      placement.kind,
      point.x,
      point.y,
      placement.turn,
    );
    if (!p) return;
    const key = [p.x, p.y, placement.turn, state.economy.alloy, state.t].join(
      ":",
    );
    if (key === placement.key) return;
    placement.key = key;
    placement.point = { x: p.x, y: p.y, turn: placement.turn };
    placement.result = checked || E.construction.check(
      state,
      placement.kind,
      placement.point,
    );
    const o = placement.result;
    $("placement-status").textContent = o.allowed
      ? placement.kind === "outpost"
        ? "Место подходит · золотом — путь дронов к источнику"
        : "Место подходит · зонд придёт после подтверждения"
      : reasons[o.reason] || "Здесь нельзя построить";
    $("placement-rotate").textContent = "Поворот ↺";
    $("placement-rotate").setAttribute(
      "aria-label",
      "Повернуть на 90 градусов. Выход: " +
        ["вниз", "вправо", "вверх", "влево"][placement.turn],
    );
    $("placement-panel").dataset.valid = String(o.allowed);
    $("placement-confirm").disabled = !o.allowed;
    renderDirty = true;
  }
  function framePlot(site, target) {
    // Keep the entire footprint above the panel and clear of the minimap.
    // The usual scale is kept unless the player came from a distant overview
    // or a close-up where the entrance would be offscreen.
    const box = E.construction.rect(site);
    const { x, y, right, bottom } = mapArea;
    const cx = (x + right) / 2, cy = (y + bottom) / 2;
    const height = (box.h / 2 + 68) * .73;
    const maxZoom = Math.min((right - x - 12) / (box.w + 24), (bottom - y) / (2 * height));
    const camera = view.tactical;
    const zoom = camera.zoom = Math.max(.31, Math.min(maxZoom, Math.max(.68, camera.zoom)));
    const half = box.w * zoom / 2 + 6, room = height * zoom;
    const sy = E.clamp(cy + (site.y - target.y) * .365 * zoom, y + room, bottom - room);
    const mini = $("minimap-panel").getBoundingClientRect();
    const left = sy + room > mini.top && sy - room < mini.bottom ? Math.max(x, mini.right + 6) : x;
    const sx = E.clamp(cx + (site.x - target.x) * zoom / 2, Math.min(left + half, right - half), right - half);
    view.focus(site.x, site.y);
    camera.x += (cx - sx) / zoom;
    camera.y += (cy - sy) / (.73 * zoom);
  }
  function beginPlacement(kind) {
    const o = E.construction.availability(state, kind);
    if (!o.allowed) {
      notice(reasons[o.reason] || "Недоступно");
      return;
    }
    $("dialog").close();
    if (mode !== "tactical") setMode("tactical");
    else resetInput();
    // The squad stays selected while its panel is hidden. Cancellation
    // restores the exact framing and offer, even from the map overview.
    const back = {
      camera: { ...view.tactical },
      offer: development.inspected,
      keyboard: document.activeElement?.id === "develop-" + kind && keyboardShop,
      trigger: "develop-" + kind,
    };
    placement = { kind, turn: 0, key: null, point: null, result: null, back };
    document.body.classList.add("placing");
    $("placement-panel").hidden = false;
    $("command-dock").hidden = true;
    $("placement-title").textContent = E.development.items(state)[kind].label;
    $("placement-symbol").dataset.glyph = kind;
    const dimensions = E.construction.shapes[kind];
    $("placement-cost").textContent =
      o.cost + " сплава · " + dimensions.join("×");
    $("placement-help").textContent =
      coarse.matches || innerWidth < 700
        ? "Касание — место · два пальца — камера · подтвердите кнопкой"
        : "ЛКМ — построить · Shift + ЛКМ — несколько · R — поворот · ПКМ / Esc — отмена";
    measureMapArea();
    const target =
      ["outpost", "condenser"].includes(kind)
        ? state.campaign.mines
            .filter(
              (m) =>
                m.id !== "home" &&
                (kind === "condenser" ? m.resource === "matter" : m.resource !== "matter") &&
                m.remaining > 0 &&
                E.explored(state, 0, m) &&
                !state.units.some(
                  (u) => u.kind === kind && u.hp > 0 && u.site === m.id,
                ),
            )
            .sort(
              (a, b) => E.dist(a, E.hero(state)) - E.dist(b, E.hero(state)),
            )[0] || E.hero(state)
        : E.hero(state);
    const { point, result } = initialPlot(kind, target);
    framePlot(result.preview, target);
    previewPlacement(point, result);
    if (back.keyboard)
      $(result.allowed ? "placement-confirm" : "placement-rotate").focus({ preventScroll: true });
    updateUI();
  }
  function confirmPlacement(repeat = false) {
    if (!placement || mode !== "tactical" || storageConflict) return;
    const result = E.purchase(state, placement.kind, placement.point);
    if (!result.allowed) {
      placement.key = null;
      previewPlacement(placement.anchor);
      notice(reasons[result.reason] || "Площадка больше недоступна");
      return;
    }
    placement.back = null;
    const built = state.units.find((u) => u.id === result.buildingId);
    if (repeat) {
      placement.key = null;
      E.refreshRecon(state);
      save();
      updateUI();
      view.add(E.knownEvents(state), settings.reduced);
      state.events = [];
      previewPlacement(placement.anchor);
      notice("Постройка добавлена · Shift + ЛКМ — ещё одна");
      return;
    }
    development.setBuilding();
    selectedBuilding = built.id;
    selected = [built.id];
    selectionVisible = true;
    cancelPlacement();
    E.refreshRecon(state);
    save();
    updateUI();
    view.add(E.knownEvents(state), settings.reduced);
    state.events = [];
    notice("Зонд назначен · стройка начнётся после выхода из паузы");
  }
  $("placement-cancel").onclick = cancelPlacement;
  $("placement-confirm").onclick = () => confirmPlacement();
  $("placement-rotate").onclick = () => {
    if (placement) {
      placement.turn = (placement.turn + 1) % 4;
      previewPlacement(placement.anchor);
    }
  };
  function buy(action, site) {
    if (!state.campaign && site && performance.now() < (siteLocks[site] || 0))
      return;
    state.events = [];
    const result = E.purchase(state, action, site);
    $(state.campaign ? "development-feedback" : "supply-feedback").textContent =
      state.campaign
        ? result.allowed
          ? action === "staff-condenser" ? "Зонды направлены на добычу материи" : action === "repair-drone"
            ? "Зонд назначен · 12 прочности/с · 1 сплава за 8 прочности"
            : action === "stop-repair"
              ? "Зонды возвращаются к добыче"
          : action === "cancel" || action === "cancel-build"
            ? "Возвращено " + -result.cost + " сплава" + (result.matter ? " · " + -result.matter + " материи" : "")
            : action === "assign-builder" ? "Зонд направлен на стройку"
            : state.events.some((event) => event.type === "build") ? "Стройка начата"
            : E.development.items(state)[action] ? "В очереди · " + E.development.items(state)[action].label : "Приказ принят"
          : reasons[result.reason] || "Недоступно"
        : result.allowed
          ? action === "salvage"
            ? "Возвращено 25 сплава"
            : action === "outpost"
              ? "Стройка начнётся после выхода из паузы"
              : action === "hack"
                ? "Модуль готов. Терминал отмечен на карте"
                : "Подкрепление на позиции"
          : reasons[result.reason] || "Недоступно";
    if (result.allowed) {
      if (!state.campaign && site) {
        const operation = state,
          until = performance.now() + 450;
        siteLocks[site] = until;
        // Paused UI no longer polls every frame. Expire the double-tap guard
        // explicitly so an otherwise idle supply panel becomes usable again.
        setTimeout(() => {
          if (state !== operation || siteLocks[site] !== until) return;
          delete siteLocks[site];
          updateUI();
        }, 451);
      }
      sound.start();
      for (const event of E.knownEvents(state)) sound.play(event);
      view.add(E.knownEvents(state), settings.reduced);
      state.events = [];
      save();
    }
    if (!state.campaign) updateSupply();
    updateUI();
    return result;
  }
  account = new SignalAccountPanel($("account-content"), {
    getSave: () => SignalCloudCore.encode(saved || E.snapshot(state)),
    isFresh: () => !saved,
    canApply: () => ["menu", "paused", "tactical"].includes(mode),
    localConflict: () => storageConflict || !!localStore?.stale(),
    applySave: loadOperation,
    back: closeDialog,
  });
  $("storage-load").onclick = async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      if (!consoleReady) await loadConsoleStyles();
      const raw = localStorage.getItem(KEY),
        data = JSON.parse(raw);
      if (!E.restore(data.save))
        throw Error(
          "Новая копия повреждена. Можно сохранить текущую операцию.",
        );
      localStore.replace({ settings, save: saved }); // Back up both versions before choosing.
      storageConflict = false;
      loadOperation(JSON.stringify(data.save));
      lastMode = "tactical";
      closeDialog();
    } catch (e) {
      $("storage-message").textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };
  $("storage-keep").onclick = () => {
    try {
      localStore.replace({ settings, save: saved });
      storageConflict = false;
      closeDialog();
    } catch (e) {
      $("storage-message").textContent =
        "Не удалось записать резервную копию. Освободите место на устройстве.";
    }
  };
  $("supply-back").onclick = closeDialog;
  function openShop(catalogue) {
    returnDeck();
    if (storageConflict) { openDialog("storage"); return; }
    if (!state.campaign) { openDialog("supply"); return; }
    if (mode === "playing") { setMode("tactical"); save(); }
    cancelPointing();
    dockTab = "shop";
    if (catalogue && development.selected !== null) development.setBuilding();
    $("development-feedback").textContent = "";
    refreshSelection();
    development.render();
  }
  $("dock-shop").onclick = () => openShop(true);
  $("shop-shortcuts").addEventListener("click", (e) => {
    const section = e.target.closest("[data-shop]")?.dataset.shop;
    if (!section || placement || storageConflict || !E.construction.enabled(state)) return;
    openShop(true);
    development.openTab(section);
    if (!e.detail) $("develop-tab-" + section)?.focus({ preventScroll: true });
  });
  $("command-dock").addEventListener("pointerdown", () => { keyboardShop = false; });
  $("dock-selection").onclick = () => {
    factory.active = false;
    cancelPointing();
    if ($("command-dock").hasAttribute("data-strip")) {
      combatDetails = !combatDetails;
      keepOrdersOpen = combatDetails && selectedUnits().some(inArmy);
      touchOrders.cancel();
    }
    dockTab = mobileDockView = "selection";
    refreshSelection();
  };
  $("dock-production").onclick = () => { dockTab = "selection"; mobileDockView = "production"; refreshDock(selectedUnits()); };


  function selectArmy() {
    if (placement || storageConflict || $("dialog").open ||
        !["playing", "tactical"].includes(mode) || state.status !== "playing") return false;
    const ids = state.units.filter(u => SignalOrdersUI.fieldTroop(E, state, u)).map(u => u.id);
    if (!ids.length) {
      // Do not leave an old garrison selection armed for the next order.
      if (selectedUnits().some(u => u.care?.garrison)) clearSelection();
      notice(state.units.some(u => E.orders.army(u) && u.care?.garrison)
        ? "Вне гарнизона нет войск" : "Нет доступных войск");
      return false;
    }
    cancelMapGesture();
    keyboardShop = false;
    mobileDockView = dockTab = "selection";
    selectHits(ids, false);
    if (combatDetails && !keepOrdersOpen && mode === "playing" && coarse.matches) {
      combatDetails = false;
      refreshDock();
    }
    measureMapArea();
    renderDirty = true;
    return true;
  }
  function frameSelection() {
    if (mode !== "tactical" || placement || $("dialog").open) return;
    const members = selectedUnits();
    if (!members.length) return;
    cancelMapGesture();
    $("notice").classList.remove("visible");
    measureMapArea();
    const xs = members.map(u => u.x), ys = members.map(u => u.y - E.elevation(u.x, u.y, state));
    const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
    const { x, y, right, bottom } = mapArea;
    const map = $("minimap-panel").getBoundingClientRect();
    const area = (left, top, edge) => ({
      left, top, edge,
      zoom: Math.min((right - left - 38) / (r - l + 128),
        (edge - top - 28) / ((b - t + 114) * .73)),
    });
    // Fit beside the chart or across the full width on its free side.
    // The mobile chart sits above the field, the desktop one near the dock.
    const beside = area(Math.max(x, map.right + 4), y, bottom);
    const across = coarse.matches
      ? area(x, Math.max(y, map.bottom + 4), bottom)
      : area(x, y, Math.min(bottom, map.top - 4));
    const fit = across.zoom > beside.zoom ? across : beside;
    const zoom = E.clamp(fit.zoom, state.front ? .006 : .014, 1.08);
    view.tactical = {
      x: (l + r) / 2 - (fit.left - x) / (2 * zoom),
      y: (t + b) / 2 + ((bottom - fit.edge + y - fit.top) / 2 - 7) / (.73 * zoom),
      zoom, overview: false, frameZoom: zoom, frameIds: members.map(u => u.id),
    };
    view.cameraSettled = false;
    renderDirty = true;
    updateUI();
  }
  $("select-army").onclick = selectArmy;
  let armyTouch, pickedFactories = false;
  $("army-shortcut").addEventListener("pointerdown", (e) => {
    pickedFactories = false;
    armyTouch = e.pointerType === "touch" ? { id: e.pointerId, time: performance.now(), x: e.clientX, y: e.clientY } : null;
  });
  $("army-shortcut").addEventListener("contextmenu", (e) => e.preventDefault());
  $("army-shortcut").addEventListener("pointerup", (e) => {
    if (armyTouch?.id === e.pointerId && performance.now() - armyTouch.time >= 420 &&
        Math.hypot(e.clientX - armyTouch.x, e.clientY - armyTouch.y) < 14) {
      pickedFactories = true;
      selectIndustry();
    }
    armyTouch = null;
  });
  $("army-shortcut").onclick = (e) => {
    if (!pickedFactories || !e.detail) selectArmy();
    pickedFactories = false;
  };
  $("frame-squad").onclick = frameSelection;
  $("follow-scout").onclick = (e) => {
    const squad = selectedUnits(), leader = E.hero(state);
    if (!["playing", "tactical"].includes(mode) || placement || !squad.length || !squad.every(inArmy)) return;
    plan.advance = plan.patrol = plan.appendNext = false;
    cancelMapGesture();
    rallyBuilding = null;
    issueOrder(leader, leader, e.shiftKey);
  };
  $("dialog").addEventListener("close", measureMapArea);
  $("map-overview").onclick = () => {
    if (mode === "playing") {
      setMode("tactical");
      view.tactical.overview = true;
      save();
    } else if (view.tactical.overview)
      view.focus(E.hero(state).x, E.hero(state).y);
    else view.tactical.overview = true;
    view.cameraSettled = false;
    renderDirty = true;
    resetInput();
    updateUI();
    measureMapArea();
  };
  $("map-center").onclick = () => {
    returnDeck();
    combatFocus = null;
    view.focus(E.hero(state).x, E.hero(state).y);
    if (mode === "tactical") resetInput();
    else {
      cancelMiniGesture();
      closeMiniLegend();
    }
    updateUI();
    measureMapArea();
  };
  function miniControls() {
    const center = $("map-center"), inspecting = String(!!combatFocus);
    if (center.dataset.inspecting !== inspecting) {
      center.dataset.inspecting = inspecting;
      center.title = combatFocus ? "Вернуть камеру к разведчику" : "К разведчику";
    }
    const label = $("minimap-fold").firstChild,
      text = settings.minimapFold ? "Показать мини-карту " : "Свернуть мини-карту ";
    if (label.nodeValue !== text) label.nodeValue = text;
  }
  function layoutMiniMap() {
    const el = $("minimap-panel"), dock = $("command-dock"),
      drawer = $("dialog").open,
      folded = !!settings.minimapFold || !$("return-deck").hidden ||
        (mode === "tactical" && view.tactical.overview);
    if (el.dataset.folded !== String(folded)) el.dataset.folded = String(folded);
    // Touch layout is anchored by CSS. A deep queue on a very short screen
    // can still reach the chart, so only then inset the console at the left.
    if (coarse.matches) {
      el.style.removeProperty("bottom");
      miniCanvas.style.removeProperty("height");
      if (el.dataset.dockAligned === "true") el.dataset.dockAligned = "false";
    }
    const bounds = el.getBoundingClientRect(), panel = dock.getBoundingClientRect(),
      beside = coarse.matches && !dock.hidden &&
        panel.top - (mode === "playing" ? 21 : 0) < bounds.bottom + 5;
    dock.toggleAttribute("data-beside-map", beside);
    if (coarse.matches) {
      const row = $("control-groups"),
        indent = !beside && !row.hidden && row.getBoundingClientRect().top < bounds.bottom + 5
          ? Math.max(0, Math.ceil(bounds.right - panel.left + 6)) : 0;
      if (row.style.left !== indent + "px") row.style.left = indent + "px";
    } else {
      $("control-groups").style.removeProperty("left");
      alignMiniToDock(el, bounds, dock, panel);
    }
    const tight = dock.dataset.strip === "compact" && panel.width < 285;
    dock.toggleAttribute("data-tight-strip", tight);
    $("minimap-key").disabled = !!placement || drawer;
    if (!folded) minimap.measure();
    // Include the touch toolbar in the exclusion zone for edge arrows.
    const rect = folded ? null : coarse.matches ? bounds : miniCanvas.getBoundingClientRect();
    if (miniRect?.x !== rect?.x || miniRect?.y !== rect?.y ||
        miniRect?.width !== rect?.width || miniRect?.height !== rect?.height) renderDirty = true;
    miniRect = rect;
    miniControls();
    if (!$("minimap-legend").hidden) positionMiniLegend();
  }
  function alignMiniToDock(el, bounds, dock, panel) {
    const world = E.map(state),
      alongside = !placement && !dock.hidden && panel.left >= bounds.right;
    if (el.dataset.dockAligned !== String(alongside)) el.dataset.dockAligned = String(alongside);
    const placementBox = placement && $("placement-panel").getBoundingClientRect();
    const bottom = placementBox && placementBox.left < bounds.right + 4
      ? Math.max(0, innerHeight - placementBox.top + 8) + "px"
      : alongside ? Math.max(0, innerHeight - panel.bottom) + "px"
      : mode === "tactical" && !dock.hidden && !placement
        ? Math.max(0, innerHeight - panel.top + 10) + "px" : "";
    if (el.style.bottom !== bottom) el.style.bottom = bottom;
    // The canvas fits its map proportionally; resizing the frame never stretches geography.
    // Keep the overview readable and its hit targets fixed while switching
    // between command rows or between the catalogue and a group of soldiers.
    const sideHeight = mode === "tactical" && innerHeight > 500 ? 226 : panel.height;
    const natural = Math.round((bounds.width - 2) * (state.front ? .98 : world.H / world.W));
    const wanted = (alongside ? Math.max(40, sideHeight - $("map-tools").getBoundingClientRect().height - 2)
      : natural) + "px";
    if (miniCanvas.style.height !== wanted) {
      miniCanvas.style.height = wanted;
      minimap.invalidate();
    }
  }
  function positionMiniLegend() {
    const box = $("minimap-legend"),
      p = $("minimap-panel").getBoundingClientRect(),
      r = box.getBoundingClientRect(),
      beside = p.right + r.width + 22 < innerWidth;
    // Anchor the phone legend to the chart, not to the old lower dock.
    if (coarse.matches) {
      box.style.left = E.clamp(beside ? p.right + 8 : p.left, 14, innerWidth - r.width - 14) + "px";
      box.style.top = E.clamp(beside ? p.top : p.bottom + 6, Math.max(14, p.top),
        Math.max(14, innerHeight - r.height - 14)) + "px";
      return;
    }
    box.style.left =
      E.clamp(beside ? p.right + 8 : p.left, 14, innerWidth - r.width - 14) +
      "px";
    box.style.top =
      E.clamp(
        beside ? p.bottom - r.height : p.top - r.height - 8,
        14,
        Math.max(14, innerHeight - r.height - 14),
      ) + "px";
  }
  function closeMiniLegend() {
    $("minimap-legend").hidden = true;
    $("minimap-key").setAttribute("aria-expanded", "false");
  }
  $("minimap-symbols").innerHTML = SignalMiniMap.legend();
  $("minimap-key").onclick = () => {
    const open = $("minimap-legend").hidden;
    $("minimap-legend").hidden = !open;
    $("minimap-key").setAttribute("aria-expanded", String(open));
    if (open) {
      miniControls();
      positionMiniLegend();
    }
  };
  $("minimap-key-close").onclick = () => {
    closeMiniLegend();
    $("minimap-key").focus();
  };
  function foldMiniMap() {
    cancelMiniGesture();
    settings.minimapFold = !settings.minimapFold;
    minimap.invalidate();
    closeMiniLegend();
    measureMapArea();
    renderDirty = true;
    persist();
  }
  $("minimap-fold").onclick = foldMiniMap;
  // Primary clicks must land before opening or folding a surface. Hiding
  // the legend on pointerdown can send the browser's subsequent click to
  // the button beneath it. A second thumb still works while the scout runs.
  for (const id of ["map-overview", "map-center", "minimap-key", "minimap-key-close", "minimap-fold"])
    SignalTouch.secondaryTap($(id), () => mode === "playing" || mode === "tactical");
  document.addEventListener(
    "pointerdown",
    (e) => {
      lastArmyKey = -Infinity;
      if (
        $("minimap-legend").hidden ||
        e.target.closest("#minimap-legend, #minimap-key")
      )
        return;
      closeMiniLegend();
      if (e.target === canvas || e.target === miniCanvas) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  function miniPosition(e) {
    const r = miniCanvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, r };
  }
  function inspectMiniPoint(p) {
    if (!p) return;
    if (mode === "playing") combatFocus = p;
    else view.focus(p.x, p.y);
    edge = null;
    renderDirty = true;
    miniControls();
  }
  function cancelMiniGesture() {
    const drag = miniDrag;
    miniDrag = null;
    if (drag && miniCanvas.hasPointerCapture(drag.id))
      miniCanvas.releasePointerCapture(drag.id);
  }
  miniCanvas.addEventListener("contextmenu", (e) => e.preventDefault());
  miniCanvas.addEventListener("pointerdown", (e) => {
    if (
      miniDrag ||
      !["playing", "tactical"].includes(mode) ||
      ![0, 2].includes(e.button)
    )
      return;
    const p = miniPosition(e);
    miniDrag = {
      id: e.pointerId,
      command: e.button === 2 || orderMode || !!rallyBuilding,
      append: e.shiftKey,
    };
    miniCanvas.setPointerCapture(e.pointerId);
    if (!miniDrag.command) inspectMiniPoint(minimap.point(p.x, p.y));
    e.preventDefault();
    e.stopPropagation();
  });
  miniCanvas.addEventListener("pointermove", (e) => {
    const p = miniPosition(e);
    if (miniDrag?.id === e.pointerId) {
      if (!miniDrag.command) inspectMiniPoint(minimap.point(p.x, p.y));
      e.preventDefault();
    } else {
      const item = minimap.pick(p.x, p.y);
      miniCanvas.title = item
        ? item.label
        : "Касание — обзор · ПКМ — приказ · Home — к разведчику";
    }
  });
  miniCanvas.addEventListener("pointerup", (e) => {
    if (miniDrag?.id !== e.pointerId) return;
    const drag = miniDrag,
      p = miniPosition(e);
    cancelMiniGesture();
    if (
      drag.command &&
      p.x >= 0 &&
      p.y >= 0 &&
      p.x <= p.r.width &&
      p.y <= p.r.height
    ) {
      const point = minimap.point(p.x, p.y),
        hit = minimap.pick(p.x, p.y, e.pointerType === "touch" ? 11 : 8),
        target =
          hit &&
          state.units.find(
            (u) =>
              u.id === hit.unitId &&
              (u.hp > 0 || (u.kind==="carrier"&&state.east?.claimed)) &&
              (!u.team || E.visible(state, 0, u)),
          );
      if (point)
        issueOrder(
          {
            x: E.clamp(point.x, 25, E.map(state).W - 25),
            y: E.clamp(point.y, 25, E.map(state).H - 25),
          },
          target || null,
          drag.append || e.shiftKey,
        );
    }
    e.preventDefault();
    e.stopPropagation();
  });
  for (const type of ["pointercancel", "lostpointercapture"])
    miniCanvas.addEventListener(type, (e) => {
      if (miniDrag?.id === e.pointerId) cancelMiniGesture();
    });
  miniCanvas.addEventListener("keydown", (e) => {
    const delta = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[e.code];
    if (delta) {
      const p = view.world(view.origin.x, view.origin.y);
      inspectMiniPoint({
        x: E.clamp(p.x + delta[0] * 160, 0, E.map(state).W),
        y: E.clamp(p.y + delta[1] * 160, 0, E.map(state).H),
      });
    } else if (e.code === "Home" || (e.code === "Escape" && !selected?.length))
      $("map-center").click();
    else if (e.code === "Enter" || e.code === "Space")
      $("map-overview").click();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  for (const button of document.querySelectorAll("[data-purchase]"))
    button.onclick = () => buy(button.dataset.purchase);
  for (const button of document.querySelectorAll("[data-site]"))
    button.onclick = () => {
      const post = state.units.some(
        (u) =>
          u.kind === "outpost" && u.site === button.dataset.site && u.hp > 0,
      );
      buy(post ? "salvage" : "outpost", button.dataset.site);
    };
  for (const type of ["pointerenter", "pointerdown", "focusin"])
    $("home-actions").addEventListener(type, () => { loadConsoleStyles().catch(() => {}); });
  $("start").onclick = () => begin(false, "frontier-9");
  $("continue").onclick = () => begin(true);
  $("new-game").onclick = $("start").onclick;
  $("start-east").onclick=()=>begin(false,"frontier-10");
  $("start-front").onclick=()=>begin(false,E.front.profile);
  $("tactical").onclick = toggleTactical;
  for (const id of ["tactical", "select-army", "army-shortcut", "order-cancel", "dock-selection",
    "dock-shop", "follow-scout", "dock-factory", "dock-production", "menu-button", "field-journal"])
    SignalTouch.secondaryTap($(id), () => mode === "playing");
  SignalTouch.secondaryTap($("control-groups"), () => mode === "playing", "[data-control-group]");
  SignalTouch.secondaryTap($("squad-plans"), () => mode === "playing", "[data-plan]:not(#plan-advance,#plan-patrol,#plan-undo)");
  SignalTouch.secondaryTap($("plan-undo"), () => mode === "playing");
  SignalTouch.secondaryTap($("squad-pages"), () => mode === "playing", "[data-roster-page]");
  SignalTouch.secondaryTap($("joint-production"), () => mode === "playing", "button");
  SignalTouch.secondaryTap($("selection-content"), () => mode === "playing",
    "[data-member], [data-squad-type], [data-roster-page], [data-roster-view], [data-producer-page]");
  $("collapse-deck").onclick = (event) => collapseDeck(event.detail === 0);
  $("return-deck").onclick = (event) => returnDeck(event.detail === 0);
  $("pause-journal").onclick = () => { if (state.arc || state.front) openDialog("tasks"); };
  $("field-journal").onclick = () => {
    if((state.arc || state.front) && !placement && ["playing","tactical"].includes(mode))
      openDialog("tasks",$("field-journal"));
  };
  function toggleOrder(source, shift) {
    if (source === $("plan-advance") || source === $("plan-patrol")) return planAction(source.dataset.plan, shift);
    cancelMapGesture();
    if (plan.advance || plan.patrol) {
      plan.advance = plan.patrol = plan.appendNext = false;
      orderMode = true;
    } else {
      orderMode = !orderMode;
      if (!orderMode) plans.cancel();
    }
    rallyBuilding = null;
    refreshSelection();
  }
  const touchOrders = SignalTouch.orderPad({
    button: $("order-move"), alternate: $("plan-advance"), patrol: $("plan-patrol"), marker: $("touch-order"),
    canStart: (button) => !placement && !storageConflict && (!button || !mapPointers.size) &&
      (mode === "tactical" || mode === "playing"),
    top: () => mapArea?.y || 0,
    onMap(x, y) {
      const hit = document.elementFromPoint(x, y);
      return hit === canvas || (mode === "playing" && !!hit?.closest(".stick"));
    },
    read(e, source) {
      const advance = source ? source === $("plan-advance") : plan.advance,
        patrol = source ? source === $("plan-patrol") : plan.patrol;
      const members = selectedUnits(), target = patrol || advance ? null : orderTargetAt(e);
      const point = target || view.world(e.clientX, e.clientY), map = E.map(state),
        valid = point.x >= 24 && point.y >= 24 && point.x <= map.W - 24 && point.y <= map.H - 24,
        at = target ? view.screen(target.x, target.y) : { x: e.clientX, y: e.clientY };
      const label = !valid ? ["blocked", "За картой"]
        : advance ? ["advance", "С боем"]
        : patrol ? ["patrol", "Патруль"]
        : rallyBuilding || selectedBuilding ? ["move", "Точка сбора"]
        : orderLabel(target, members) || ["move", "Идти"];
      return { x: at.x, y: at.y, text: label[1], kind: label[0], valid, point, target, advance, patrol };
    },
    commit: ({point, target, advance, patrol}) => issueOrder(point, target, false, advance, patrol),
    toggle: toggleOrder,
  });
  $("order-cancel").onclick = () => {
    cancelMapGesture();
    if (orderMode || rallyBuilding) {
      cancelPointing();
      refreshSelection();
    } else clearSelection();
  };
  $("menu-button").onclick = () => openDialog("pause", $("menu-button"));
  $("resume").onclick = closeDialog;
  $("close-dialog").onclick = closeDialog;
  $("help-back").onclick = closeDialog;
  $("settings-back").onclick = closeDialog;
  $("restart").onclick = () => {
    const profile = state.campaign?.id;
    // Saves older than the operation selector keep their original restart destination.
    const legacy = mission === "east" ? "frontier-10" : "frontier-9";
    return begin(false, ["frontier-9", "frontier-10", E.front.profile].includes(profile) ? profile : legacy);
  };
  $("retry").onclick = $("restart").onclick;
  $("to-home").onclick = home;
  $("result-home").onclick = home;
  for (const button of document.querySelectorAll("[data-open]"))
    button.onclick = () => openDialog(button.dataset.open, button);
  for (const link of document.querySelectorAll("a[data-renderer]")) {
    link.onclick = (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (link.hasAttribute("aria-current")) return;
      const target = new URL(link.href);
      target.hash = "graphics-" + lastMode;
      location.assign(target.href);
    };
  }
  // The arrow keys switch nearby sections. Tab keeps its normal dialog traversal.
  document.addEventListener("keydown", (event) => {
    const list = event.target.closest?.('[role="tablist"]');
    if (!list || !event.target.matches('[role="tab"]')) return;
    if (list.closest("#development-panel") && event.key === "ArrowDown") {
      event.preventDefault();
      keyboardShop = true;
      const catalogue = list.parentElement.querySelector(".shop-scroll");
      (catalogue?.querySelector(".command-tile:enabled") || catalogue?.querySelector(".offer-info"))?.focus();
      return;
    }
    if (
        !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key) ||
        event.altKey || event.metaKey || event.ctrlKey) return;
    const tabs = [...list.querySelectorAll('[role="tab"]')].filter((tab) => !tab.hidden && !tab.disabled);
    const i = tabs.indexOf(event.target);
    if (i < 0) return;
    if (list.closest("#development-panel")) keyboardShop = true;
    const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs.at(-1)
      : tabs[(i + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    event.preventDefault();
    next.click();
    document.getElementById(next.id)?.focus({ preventScroll: true });
  });
  $("dialog").addEventListener("cancel", (e) => {
    e.preventDefault();
    closeDialog();
  });
  function updateVolumeControl() {
    $("volume").value = settings.volume;
    $("volume").style.setProperty("--volume", settings.volume + "%");
    $("volume-value").textContent = settings.volume + "%";
  }
  $("volume").oninput = (e) => {
    settings.volume = +e.target.value;
    updateVolumeControl();
    sound.update(E.observe(state), mode, settings.volume);
    persist();
  };
  $("volume").onchange = () => {
    sound.start().then(() => sound.play({ type: "order", x: E.hero(state).x }));
  };
  $("motion").onchange = (e) => {
    settings.reduced = e.target.checked;
    document.body.classList.toggle("reduced-motion", settings.reduced);
    persist();
  };
  function updateTouchSettings() {
    $("touch-left").checked = settings.leftHand;
    $("touch-assist").checked = settings.assist;
    $("hud").toggleAttribute("data-left-hand", settings.leftHand && coarse.matches);
    $("touch-controls").style.setProperty("--stick-range", settings.travel + "px");
    for (const button of $("touch-options").querySelectorAll("[data-travel]"))
      button.setAttribute("aria-pressed", String(Number(button.dataset.travel) === settings.travel));
  }
  for (const [id, key] of [["touch-assist", "assist"], ["touch-left", "leftHand"]])
    $(id).onchange = e => {
      settings[key] = e.target.checked;
      updateTouchSettings();
      persist();
    };
  $("touch-options").addEventListener("click", e => {
    const button = e.target.closest("button[data-travel]");
    if (!button) return;
    settings.travel = Number(button.dataset.travel);
    updateTouchSettings();
    persist();
  });
  updateTouchSettings();
  coarse.addEventListener("change", () => {
    resetInput();
    updateTouchSettings();
    if (mode === "playing" || mode === "tactical") {
      updateUI();
      measureMapArea();
      renderDirty = true;
    }
  });
  for (const action of ["dash", "reload"]) {
    const button = $(action);
    let lastTouch = -Infinity;
    button.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" || mode !== "playing" || button.disabled)
        return;
      // Secondary fingers do not reliably produce a compatibility click.
      // Each action owns its pointer independently of both sticks.
      lastTouch = performance.now();
      input[action] = true;
      actionPointers.set(e.pointerId, button);
      button.setPointerCapture(e.pointerId);
      button.classList.add("pressed");
      e.preventDefault();
    });
    button.addEventListener("click", (e) => {
      if (e.detail !== 0 && performance.now() - lastTouch < 700) return;
      if (mode === "playing" && !button.disabled) input[action] = true;
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
      button.addEventListener(type, (e) => {
        if (actionPointers.get(e.pointerId) !== button) return;
        actionPointers.delete(e.pointerId);
        button.classList.remove("pressed");
        if (button.hasPointerCapture(e.pointerId))
          button.releasePointerCapture(e.pointerId);
      });
  }
  $("interact").addEventListener("pointerdown", (e) => {
    if (mode === "playing" && e.button === 0 && !e.currentTarget.disabled) {
      input.interact = true;
      actionPointers.set(e.pointerId, e.currentTarget);
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    $("interact").addEventListener(type, (e) => {
      actionPointers.delete(e.pointerId);
      input.interact = false;
    });
  $("interact").addEventListener("keydown", (e) => {
    if (["Enter", "Space"].includes(e.code)) {
      e.preventDefault(); e.stopPropagation();
      if (mode === "playing" && !e.currentTarget.disabled) input.interact = true;
    }
  });
  $("interact").addEventListener("keyup", (e) => {
    if (["Enter", "Space"].includes(e.code)) { e.preventDefault(); input.interact = false; }
  });
  $("interact").addEventListener("blur", () => { input.interact = false; });
  function fieldEvent(type, handler) {
    canvas.addEventListener(type, handler);
    // Touch zones cover the field on small/hybrid screens. A connected mouse
    // still uses the field controls; it must not become a virtual joystick.
    for (const id of ["move-stick", "aim-stick"])
      $(id).addEventListener(type, (e) => {
        if (e.pointerType !== "touch" || type === "contextmenu") handler(e);
      });
  }
  fieldEvent("contextmenu", (e) => e.preventDefault());
  // The field handles taps on pointerup. Mark it as a click target too, so
  // Chromium doesn't retarget a tap next to the HUD to a nearby button.
  const fieldSurfaces = [canvas, $("move-stick"), $("aim-stick")];
  for (const target of fieldSurfaces) target.addEventListener("click", (e) => e.preventDefault());
  // Pointerup can resize the panel under the finger. A second compatibility
  // click at the old coordinates would recall a group or buy an item.
  for (const target of [...fieldSurfaces, $("order-move"), $("plan-advance"), $("plan-patrol")])
    target.addEventListener("touchend", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  function selectionAt(e) {
    const resource = resourceAt(e);
    if (resource) return resource;
    const troop = troopAt(e), building = buildingAt(e);
    if (!troop || !building) return troop || building;
    // Large touch slop on a nearby worker should not steal a building tap.
    const p = view.screen(troop.x, troop.y);
    return Math.hypot(p.x - e.clientX, p.y - e.clientY - 8 * view.camera.scale) <=
      Math.max(8, E.C[troop.kind].r * view.camera.scale) ? troop : building;
  }
  function buildingAt(e) {
    if (!state.campaign) return null;
    if (
      mode === "playing" &&
      state.units.some((u) => {
        if (!u.team || u.hp <= 0 || !E.visible(state, 0, u)) return false;
        const p = view.screen(u.x, u.y);
        return (
          Math.hypot(e.clientX - p.x, e.clientY - p.y) <
          Math.max(16, E.C[u.kind].r * view.camera.scale)
        );
      })
    )
      return null;
    const pad = e.pointerType === "touch" ? 22 : 14;
    return state.units
      .filter(
        (u) =>
          !u.team &&
          u.hp > 0 &&
          ["base", "outpost", "barracks", "foundry", "arsenal", "bunker", "logistics", "condenser"].includes(
            u.kind,
          ),
      )
      .map((u) => {
        const p = view.screen(u.x, u.y);
        const worldPoint = view.world(e.clientX, e.clientY),
          box = u.construction && E.construction.rect(u);
        return {
          u,
          d:
            box &&
            worldPoint.x >= box.x &&
            worldPoint.x <= box.x + box.w &&
            worldPoint.y >= box.y &&
            worldPoint.y <= box.y + box.h
              ? 0
              : Math.hypot(
                  e.clientX - p.x,
                  (e.clientY - p.y + 10 * view.camera.scale) / 0.85,
                ),
          r: Math.max(pad, E.C[u.kind].r * view.camera.scale),
        };
      })
      .filter((v) => v.d <= v.r)
      .sort((a, b) => a.d - b.d)[0]?.u;
  }
  let openingClick = false;
  addEventListener(
    "pointerdown",
    () => {
      openingClick = false;
    },
    true,
  );
  addEventListener(
    "click",
    (e) => {
      // A panel opened on pointerup can appear under that same finger. Consume
      // its compatibility click; a new pointerdown immediately allows a new tap.
      if (!openingClick || e.detail === 0) return;
      openingClick = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  function openBuilding(u) {
    openingClick = true;
    cancelPointing();
    if (mode === "tactical") dockTab = "shop";
    development.select(u.id);
  }
  function restorePlot(p) {
    if (p.plot && placement === p.plot.site && placement.turn === p.plot.turn)
      previewPlacement(p.plot.anchor, p.plot.result);
    p.plot = null;
  }
  function edgeAt(e) {
    const margin = e.pointerType === "touch" ? 30 : 24;
    return {
      x: e.clientX < margin ? -1 : e.clientX > innerWidth - margin ? 1 : 0,
      y: e.clientY < margin ? -1 : e.clientY > innerHeight - margin ? 1 : 0,
    };
  }
  fieldEvent("pointermove", (e) => {
    if (
      buildingPress?.id === e.pointerId &&
      Math.hypot(e.clientX - buildingPress.x, e.clientY - buildingPress.y) > 9
    )
      buildingPress.moved = true;
    const p = mapPointers.get(e.pointerId);
    if (p?.kind === "order" && e.pointerType === "touch") {
      touchOrders.move(e);
      e.preventDefault();
      return;
    }
    if (mode === "tactical" && p) {
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (Math.hypot(p.x - p.startX, p.y - p.startY) > 9) p.moved = true;
      if (mapPointers.size > 1) {
        renderDirty = true;
        const [a, b] = mapPointers.values();
        if (pinch) view.pinchAt(pinch, a, b);
        edge = null;
      } else if (p.kind === "placement") {
        if (!p.plot || p.moved) previewPlacement(view.world(e.clientX, e.clientY));
      } else if (p.kind === "select") paintSelection();
      else if (p.kind === "pan" && p.moved) {
        renderDirty = true;
        view.pan(-dx / view.camera.scale, -dy / (view.camera.scale * 0.73));
        edge = null;
      } else if (p.kind === "edge") edge = edgeAt(e);
      e.preventDefault();
      return;
    }
    if (orderDrag?.id === e.pointerId) {
      orderDrag.x = E.clamp(e.clientX, 0, innerWidth);
      orderDrag.y = E.clamp(e.clientY, 0, innerHeight);
      if (
        Math.hypot(
          orderDrag.x - orderDrag.startX,
          orderDrag.y - orderDrag.startY,
        ) > 8
      )
        orderDrag.moved = true;
      paintSelection();
      e.preventDefault();
      return;
    }
    if (placement && e.pointerType !== "touch" && !mapPointers.size)
      previewPlacement(view.world(e.clientX, e.clientY));
    if (mode === "tactical" && e.pointerType !== "touch" && !mapPointers.size) {
      edge = edgeAt(e);
      if (selected.length && !placement && !edge.x && !edge.y && !orderDrag)
        hoverPoint = { clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType };
      else clearOrderPreview();
    } else if (mode === "playing" && e.pointerType !== "touch") {
      if (e.pointerId === firePointer && !(e.buttons & 1)) firePointer = null;
      // Only retain the latest position. The browser draws the native reticle;
      // terrain projection and the scout's turn belong to the simulation frame.
      mousePoint = { x: e.clientX, y: e.clientY };
    }
  });
  canvas.addEventListener("pointerleave", () => {
    clearOrderPreview();
    if (!mapPointers.size) edge = null;
  });
  fieldEvent("pointerdown", (e) => {
    // A second touch on the map cancels a held order button. Never turn
    // that contact into a new selection or commit to the old selection.
    if (e.pointerType === "touch" && touchOrders.fromButton) {
      touchOrders.cancel();
      e.preventDefault();
      return;
    }
    if ((mode === "tactical" || (mode === "playing" && (orderMode || rallyBuilding) && e.button === 0)) && [0, 1, 2].includes(e.button)) {
      if (placement && e.button === 2) {
        cancelPlacement();
        e.preventDefault();
        return;
      }
      const touch = e.pointerType === "touch",
        boundary = edgeAt(e);
      const kind =
        e.button === 1
          ? "pan"
          : placement
            ? "placement"
            : e.button === 2 || orderMode || rallyBuilding
              ? "order"
              : touch && !(state.front && view.camera.scale<.125) &&
                  (boundary.x || boundary.y) &&
                  !troopAt(e) &&
                  !buildingAt(e)
                ? "edge"
                : "select";
      const p = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
        kind,
        button: e.button,
        add: e.shiftKey || e.ctrlKey || e.metaKey,
        append: e.shiftKey,
        buildingsOnly: e.altKey,
      };
      // On an occupied edge a tap still selects the unit. A deliberate hold
      // takes over only if a box drag or a second finger hasn't started.
      if (touch && kind === "select" && (boundary.x || boundary.y) && !view.tactical.overview)
        p.edgeHold = performance.now() + 280;
      mapPointers.set(e.pointerId, p);
      edge = kind === "edge" ? boundary : null;
      if (mapPointers.size > 1) {
        touchOrders.cancel();
        cancelSelection(false);
        for (const v of mapPointers.values()) {
          restorePlot(v);
          v.kind = "pan";
          v.moved = true;
        }
        const [a, b] = mapPointers.values();
        pinch = view.beginPinch(a, b);
        edge = null;
      } else if (kind === "placement") {
        // A second finger can arrive after the first has already moved.
        // Never displace the proposed plot on pinch or system cancellation.
        if (touch) p.plot = { site: placement, anchor: placement.anchor, turn: placement.turn, result: placement.result };
        else previewPlacement(view.world(e.clientX, e.clientY));
      } else if (kind === "select") orderDrag = p;
      else if (kind === "order" && touch) touchOrders.start(e, false);
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    if (mode === "playing" && e.button === 2 && e.pointerType !== "touch") {
      cancelSelection();
      orderDrag = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        moved: false,
        add: e.ctrlKey || e.metaKey || e.shiftKey,
        append: e.shiftKey,
        buildingsOnly: e.altKey,
      };
      edge = null;
      firePointer = pendingShot = null;
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    const entity = mode === "playing" && e.button === 0 && (e.altKey ? buildingAt(e) : selectionAt(e));
    if (entity) {
      buildingPress = {
        id: e.pointerId,
        unit: entity,
        x: e.clientX,
        y: e.clientY,
        moved: false,
        add: e.shiftKey || e.ctrlKey || e.metaKey,
      };
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
    } else if (
      mode === "playing" &&
      e.button === 0 &&
      e.pointerType !== "touch"
    ) {
      mousePoint = { x: e.clientX, y: e.clientY };
      aim = view.aim(e.clientX, e.clientY, E.hero(state));
      // Press and release can both arrive before the next simulation step.
      // A released shot keeps the clicked bearing even if the cursor moves.
      firePointer = e.pointerId;
      pendingShot = aim;
      canvas.setPointerCapture(e.pointerId);
    }
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    fieldEvent(type, (e) => {
      const p = mapPointers.get(e.pointerId);
      if (p) {
        mapPointers.delete(e.pointerId);
        if (orderDrag === p) cancelSelection(false);
        if (p.plot && (type !== "pointerup" || !onField(e))) restorePlot(p);
        pinch = mapPointers.size > 1 ? view.beginPinch(...mapPointers.values()) : null;
        edge = null;
        if (canvas.hasPointerCapture(e.pointerId))
          canvas.releasePointerCapture(e.pointerId);
        if (p.kind === "order" && e.pointerType === "touch") touchOrders.finish(e);
        else if (type === "pointerup" && (mode === "tactical" || (mode === "playing" && p.kind === "order")) && onField(e)) {
          if (p.kind === "placement") {
            previewPlacement(view.world(e.clientX, e.clientY));
            if (e.pointerType !== "touch" && !p.moved)
              confirmPlacement(e.shiftKey);
          } else if (p.kind === "select") finishSelection(p, e);
          else if (p.kind === "order" && !p.moved)
            issueOrder(view.world(e.clientX, e.clientY), orderTargetAt(e), p.append || e.shiftKey);
        }
        e.preventDefault();
        return;
      }
      if (orderDrag?.id === e.pointerId) {
        const d = orderDrag;
        cancelSelection();
        if (type === "pointerup" && e.button === 2 && mode === "playing")
          finishSelection(d, e);
        e.preventDefault();
        return;
      }
      if (firePointer === e.pointerId) {
        firePointer = null;
        if (type !== "pointerup") pendingShot = null;
      }
      const press = buildingPress;
      if (press?.id === e.pointerId) {
        buildingPress = null;
        if (
          type === "pointerup" &&
          !press.moved &&
          mode === "playing" &&
          onField(e)
        )
          selectEntity(press.unit, e, press.add);
      }
    });
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (mode !== "tactical") return;
      e.preventDefault();
      if (mapPointers.size || orderDrag) {
        cancelMapGesture();
        return;
      }
      view.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
      edge = null;
    },
    { passive: false },
  );
  function clearStick(stick, el) {
    const pointer = stick.id;
    stick.id = null;
    stick.x = stick.y = 0;
    stick.active = stick.firing = stick.pending = false;
    stick.lock = stick.building = null;
    if (stick === aimStick) $("aim-guide").hidden = true;
    el.classList.remove("active", "engaged", "firing");
    for (const key of ["--base-x", "--base-y", "--stick-x", "--stick-y"])
      el.style.removeProperty(key);
    if (pointer !== null && el.hasPointerCapture(pointer))
      el.releasePointerCapture(pointer);
  }
  function aimByTouch(stick, tap) {
    return SignalTouch.bearing(E, state, view, stick, settings.assist, tap);
  }
  for (const [id, stick, isAim] of [
    ["move-stick", moveStick, false],
    ["aim-stick", aimStick, true],
  ]) {
    const el = $(id);
    function paint() {
      el.style.setProperty("--stick-x", stick.visualX + "px");
      el.style.setProperty("--stick-y", stick.visualY + "px");
      el.classList.toggle("active", stick.active);
      if (isAim) el.classList.toggle("firing", stick.firing);
    }
    function move(e) {
      if (e.pointerId !== stick.id) return;
      // The base belongs to the first contact, even across the centre line.
      const firing = stick.firing;
      SignalTouch.deflect(stick, e.clientX, e.clientY, isAim);
      if (isAim) {
        if (!stick.active) stick.lock = null;
        if (stick.firing !== firing) stick.pending = stick.firing;
      }
      paint();
      e.preventDefault();
    }
    el.addEventListener("pointerdown", (e) => {
      if (mode !== "playing" || e.pointerType !== "touch" || stick.id !== null || e.button !== 0) return;
      if (!isAim) {
        combatFocus = null;
        miniControls();
      }
      const r = el.getBoundingClientRect(), knob = el.querySelector("span").getBoundingClientRect();
      // An ally moving behind the visible knob must not intercept quick fire.
      const onKnob = Math.hypot(e.clientX - knob.x - knob.width / 2,
        e.clientY - knob.y - knob.height / 2) <= knob.width / 2;
      Object.assign(stick, {
        id: e.pointerId,
        cx: e.clientX,
        cy: e.clientY,
        radius: settings.travel,
        building: onKnob ? null : selectionAt(e),
        firing: false,
        pending: false,
        lock: null,
        started: performance.now(),
        used: false,
        visualX: 0,
        visualY: 0,
        x: 0,
        y: 0,
        active: false,
      });
      mousePoint = null;
      el.style.setProperty("--base-x", stick.cx - r.x + "px");
      el.style.setProperty("--base-y", stick.cy - r.y + "px");
      el.classList.add("engaged");
      el.setPointerCapture(e.pointerId);
      paint();
      e.preventDefault();
    });
    el.addEventListener("pointermove", move);
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
      el.addEventListener(type, (e) => {
        if (stick.id !== e.pointerId) return;
        const tap =
          type === "pointerup" &&
          !stick.used &&
          performance.now() - stick.started < 250 &&
          mode === "playing";
        const building =
          tap && stick.building && selectionAt(e)?.id === stick.building.id
            ? stick.building
            : null;
        if (type === "pointerup" && isAim && mode === "playing" && !building &&
            (tap || stick.pending)) {
          // A fast flick may begin and end between two simulation steps.
          // Preserve its bearing exactly once, never on a cancelled contact.
          aim = aimByTouch(stick.pending ? stick : null, tap ? e : null);
          mousePoint = null;
          pendingShot = aim;
        }
        clearStick(stick, el);
        if (building) selectEntity(building, e);
        e.preventDefault();
      });
  }
  addEventListener("keydown", (e) => {
    if (!e.code.startsWith("Shift")) pendingDash = null;
    if (e.code !== "F2" && e.key !== "F2") lastArmyKey = -Infinity;
    if (e.defaultPrevented || e.isComposing ||
      (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]') && e.code !== "Escape")) return;
    if ($("dialog").open) return;
    if ((e.code === "F3" || e.key === "F3") && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
        ["playing", "tactical"].includes(mode) && !placement) {
      e.preventDefault();
      if (!e.repeat) selectIndustry();
      return;
    }
    if ((e.code === "F1" || e.key === "F1") && !e.altKey && !e.ctrlKey && !e.metaKey &&
        ["playing", "tactical"].includes(mode) && !placement) {
      e.preventDefault();
      if (!e.repeat) clearSelection();
      return;
    }
    if ((e.code === "F2" || e.key === "F2") && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
        ["playing", "tactical"].includes(mode) && !placement && !storageConflict) {
      e.preventDefault();
      if (!e.repeat) {
        const now = performance.now();
        const focus = mode === "tactical" && now - lastArmyKey <= 440;
        const picked = selectArmy();
        if (picked && focus) frameSelection();
        lastArmyKey = picked && mode === "tactical" && !focus ? now : -Infinity;
      }
      return;
    }
    if (e.code === "Escape" && !$("return-deck").hidden) {
      e.preventDefault();returnDeck(true);return;
    }
    if (["playing", "tactical"].includes(mode) && !placement && !storageConflict &&
        !e.altKey && !e.metaKey && !e.ctrlKey && selected?.length && (!keyboardShop || e.code === "KeyG")) {
      const action = ({ KeyG: "page", KeyV: "split", KeyT: "advance", KeyP: "patrol", KeyH: "treat", KeyX: "stop", KeyZ: "undo" })[e.code];
      if (action && selectedUnits().every((u) => inArmy(u) || u.kind === "drone")) {
        e.preventDefault();
        if (!e.repeat) {
          if (mode === "playing" && coarse.matches && (action === "advance" || action === "patrol" || action === "page")) combatDetails = true;
          if (mode === "tactical" && dockTab === "shop") dockTab = "selection";
          planAction(action, e.shiftKey);
        }
        return;
      }
    }
    if (e.code === "KeyJ" && !e.ctrlKey && !e.metaKey && !e.altKey && !placement &&
        (state.arc || state.front) && ["playing","tactical"].includes(mode)) {
      e.preventDefault();
      if (!e.repeat) $("field-journal").click();
      return;
    }
    if (e.code === "KeyB" && !e.altKey && !e.ctrlKey && !e.metaKey && !placement &&
        ["playing", "tactical"].includes(mode)) {
      e.preventDefault();
      if (!e.repeat) {
        $("dock-shop").click();
        keyboardShop = true;
        $("development-panel").querySelector('[role="tab"][aria-selected="true"]')?.focus();
      }
      return;
    }
    if (e.code === "Escape" && !$("minimap-legend").hidden) {
      closeMiniLegend();
      $("minimap-key").focus();
      e.preventDefault();
      return;
    }
    if (
      e.code === "KeyM" &&
      !e.ctrlKey &&
      !e.metaKey &&
      ["playing", "tactical"].includes(mode) &&
      !$("dialog").open
    ) {
      e.preventDefault();
      if (!e.repeat) foldMiniMap();
      return;
    }
    if (placement && ["Escape", "KeyR"].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) {
        if (e.code === "Escape") cancelPlacement();
        else $("placement-rotate").click();
      }
      return;
    }
    if (e.code === "Escape" && (orderDrag || mapPointers.size)) {
      cancelMapGesture();
      e.preventDefault();
      return;
    }
    if (e.code === "Escape" && (rallyBuilding || orderMode)) {
      cancelPointing();
      refreshSelection();
      e.preventDefault();
      return;
    }
    if (e.code === "Escape" && development.inspected) {
      e.preventDefault();
      development.closeProfile(true);
      return;
    }
    if (e.code === "Tab" && mode === "tactical" && (keyboardShop || e.target.closest?.("#shop-inspector")) && e.target.closest?.("#command-dock")) return;
    if (e.repeat && ["Tab", "Escape"].includes(e.code)) {
      e.preventDefault();
      return;
    }
    if (mode === "menu") return;
    if (e.code === "Escape") {
      e.preventDefault();
      if (selectedBuilding || selectedUnits().length) {
        clearSelection();
        return;
      }
      openDialog("pause");
      return;
    }
    if (e.code === "Tab") {
      e.preventDefault();
      toggleTactical();
      return;
    }
    if (["playing", "tactical"].includes(mode) && !e.altKey) {
      const number = /^(?:Digit|Numpad)([0-9])$/.exec(e.code)?.[1];
      if (number !== undefined && placement) {
        e.preventDefault();
        return;
      }
      if (number !== undefined && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (!e.repeat) assignGroup(Number(number), e.shiftKey);
        return;
      }
      if (number !== undefined && controlGroups.has(Number(number))) {
        e.preventDefault();
        if (!e.repeat) recallGroup(Number(number), e.shiftKey);
        return;
      }
    }
    if (mode === "tactical") {
      if (
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
        ].includes(e.code)
      ) {
        e.preventDefault();
        keys.add(e.code);
      }
      return;
    }
    if (
      [
        "KeyW",
        "KeyA",
        "KeyS",
        "KeyD",
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "ShiftLeft",
        "ShiftRight",
        "KeyR",
        "KeyE",
      ].includes(e.code)
    ) {
      e.preventDefault();
      keys.add(e.code);
      if (
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
        ].includes(e.code)
      ) {
        combatFocus = null;
        miniControls();
      }
      // With a selection, Shift is also a chord. A solo tap still dashes,
      // but never spend a dash on a queued order or a group shortcut.
      if (e.code.startsWith("Shift") && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (selected?.length || controlGroups.size) pendingDash = e.code;
        else input.dash = true;
      }
      if (e.code === "KeyR" && !e.repeat) input.reload = true;
    }
  });
  addEventListener("pointerdown", () => { pendingDash = null; }, { capture: true, passive: true });
  addEventListener("keyup", (e) => {
    keys.delete(e.code);
    if (pendingDash === e.code) {
      if (mode === "playing" && !$("dialog").open) input.dash = true;
      pendingDash = null;
    }
  });
  function background() {
    resetInput();
    if (["playing", "tactical"].includes(mode)) openDialog("pause");
  }
  addEventListener("blur", background);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) background();
  });
  addEventListener("pagehide", () => {
    save();
    sound.stop();
  });
  addEventListener("resize", () => {
    delete view.tactical.anchorY;
    view.resize();
    resetInput();
    if (mode === "tactical" || mode === "playing") updateUI();
    measureMapArea();
    const framed = view.tactical.frameIds;
    if (framed && mode === "tactical" && !view.tactical.overview && !placement &&
        selected?.length === framed.length && framed.every(id => selected.includes(id)))
      frameSelection();
    renderDirty = true;
  });
  // A paused map needs a new frame only after interaction, a UI change,
  // camera easing, or an order acknowledgement. Keep input listeners alive.
  for (const type of [
    "pointerdown",
    "pointerup",
    "pointercancel",
    "wheel",
    "keydown",
    "keyup",
    "click",
    "input",
    "change",
  ])
    addEventListener(
      type,
      () => {
        if (hoverPoint || !orderPreview.hidden) clearOrderPreview();
        renderDirty = true;
      },
      { capture: true, passive: true },
    );
  function tick(now) {
    requestAnimationFrame(tick);
    const elapsed = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    if (document.hidden) return;
    if (mode === "tactical") {
      if (orderDrag?.edgeHold && !orderDrag.moved && now >= orderDrag.edgeHold) {
        const p = orderDrag;
        const boundary = edgeAt({ pointerType: "touch", clientX: p.x, clientY: p.y });
        if (boundary.x || boundary.y) {
          p.kind = "edge";
          edge = boundary;
          cancelSelection(false);
        }
      }
      let dx =
          (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
          (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0),
        dy =
          (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) -
          (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0);
      if (edge && !orderDrag && !view.tactical.overview) {
        dx += edge.x;
        dy += edge.y;
      }
      const d = Math.hypot(dx, dy);
      if (d && !orderDrag) {
        renderDirty = true;
        view.pan(
          ((dx / d) * 520 * elapsed) / view.camera.scale,
          ((dy / d) * 520 * elapsed) / (view.camera.scale * 0.73),
        );
        for (const p of mapPointers.values()) p.moved = true;
      }
    }
    if (mode === "playing") {
      acc += elapsed;
      if (mousePoint && !aimStick.active)
        aim = view.aim(mousePoint.x, mousePoint.y, E.hero(state));
      while (acc >= E.DT && state.status === "playing") {
        const mx =
            (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
            (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0),
          my =
            (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) -
            (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0);
        if (aimStick.active) {
          aim = aimByTouch(aimStick);
          aimStick.pending = false;
        }
        const strength = Math.hypot(moveStick.x, moveStick.y),
          projected = Math.hypot(moveStick.x, moveStick.y / 0.73) || 1;
        const held = firePointer !== null || aimStick.firing;
        // Interpolation needs only the two most recent simulation states.
        if (acc - E.DT < E.DT) view.captureStep?.(state);
        E.step(state, {
          x: mx + (moveStick.x / projected) * strength,
          y: my + (moveStick.y / 0.73 / projected) * strength,
          aim: held || !pendingShot ? aim : pendingShot,
          fire: held || !!pendingShot,
          dash: input.dash,
          reload: input.reload,
          interact: input.interact || keys.has("KeyE"),
        });
        // Buffer at most one tap in the last three ticks of the firing
        // interval. Never queue a second round after a shot or across a reload.
        if (pendingShot) {
          const h = E.hero(state);
          if (!h.cool || h.cool > 3 * E.DT || state.reload || h.care ||
              input.interact || keys.has("KeyE")) pendingShot = null;
        }
        input.dash = input.reload = false;
        const events = E.knownEvents(state);
        for (const e of events) {
          if (e.type !== "end" && !(e.type === "front-link" && e.stage === 5)) sound.play(e);
          if(e.type.startsWith("archive-") || e.type==="field-task" || e.type==="front-link"){save();lastSaved=now;}
          if(e.type==="front-link" && e.stage<5)
            notice(E.front.stages[e.stage-1].name+" на связи · "+E.front.stages[e.stage].action);
          if(e.type==="front-warning")
            notice("Перехват · "+E.front.bases[e.index].name+" → "+E.front.targetName(e,E.living(state,"base")));
          if(e.type === "archive-open")notice("Цитадель подавлена. Восточный шлюз открыт — заберите носитель архива");
          if(e.type === "archive-warning")notice("Восточный двор готовит колонну. Можно подавить производство");
          if(e.type === "archive-claimed")notice("Носитель готов. Выберите маршрут и прикажите двигаться к доку");
          if (e.type === "collect") notice("Сплав +" + e.amount);
          if (e.type === "field-task") notice(journal.event(e));
          if (e.type === "raid")
            notice(
              "Обнаружено подкрепление · " +
                ({ north: "север", south: "юг", east: "восток" }[e.sector] ||
                  "у цитадели"),
            );
          if (
            e.type === "upgrade" &&
            ["network", "command", "hack"].includes(e.action)
          )
            notice(
              {
                network: "Сеть управления готова",
                command: "Оперативный контур готов",
                hack: "Модуль проникновения готов",
              }[e.action],
            );
          if (e.type === "post-ready") notice("Опорный пункт готов");
          if (e.type === "breach")
            notice("Защита отключена. Прикройте разведчика");
        }
        view.add(events, settings.reduced);
        acc -= E.DT;
      }
      if (state.status !== "playing" && !resultShown) reportEnd();
      if (now - lastSaved > 3000) {
        save();
        lastSaved = now;
      }
    }
    // Sample an order at most once per frame, including while its target moves.
    if (touchOrders.active) touchOrders.paint(mode === "playing");
    // At most one hover hit test per frame, even with a high-polling mouse.
    // Moving the mouse over a stationary battlefield never forces a redraw.
    if (hoverPoint && view.cameraSettled && !renderDirty) {
      if (mode === "tactical" && selected.length && !placement && !mapPointers.size) previewOrder();
      else clearOrderPreview();
    }
    // Warm the field on entry while the start screen animates its own artwork.
    if (mode === "menu" && !renderDirty) return;
    const animated = mode === "playing";
    if (
      !animated &&
      !renderDirty &&
      view.cameraSettled &&
      !view.memoryNeedsRefine &&
      !view.fx.some((f) => f.type === "order")
    )
      return;
    const frameTime = 1000 / 60;
    if (["playing", "tactical"].includes(mode) && view.tacticalFrameDue) {
      if (!view.tacticalFrameDue(now, lastDraw, elapsed * 1000)) return;
      nextDraw = now + frameTime;
    } else {
      if (now + 0.5 < nextDraw) return;
      nextDraw +=
        Math.max(1, Math.floor((now - nextDraw) / frameTime) + 1) * frameTime;
    }
    // Share one live roster between the field and the minimap. A casualty
    // must also retire its portrait before that frame reaches the player.
    const selectionIds = !placement && selectionVisible
      ? selectedUnits().map((u) => u.id)
      : null;
    const casualty = mode === "playing" && selectionIds && selectionIds.length < selected?.length;
    if (casualty || (animated && now - lastUI > 80)) {
      updateUI(!casualty && mode === "playing");
      lastUI = now;
    } else if (mode === "tactical" &&
        $("map-overview").getAttribute("aria-pressed") !== String(view.tactical.overview)) {
      // Pan, pinch and wheel can exit overview without a button click.
      $("map-overview").setAttribute("aria-pressed", String(view.tactical.overview));
      measureMapArea();
    }
    const scene = mode === "menu" ? state :
      mode === "tactical" ? (tacticalScene ??= E.observe(state)) : E.observe(state);
    if (mode === "playing") sound.update(scene, mode, settings.volume);
    view.render(
      scene,
      {
        mode: mode === "paused" && lastMode === "tactical" ? "tactical" : mode,
        group: selected === null ? group : 0,
        selectedBuilding: placement ? null : selectedBuilding,
        placement,
        mapArea,
        selectionIds, controlGroups,
        selecting: !!orderDrag,
        combatFocus,
        minimapRect: miniRect,
        fieldTask: journal.tracked(),
        aim,
        reduced: settings.reduced,
        touch: coarse.matches || innerWidth < 700,
        interpolation: mode === "playing" ? acc / E.DT : null,
      },
      Math.min(0.1, (now - lastDraw) / 1000),
    );
    if (aimStick.id !== null) SignalTouch.paintSight($("aim-guide"), E, state, view,
      aimStick, mode === "playing" && !combatFocus);
    if (!$("minimap-panel").hidden && miniRect)
      minimap.draw(
        scene,
        {
          selectionIds: selectionIds || [],
          area: mapArea,
          touch: coarse.matches,
          active: mode === "playing",
          focus: combatFocus,
          locked: !!miniDrag,
          fieldTask: journal.tracked(),
          ack: view.fx.findLast((f) => f.type === "order"),
        },
        view,
        now,
      );
    lastDraw = now;
    renderDirty = false;
  }
  document.body.classList.toggle("reduced-motion", settings.reduced);
  updateHome();
  setMode("menu");
  const graphicsReturn = /^#graphics-(menu|playing|tactical)$/.exec(location.hash);
  if (graphicsReturn) {
    history.replaceState(history.state, "", location.pathname + location.search);
    if (graphicsReturn[1] !== "menu" && saved?.status === "playing") {
      if (await begin(true) && graphicsReturn[1] === "tactical") setMode("tactical");
    }
    openDialog("settings", mode === "menu" ? $("home").querySelector('[data-open="settings"]') : $("menu-button"));
  }
  if(window.SignalGraphics) {
    document.documentElement.removeAttribute("data-render-loading");
    for(const button of document.querySelectorAll("#start,#start-front,#start-east,#continue,#new-game,#home [data-open]"))
      button.disabled=false;
    const loading=$("renderer-loading");
    if(loading) {
      if(window.SignalGraphics.status.error)loading.textContent=window.SignalGraphics.status.requested==="pixel"
        ?"Не удалось загрузить спрайты. Открыта обычная версия."
        :"3D-режим недоступен в этом браузере. Открыта обычная версия.";
      else loading.remove();
    }
    window.addEventListener("signal-renderer-lost",()=>{
      if(mode==="playing"||mode==="tactical")openDialog("pause");
      notice("Изображение временно недоступно. Игра приостановлена, прогресс сохранён.");
    });
    window.addEventListener("signal-renderer-restored",()=>{renderDirty=true;notice("Изображение восстановлено. Можно продолжить операцию.");});
  }
  requestAnimationFrame(tick);
  // Read-only telemetry supports diagnostics without changing the operation.
  window.SignalGame = Object.freeze({
    renderer: () => ({ ...(window.SignalGraphics?.status || {active:"canvas"}), details:view.diagnostics?.() || null }),
    snapshot: () => E.snapshot(state),
    observation: () => {
      const p = E.observe(state);
      return JSON.parse(
        JSON.stringify({
          units: p.units,
          caches: p.caches,
          watch: p.watch,
          relay: p.relay,
          terminal: p.terminal,
          events: p.events,
          objective: p.observationTask,
        }),
      );
    },
    mode: () => mode,
    selection: () => ({
      ids: selectedUnits().map((u) => u.id),
      custom: selected !== null,
      dragging: !!orderDrag,
      command: orderMode || !!rallyBuilding,
      building: selectedBuilding,
      groups: Object.fromEntries([...controlGroups].map(([n, ids]) => [n, [...ids]])),
    }),
    screen: (x, y) => view.screen(x, y),
    camera: () => ({ ...view.camera, overview: view.tactical.overview }),
    cameraSettled: () => !!view.cameraSettled,
    storageKey: KEY,
    audioState: () => sound.ctx?.state || "uninitialized",
    audio: () => sound.diagnostics(),
    diagnostics: () => ({
      units: state.units.length,
      bullets: state.bullets.length,
      events: state.events.length,
      effects: view.fx.length,
      scars: view.scars.length,
      poses: view.poses.size,
      minimap: minimap.diagnostics(),
    }),
  });
})();
