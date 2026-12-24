/* Player plans. The simulation owns the route, the UI only chooses the recipients.
   Waypoints store intent and formation slots, never a path through future terrain. */
(function (root) {
  "use strict";
  function create(E) {
    const limit = 12, threshold = .30, regroup = 2,
      army = (u) => !u.team && u.hp > 0 && (u.group === 1 || u.group === 2),
      probe = (u) => !u.team && u.hp > 0 && u.kind === "drone",
      eligible = (u) => army(u) && E.support.patient(u),
      wounded = (u) => eligible(u) && u.hp < E.C[u.kind].hp,
      needsCare = (u) => wounded(u) && !u.care && !u.waitAid && !u.nextOrders?.some(task => task.kind === "heal"),
      hp = (u) => u.hp / E.C[u.kind].hp,
      point = (p) => ({ x: p.x, y: p.y }),
      fail = (reason) => ({ allowed: false, reason, count: 0 }),
      ok = (count, extra) => ({ allowed: true, count, ...extra });
    function members(s, ids) {
      if (s.status !== "playing" || !Array.isArray(ids)) return [];
      const chosen = new Set(ids);
      return s.units.filter((u) => chosen.has(u.id) && (army(u) || probe(u)));
    }
    function onMap(s, p) {
      return Number.isFinite(p?.x) && Number.isFinite(p.y) &&
        p.x >= 0 && p.y >= 0 && p.x <= E.map(s).W && p.y <= E.map(s).H;
    }
    // A replacement discards only this recipient's pending work. Automatic
    // transitions save and restore the tail around the regular order API.
    function reset(u) {
      delete u.nextOrders;
      delete u.patrol;
      delete u.advance;
      if (u.target?.line !== undefined) delete u.target.line;
      delete u.rejoin;
      delete u.waitAid;
      delete u.triage;
    }
    function serial(s) {
      return s.orderSerial = (s.orderSerial || 0) + 1;
    }
    function split(units) {
      const byType = new Map(), sides = [[], []], health = [0, 0];
      for (const u of units) if (army(u)) {
        if (!byType.has(u.kind)) byType.set(u.kind, []);
        byType.get(u.kind).push(u);
      }
      // Pair the strongest of each type. Alternate odd members and give the
      // healthier fighter in each pair to the currently weaker side.
      for (const row of byType.values()) {
        row.sort((a, b) => hp(b) - hp(a) || a.id - b.id);
        for (let i = 0; i < row.length; i += 2) {
          const first = i === row.length - 1 && sides[0].length !== sides[1].length
            ? Number(sides[0].length > sides[1].length) : Number(health[0] > health[1]);
          sides[first].push(row[i].id); health[first] += row[i].hp;
          if (row[i + 1]) {
            sides[1 - first].push(row[i + 1].id); health[1 - first] += row[i + 1].hp;
          }
        }
      }
      return sides;
    }
    function pending(u) {
      return (u.nextOrders?.length || 0) + (u.patrol ? u.patrol.stops.length - 2 : 0);
    }
    function undo(s, ids) {
      let count = 0;
      for (const u of members(s, ids)) {
        if (u.nextOrders) {
          u.nextOrders.pop();
          if (!u.nextOrders.length) delete u.nextOrders;
        } else if (u.patrol?.stops.length > 2 && u.patrol.index < u.patrol.stops.length - 1) {
          u.patrol.stops.pop();
        } else continue;
        count++;
      }
      return count;
    }
    function stop(s, ids) {
      let count = 0;
      for (const u of members(s, ids)) {
        if (probe(u)) {
          E.construction.resumeWorker(s, u);
          delete u.eastRepair;
          u.workerTask = { kind: "move", point: point(u), retry: 0 };
          u.work = "idle";
        } else if (u.care && !u.care.inside) E.support.leave(s, u);
        E.interruptAim(u);
        u.path = [];
        u.order = u.target = null;
        u.think = 0;
        if (u.drive) u.drive.speed = 0;
        if (u.autoCare) u.deferAid = s.t + 8;
        count++;
      }
      return count;
    }
    function setAutoCare(s, ids, value) {
      if (!E.support.enabled(s)) return 0;
      const units = members(s, ids).filter(eligible);
      for (const u of units) {
        if (value) u.autoCare = true;
        else delete u.autoCare;
        delete u.deferAid;
      }
      return units.length;
    }
    function saveTask(u) {
      if (u.order?.followId !== undefined) return { ...point(u), kind: "follow", id: u.order.followId };
      if (u.order?.post) return { ...point(u.order), kind: "enter", id: u.order.post };
      if (u.target?.id) return { ...point(u.target), kind: "attack", id: u.target.id };
      const goal = u.patrol?.stops[u.patrol.index]?.slot || u.order || u.triage?.home || u;
      return { ...point(goal), kind: "move" };
    }
    function backToWork(s, u) {
      const task = u.rejoin, tail = u.nextOrders, route = u.patrol, march = u.advance;
      delete u.rejoin;
      const target = task.id && s.units.find((v) => v.id === task.id);
      // A dead leader or concealed foe is never a source of new coordinates.
      if (!(target?.hp > 0 && (!target.team || E.visible(s, 0, target)) &&
            E.commandSelection(s, [u.id], task, target.id)))
        E.orderUnits(s, [u.id], task.x, task.y, null, false);
      if (tail) u.nextOrders = tail;
      if (route) u.patrol = route;
      if (march && u.order) u.advance = march;
    }
    function hospitals(s) {
      return s.units.filter((u) => u.kind === "outpost" && E.support.facility(u));
    }
    function admit(s, patients, sites, manual) {
      const places = new Map(sites.map((b) => [b.id, E.support.capacity - E.support.occupants(s, b.id).length]));
      let count = 0, waiting = 0;
      patients.sort((a, b) => hp(a) - hp(b) || a.id - b.id);
      for (const u of patients) {
        const open = sites.filter((b) => places.get(b.id) > 0)
          .sort((a, b) => E.dist(u, a) - E.dist(u, b) || a.id - b.id);
        if (!open.length) {
          if (manual) { u.waitAid = true; waiting++; }
          continue;
        }
        // A free bed behind a sealed passage cannot keep a previous wait
        // alive indefinitely. A voluntary retreat can be ordered again.
        if (u.waitAid) delete u.waitAid;
        const task = saveTask(u), tail = u.nextOrders, route = u.patrol, march = u.advance;
        for (const b of open) {
          if (!E.support.admit(s, [u.id], b.id, false).allowed) continue;
          places.set(b.id, places.get(b.id) - 1);
          u.rejoin = task;
          if (route) {
            delete route.position;
            u.patrol = route;
          }
          if (march) {
            delete march.position;
            delete march.contact;
            u.advance = march;
          }
          if (tail) u.nextOrders = tail;
          if (manual && !count) E.emit(s, "order", b.x, b.y, { intent: "heal" });
          count++;
          break;
        }
      }
      return count || waiting ? ok(count, { waiting }) : fail("no-route");
    }
    function treat(s, ids, append = false) {
      const units = members(s, ids).filter((u) => eligible(u) && !u.care);
      if (!E.support.enabled(s) || !units.length) return fail("no-patients");
      const sites = hospitals(s);
      if (!sites.length) return fail("no-infirmary");
      const patients = units.filter(needsCare);
      if (!patients.length) return fail("healthy");
      if (append && patients.some((u) => u.nextOrders || busy(s, u))) return enqueue(s, patients, { kind: "heal" });
      return admit(s, patients, sites, true);
    }
    function busy(s, u) {
      if (u.care) return !u.care.garrison || !u.care.inside;
      const route = u.patrol || u.advance;
      if (route && u.triage) return true;
      if (probe(u)) return !!(u.buildingId || u.eastRepair || (u.workerTask && u.work !== "idle"));
      if (u.order?.followId !== undefined) {
        const leader = s.units.find((v) => v.id === u.order.followId);
        if (!leader || leader.hp <= 0) return false;
        // A wall may force the escort into a nearby alternative slot. Reaching
        // it completes this step too, even if the ideal slot is obstructed.
        if (!leader.target && !u.path.length && E.dist(u, u.order) <= 14) return false;
        return !!leader.target || E.dist(u, {
          x: leader.x + u.order.followX, y: leader.y + u.order.followY,
        }) > 42;
      }
      return !!(u.target || u.grenadeAim || route?.hold > s.t ||
        (u.path.length && (!u.triage || route)));
    }
    function future(u) {
      const last = u.nextOrders?.at(-1) || u.patrol?.stops.at(-1);
      return last?.slot || (last?.x !== undefined ? last : null) || u.target || u.order || u;
    }
    function waypoint(s, p, slot) {
      return { ...point(p), slot: {
        x: E.clamp(slot.x, 0, E.map(s).W),
        y: E.clamp(slot.y, 0, E.map(s).H),
      } };
    }
    function enqueue(s, units, task) {
      if (!units.length) return fail("no-units");
      if (units.some((u) => pending(u) >= limit)) return fail("queue-full");
      const walking = task.kind === "move" || task.kind === "patrol" || task.kind === "advance",
        slots = walking ? new Map(E.formation(s, units, task.x, task.y, future).map(({ u, slot }) => [u.id, slot])) : null,
        tag = serial(s);
      for (const u of units) {
        const stop = walking ? waypoint(s, task, slots.get(u.id)) : null;
        if (u.patrol && !u.nextOrders && walking && task.kind !== "advance") {
          u.patrol.stops.push(stop);
          continue;
        }
        const next = { ...task, ...stop, tag };
        (u.nextOrders ||= []).push(next);
      }
      if (task.x !== undefined) E.emit(s, "order", task.x, task.y, { intent: task.kind });
      return ok(units.length, { queued: true, depth: Math.max(...units.map(pending)) });
    }
    function centre(units) {
      const p = { x: 0, y: 0 };
      for (const u of units) { p.x += u.x; p.y += u.y; }
      return { x: p.x / units.length, y: p.y / units.length };
    }
    function patrol(s, units, goal, entries) {
      if (!units.length || units.every((u) => E.dist(u, goal) < 12)) return fail("patrol-short");
      const origin = centre(units), start = units.map((u) => waypoint(s, origin, u.care?.entry || u)),
        slots = entries && new Map(entries.map(({ u, task }) => [u.id, task.slot]));
      if (!E.orderUnits(s, units.map((u) => u.id), goal.x, goal.y, slots, !entries)) return fail("no-route");
      const tag = serial(s);
      units.forEach((u, i) => {
        u.patrol = { tag, index: 1, step: 1, stops: [start[i], waypoint(s, goal, u.order)] };
      });
      return ok(units.length, { patrolling: true });
    }
    // A one-way assault owns ordinary movement slots. Contacts can pause
    // this leg, never replace its destination with an enemy's position.
    function march(s, units, goal, entries) {
      const slots = entries && new Map(entries.map(({ u, task }) => [u.id, task.slot])),
        retreating = units.filter((u) => u.autoCare && (u.care || u.waitAid));
      if (!E.orderUnits(s, units.map((u) => u.id), goal.x, goal.y, slots, !entries)) return fail("no-route");
      const tag = entries ? goal.tag : serial(s);
      for (const u of units) u.advance = { tag, ...point(goal) };
      for (const u of retreating) u.deferAid = s.t + 8;
      if (!entries && s.events.at(-1)?.type === "order") s.events.at(-1).intent = "advance";
      return ok(units.length, { advancing: true });
    }
    function issue(s, ids, p, targetId = null, options = {}) {
      if (!onMap(s, p) || !Array.isArray(ids) || s.status !== "playing") return fail("invalid");
      const immediate = () => {
        if (options.mine) return E.support.assignResource(s, ids, options.mine);
        const chosen = new Set(ids);
        const retreating = s.units.filter((u) => chosen.has(u.id) && u.autoCare && (u.care || u.waitAid));
        if (!E.commandSelection(s, ids, p, targetId)) return fail("no-route");
        for (const u of retreating) if (!u.care && !u.waitAid) u.deferAid = s.t + 8;
        return ok(ids.length);
      };
      if (!options.append && !options.patrol && !options.advance) return immediate();
      let units = members(s, ids);
      if (!units.length) return options.patrol || options.advance ? fail("no-units") : immediate();
      let task = { ...point(p), kind: "move" };
      if (options.advance) {
        units = units.filter((u) => army(u) && u.kind !== "carrier");
        if (!units.some((u) => E.C[u.kind].damage)) return fail("no-guns");
        task.kind = "advance";
      } else if (options.patrol) {
        units = units.filter(army);
        task.kind = "patrol";
      } else if (options.mine) {
        const mine = s.campaign?.mines?.find((m) => m.id === options.mine);
        if (!mine?.remaining || !E.support.enabled(s) || !E.explored(s, 0, mine)) return fail("unknown-resource");
        units = units.filter(probe);
        task = { ...point(mine), id: mine.id, kind: "mine" };
      } else if (targetId !== null) {
        const v = s.units.find((u) => u.id === targetId && (u.hp > 0 || (s.east?.claimed && u.kind === "carrier")));
        if (!v || (v.team && !E.visible(s, 0, v))) return fail("invalid");
        const kind = v.team ? "attack" : E.canLead(v) ? "follow" :
          E.support.facility(v) ? "enter" : "work";
        task = { ...point(v), id: v.id, kind };
        if (v.team) {
          units = units.filter(army);
          if (!units.some((u) => u.kind !== "medic")) return fail("no-units");
        } else if (kind === "follow") {
          units = units.filter((u) => u.id !== v.id && (army(u) || (probe(u) && v.kind === "carrier")));
        } else if (kind === "work") {
          units = units.filter((u) => u.id !== v.id);
        }
      }
      if (!units.length) return fail("no-units");
      if (options.append && units.some((u) => u.nextOrders || u.patrol || busy(s, u)))
        return enqueue(s, units, task);
      if (options.advance) return march(s, units, p);
      return options.patrol ? patrol(s, units, p) : immediate();
    }
    // Each batch is planned against today's buildings and fog. A slow or
    // detached member may catch up later without blocking the rest forever.
    function execute(s, entries) {
      const first = entries[0].task, units = entries.map((p) => p.u),
        ids = units.map((u) => u.id);
      if (first.kind === "heal") return treat(s, ids).allowed;
      if (first.kind === "mine") return E.support.assignResource(s, ids, first.id).allowed;
      if (first.kind === "patrol") return patrol(s, units, first, entries).allowed;
      if (first.kind === "advance") return march(s, units, first, entries).allowed;
      if (first.kind === "move") {
        if (probe(units[0])) {
          for (const { u, task } of entries) E.construction.workerOrder(s, [u.id], task.slot);
          return true;
        }
        const goals = new Map(entries.map(({ u, task }) => [u.id, task.slot]));
        return E.orderUnits(s, ids, first.x, first.y, goals, false);
      }
      const target = s.units.find((v) => v.id === first.id);
      if (first.kind === "attack" && (!target || target.hp <= 0 || !E.visible(s, 0, target))) {
        // The last observed point is the only information a queued attack has.
        if (E.visible(s, 0, first)) return false;
        if (!E.orderUnits(s, ids, first.x, first.y, null, false)) return false;
        for (const u of units) if (u.kind !== "medic") {
          u.target = { ...point(first), id: first.id };
          if (units.length > 1 && E.development.logistics(s) && E.C[u.kind].damage) u.target.line = false;
          u.think = 0;
        }
        return true;
      }
      if (!target || target.hp <= 0) return false;
      if (first.kind === "attack" && units.every((u) => u.kind === "medic")) {
        const leader = s.units.find((u) => army(u) && u.target?.id === target.id);
        return !!leader && E.followUnits(s, ids, leader.id, false);
      }
      return E.commandSelection(s, ids, first, first.id);
    }
    function advance(s, entries, looping) {
      const saved = [];
      for (const { u, task } of entries) {
        const route = looping ? u.patrol : null,
          rest = looping ? [] : u.nextOrders.slice(1);
        delete u.nextOrders;
        delete u.patrol;
        saved.push({ u, route, rest, task });
      }
      const success = execute(s, entries);
      for (const { u, route, rest, task } of saved) {
        if (route && success) {
          route.index = task.index;
          route.step = task.step;
          route.stops[route.index].slot = point(u.order);
          u.patrol = route;
        }
        if (u.patrol && !looping) {
          while (rest[0]?.kind === "move" || rest[0]?.kind === "patrol") {
            const p = rest.shift();
            u.patrol.stops.push(waypoint(s, p, p.slot));
          }
        }
        if (rest.length) u.nextOrders = rest;
      }
    }
    function collect(s, groups, u) {
      const next = u.nextOrders?.[0], route = u.patrol,
        key = next ? "q" + next.tag + (probe(u) ? "w" : "a") :
          "p" + route.tag + "/" + route.index + "/" + route.step;
      let group = groups.get(key);
      if (!group) {
        group = { entries: [], waiting: false, due: false, loop: !next };
        groups.set(key, group);
      }
      if (busy(s, u)) { group.waiting = true; return; }
      const ticket = next || route;
      ticket.ready ??= s.t;
      if (s.t - ticket.ready >= regroup) group.due = true;
      let task = next;
      if (!next) {
        const step = route.index === route.stops.length - 1 ? -1 : !route.index ? 1 : route.step,
          index = route.index + step;
        task = { ...route.stops[index], index, step, kind: "move" };
      }
      group.entries.push({ u, task });
    }
    function tick(s) {
      const frame = Math.round(s.t / E.DT);
      if (frame % 6) return;
      let groups, patients;
      for (const u of s.units) {
        if (u.team || u.hp <= 0) continue;
        if (u.care) {
          if (u.care.inside && u.care.garrison && u.nextOrders)
            collect(s, (groups ||= new Map()), u);
          continue;
        }
        if (u.rejoin) backToWork(s, u);
        if (u.advance && !busy(s, u)) delete u.advance;
        if (u.deferAid <= s.t) delete u.deferAid;
        if (u.waitAid && !wounded(u)) delete u.waitAid;
        if (frame % 30 === 0 && (u.waitAid || (u.autoCare && !u.deferAid && hp(u) <= threshold)))
          (patients ||= []).push(u);
        if ((u.patrol || u.nextOrders) && !u.waitAid) collect(s, (groups ||= new Map()), u);
      }
      if (groups) for (const { entries, waiting, due, loop } of groups.values()) {
        if (!entries.length || (waiting && !due)) continue;
        if (loop) for (const { u } of entries) delete u.patrol.ready;
        advance(s, entries, loop);
      }
      if (patients) {
        const sites = hospitals(s);
        if (sites.length) admit(s, patients.filter((u) => !u.care), sites, false);
        else for (const u of patients) delete u.waitAid;
      }
    }
    function validate(s) {
      const tag = (p) => Number.isSafeInteger(p.tag) && p.tag > 0 && p.tag <= s.orderSerial,
        time = (t) => t === undefined || (Number.isFinite(t) && t >= 0 && t <= s.t + 1e-6),
        validStop = (p) => onMap(s, p) && onMap(s, p.slot),
        validId = (id) => Number.isInteger(id) && id > 0 && id <= s.seq,
        hold = (p) => p.hold === undefined || (Number.isFinite(p.hold) && p.hold >= 0 && p.hold <= s.t + .46),
        batches = new Map(), known = new Map(s.units.map((u) => [u.id, u]));
      if (s.orderSerial !== undefined && (!Number.isSafeInteger(s.orderSerial) || s.orderSerial < 1 ||
          s.orderSerial > 1e9)) return false;
      const directed = (u, p) => {
        if (!onMap(s, p) || !validId(p.id) || u.id === p.id) return false;
        const v = known.get(p.id);
        if (p.kind === "attack") return army(u) && (!v || v.team === 1);
        if (p.kind === "follow") return (army(u) || probe(u) && v?.kind === "carrier") && (!v || E.canLead(v));
        if (p.kind === "enter") return !v || (!v.team && ["outpost", "bunker"].includes(v.kind));
        return p.kind === "work" && (!v || !v.team);
      };
      for (const u of s.units) {
        if (u.target?.line !== undefined && (!army(u) || !E.C[u.kind].damage || u.care ||
            u.order?.post || typeof u.target.line !== "boolean")) return false;
        const leg = u.advance || u.patrol;
        if (leg?.position !== undefined) {
          const p = leg.position, v = known.get(p?.id);
          if (u.kind !== "rifle" || !army(u) || u.care || u.rejoin || !u.path.length || leg.hold > s.t ||
              !onMap(s, p) || !validId(p.id) || E.dist(u, p) > E.positionReach ||
              (v && (!v.team || E.C[v.kind].speed))) return false;
        }
        if (u.advance !== undefined) {
          const p = u.advance;
          if (!p || !army(u) || u.kind === "carrier" || u.patrol || u.target || !tag(p) || !hold(p) ||
              !onMap(s, p) || (!u.rejoin && (!u.order || u.order.post || u.order.followId !== undefined))) return false;
          if (p.contact !== undefined && (!onMap(s, p.contact) || !validId(p.contact.id) ||
              known.get(p.contact.id)?.team === 0 || !["rifle", "shield", "armored"].includes(u.kind))) return false;
          const batch = batches.get(p.tag);
          if (batch && (batch.kind !== "advance" || p.x !== batch.x || p.y !== batch.y)) return false;
          if (!batch) batches.set(p.tag, { kind: "advance", ...point(p) });
        }
        if (u.autoCare !== undefined && (!E.support.enabled(s) || ![1, 2].includes(u.group) ||
            u.team || u.kind === "carrier" || u.autoCare !== true)) return false;
        if (u.deferAid !== undefined && (!u.autoCare || !Number.isFinite(u.deferAid) ||
            u.deferAid < 0 || u.deferAid > s.t + 8.001)) return false;
        if (u.waitAid !== undefined && (u.waitAid !== true || !eligible(u) || u.care || !E.support.enabled(s))) return false;
        if (u.rejoin !== undefined && (!eligible(u) || !E.support.enabled(s) || !u.rejoin ||
            (u.rejoin.kind === "move" ? !onMap(s, u.rejoin) : !directed(u, u.rejoin)))) return false;
        if (u.nextOrders !== undefined) {
          if (!(army(u) || probe(u)) || !Array.isArray(u.nextOrders) || !u.nextOrders.length || u.nextOrders.length > limit)
            return false;
          let previous = u.advance?.tag || 0;
          for (const p of u.nextOrders) {
            if (!p || !tag(p) || p.tag <= previous || !time(p.ready)) return false;
            previous = p.tag;
            // Members of one order receive distinct slots, never different
            // actions or targets. A mismatched batch could misroute an army.
            const batch = batches.get(p.tag);
            if (batch && (batch.kind !== p.kind || batch.id !== p.id || batch.x !== p.x || batch.y !== p.y)) return false;
            if (!batch) batches.set(p.tag, p);
            if (p.kind === "move" || p.kind === "patrol" || p.kind === "advance") {
              if (!validStop(p) || (p.kind !== "move" && !army(u)) ||
                  (p.kind === "advance" && u.kind === "carrier")) return false;
            } else if (p.kind === "heal") {
              if (!eligible(u) || !E.support.enabled(s)) return false;
            } else if (p.kind === "mine") {
              if (!probe(u) || !onMap(s, p) || !s.campaign?.mines.some((m) => m.id === p.id)) return false;
            } else if (!directed(u, p)) return false;
          }
        }
        if (u.patrol !== undefined) {
          const p = u.patrol;
          if (!p || !army(u) || !tag(p) || !time(p.ready) || !Array.isArray(p.stops) ||
              p.stops.length < 2 || pending(u) > limit || !p.stops.every(validStop) ||
              ![-1, 1].includes(p.step) || !Number.isInteger(p.index) || p.index < 0 || p.index >= p.stops.length ||
              !hold(p)) return false;
        }
        if (u.triage !== undefined && (u.kind !== "medic" || !army(u) || u.care ||
            !onMap(s, u.triage?.home) || !validId(u.triage.patient) || u.triage.patient === u.id ||
            known.get(u.triage.patient)?.team)) return false;
      }
      return true;
    }
    return { limit, threshold, army, eligible, wounded, needsCare, split, pending, stop, undo,
      issue, treat, setAutoCare, tick, validate, reset };
  }
  const api = { create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SignalOrders = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
