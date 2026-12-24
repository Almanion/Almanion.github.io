/* Mobile input. The world still receives ordinary commands and fixed-step controls. */
(function (root, factory) {
  "use strict";
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.SignalTouch = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const actions = {
    cache: "Взять", relay: "Пуск", rescue: "Спасти", terminal: "Взлом",
    archive: "Архив", "archive-repair": "Ремонт", "archive-power": "Сеть",
    "archive-service": "Шлюз", "archive-send": "Связь",
  };
  function actionName(type) { return actions[type] || "Зажать"; }

  // Only the primary touch reliably synthesizes a click. A second thumb
  // should still be able to open orders or recall a squad while running.
  function secondaryTap(zone, enabled, selector) {
    let press = null, suppress = null;
    zone.addEventListener("pointerdown", (e) => {
      if (press) return;
      suppress = null;
      if (e.pointerType !== "touch" || e.isPrimary || !enabled()) return;
      const button = selector ? e.target.closest(selector) : zone,
        row = e.target.closest(".control-groups, .squad-types");
      // Starting between two slots can scroll the row but never recall either.
      if (button ? button.disabled || !zone.contains(button) : !row) return;
      press = { button, id: e.pointerId, x: e.clientX, y: e.clientY, row, left: row?.scrollLeft };
      suppress = button;
      zone.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    zone.addEventListener("pointermove", e => {
      if (press?.id !== e.pointerId) return;
      const dx = e.clientX - press.x;
      if (Math.hypot(dx, e.clientY - press.y) > 12) press.moved = true;
      // The first thumb owns a touch-action:none stick, so native scrolling
      // is unavailable to the second one. A primary swipe stays native.
      if (press.moved && press.row) press.row.scrollLeft = press.left - dx;
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
      zone.addEventListener(type, e => {
        if (press?.id !== e.pointerId) return;
        const { button, moved } = press;
        press = null;
        // Slots can be removed or reordered as units fall during the gesture.
        if (button && type === "pointerup" && !moved && enabled() && !button.disabled &&
            zone.contains(button) && button.contains(document.elementFromPoint(e.clientX, e.clientY)))
          button.click();
      });
    zone.addEventListener("click", e => {
      if (e.detail !== 0 && suppress?.contains(e.target)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
  }

  function orderPoint(x, y, top, lifted) {
    // When dragging from the button, keep the target above the fingertip.
    // Taper the offset near the top so the whole map remains reachable.
    const lift = lifted ? Math.max(0, Math.min(50, (y - top) / 2)) : 0;
    return { clientX: x, clientY: y - lift, pointerType: "touch" };
  }

  function orderPad({ button, alternate, patrol, marker, canStart, onMap, top, read, commit, toggle }) {
    const caption = marker.querySelector("span");
    let drag = null;
    function cancel() {
      const current = drag;
      drag = null;
      marker.hidden = true;
      current?.source?.removeAttribute("data-drag");
      if (current?.source?.hasPointerCapture(current.id))
        current.source.releasePointerCapture(current.id);
    }
    function start(e, fromButton) {
      if (drag || e.pointerType !== "touch" || e.button !== 0 || !canStart(fromButton)) return;
      drag = {
        id: e.pointerId, button: fromButton, source: fromButton ? e.currentTarget : null, dirty: true, moved: false,
        x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY,
      };
      if (fromButton) {
        drag.source.setPointerCapture(e.pointerId);
        e.preventDefault();
      }
    }
    function move(e) {
      if (drag?.id !== e.pointerId) return;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) > 10) drag.moved = true;
      drag.dirty = true;
    }
    function sample(d) {
      if (!onMap(d.x, d.y)) return;
      const p = orderPoint(d.x, d.y, top(), d.button);
      if (d.button && !onMap(p.clientX, p.clientY)) return;
      return read(p, d.source);
    }
    function paint(live) {
      if (!drag || (!drag.dirty && !live) || (drag.button && !drag.moved)) return;
      drag.dirty = false;
      const hit = sample(drag);
      if (drag.button) drag.source.dataset.drag = hit ? "target" : "cancel";
      if (!hit) { marker.hidden = true; return; }
      const { x, y, kind, text } = hit;
      if (caption.textContent !== text) caption.textContent = text;
      if (marker.dataset.kind !== kind) marker.dataset.kind = kind;
      marker.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px)";
      // Put the label next to the target on a shallow landscape map.
      const offsetX = Math.max(66 - x, Math.min(innerWidth - 66 - x, 0));
      caption.style.transform = y - 53 > top()
        ? "translate(calc(-50% + " + Math.round(offsetX) + "px),-55px)"
        : "translate(" + (x < innerWidth / 2 ? "25px" : "calc(-100% - 25px)") + ",-50%)";
      marker.hidden = false;
    }
    function finish(e) {
      if (drag?.id !== e.pointerId) return;
      move(e);
      const d = drag, up = e.type === "pointerup";
      cancel();
      if (!up) return;
      if (d.button && !d.moved) {
        if (d.source.contains(document.elementFromPoint(d.x, d.y))) toggle(d.source, e.shiftKey);
        return;
      }
      const hit = sample(d);
      if (hit && hit.valid) commit(hit, d.source);
    }
    for (const source of [button, alternate, patrol]) {
      if (!source) continue;
      let suppressClick = false;
      source.addEventListener("pointerdown", (e) => {
        suppressClick = e.pointerType === "touch";
        if (!source.disabled) start(e, true);
      });
      source.addEventListener("pointermove", move);
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
        source.addEventListener(type, finish);
      source.addEventListener("click", (e) => {
        if (suppressClick && e.detail) return;
        toggle(source, e.shiftKey);
      });
    }
    return {
      start, move, finish, cancel, paint,
      get active() { return !!drag; },
      get fromButton() { return !!drag?.button; },
    };
  }

  // Pixels are CSS pixels at the initial contact, independent of screen DPR.
  // Aim has a neutral centre, a sighting band and an outer trigger. Different
  // press and release thresholds keep a resting thumb from pulsing the trigger.
  function deflect(stick, x, y, aiming) {
    const dx = x - stick.cx, dy = y - stick.cy, length = Math.hypot(dx, dy),
      dead = 6, radius = stick.radius,
      pull = Math.max(0, Math.min(1, (length - dead) / (radius - dead))),
      magnitude = aiming ? (pull ? 1 : 0) : pull * (.72 + .28 * pull),
      visual = Math.min(radius, length) / (length || 1);
    stick.x = dx / (length || 1) * magnitude;
    stick.y = dy / (length || 1) * magnitude;
    stick.active = pull > 0;
    stick.firing = aiming && length >= radius * (stick.firing ? .32 : .47);
    stick.used ||= stick.active;
    stick.visualX = dx * visual;
    stick.visualY = dy * visual;
  }

  // Compare bearings on screen, including relief. A small angular preference for
  // the current target avoids flicker without tracking away from the thumb.
  const acquire = Math.tan(5 * Math.PI / 180), release = Math.tan(7 * Math.PI / 180);
  function target(E, state, view, from, range, stick, tap) {
    const origin = view.screen(from.x, from.y, from.mountHeight ?? E.MOUNTS.hero);
    let best = null, score = Infinity, distance = Infinity;
    for (const u of state.units) {
      if (!u.team || u.hp <= 0 || u.care?.inside) continue;
      const d = E.dist(from, u);
      if (d >= range) continue;
      const point = view.screen(u.x, u.y, 10);
      let rank = 0;
      if (stick) {
        const dx = point.x - origin.x, dy = point.y - origin.y,
          dot = dx * stick.x + dy * stick.y;
        if (dot <= 0 || point.x < 0 || point.y < 0 ||
            point.x >= view.width || point.y >= view.height) continue;
        const error = Math.abs(dx * stick.y - dy * stick.x) / dot, held = stick.lock === u;
        if (error > (held ? release : acquire)) continue;
        rank = held ? error * .65 : error;
      } else if (tap) {
        // A deliberate tap on a visible enemy beats a nearer one. In empty
        // space the shortcut retains the original closest-shot behaviour.
        const gap = Math.hypot(tap.clientX - point.x, tap.clientY - point.y);
        if (gap <= Math.max(22, E.C[u.kind].r * view.camera.scale)) rank = gap - 100;
      }
      if (rank > score || (rank === score && (d > distance ||
          (d === distance && u.id > best.id)))) continue;
      if ((u.kind === "citadel" && E.shielded(state)) ||
          !E.visible(state, 0, u) || !E.fireClear(from, u)) continue;
      best = u;
      score = rank;
      distance = d;
    }
    return best;
  }

  function bearing(E, state, view, stick, assist, tap) {
    const hero = E.hero(state), from = hero.care?.inside ? E.support.origin(state, hero) : hero,
      range = E.stats(state, hero).range,
      hit = (!stick || assist) && target(E, state, view, from, range, stick, tap);
    if (stick) stick.lock = hit || null;
    if (hit) return { x: hit.x, y: hit.y, z: E.elevation(hit.x, hit.y, state) + 10 };
    if (!stick) return { x: from.x + Math.cos(hero.angle) * range, y: from.y + Math.sin(hero.angle) * range };
    // Compensate for the isometric projection without shortening the shot
    // when the thumb is close to the centre.
    const dx = stick.x, dy = stick.y / .73, scale = range / (Math.hypot(dx, dy) || 1);
    return { x: from.x + dx * scale, y: from.y + dy * scale };
  }

  function paintSight(el, E, state, view, stick, enabled) {
    if (!enabled || !stick.active) {
      if (!el.hidden) el.hidden = true;
      return;
    }
    const hero = E.hero(state), from = hero.care?.inside ? E.support.origin(state, hero) : hero,
      eye = view.screen(from.x, from.y, from.mountHeight ?? E.MOUNTS.hero);
    const unit = stick.lock;
    // Never draw a sight on a lost contact, even for the final rendered frame.
    const hit = unit && unit.hp > 0 && E.visible(state, 0, unit) && E.fireClear(from, unit);
    let dx = stick.x * 80, dy = stick.y * 80;
    if (hit) {
      const p = view.screen(unit.x, unit.y, 10);
      dx = p.x - eye.x;
      dy = p.y - eye.y;
    }
    const length = Math.hypot(dx, dy);
    el.hidden = false;
    el.style.transform = "translate(" + Math.round(eye.x) + "px," + Math.round(eye.y) + "px)";
    el.classList.toggle("locked", !!hit);
    el.classList.toggle("firing", stick.firing);
    el.firstElementChild.style.transform = "rotate(" + Math.atan2(dy, dx) + "rad) translateX(18px) scaleX(" + Math.max(0,length - 34) + ")";
    el.lastElementChild.style.transform = "translate(" + Math.round(dx) + "px," + Math.round(dy) + "px)";
  }

  return { actionName, orderPoint, orderPad, secondaryTap, deflect, bearing, paintSight };
});
