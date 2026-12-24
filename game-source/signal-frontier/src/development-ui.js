/* Production UI. Prices, prerequisites and transactions belong to the simulation. */
(function (root) {
  "use strict";
  const paths = {
    outpost: '<path d="M2 18V9a4 4 0 0 1 4-4h7a3 3 0 0 1 3 3v10M2 18h20v4H2ZM18 18V6a2 2 0 0 1 4 0v12M20 4V1M6 18v-5h6v5M6 15h6"/><circle cx="12" cy="8" r="2"/><path d="M20 9v4"/>',
    logistics: "<path d=\"M3 21V9h7v12Zm11 0V9h7v12ZM3 14h7m4 0h7M12 3v13M8 4h8M6 18h1m10 0h1\"/><circle cx=\"12\" cy=\"2\" r=\"1\"/>",
    node: '<path d="m12 3 8 5v8l-8 5-8-5V8Zm0 0v6m-8-1 8 5 8-5m-8 5v8"/>',
    bunker: '<path d="M2 21V12l4-6h12l4 6v9ZM2 12h20M10 21v-5h4v5M5 10h3m8 0h3M5 15h2m10 0h2M6 6V4h12v2"/>',
    barracks: '<path d="M4 20V9l8-5 8 5v11ZM9 20v-7h6v7M8 9h8M12 4V1"/>',
    foundry: '<path d="M3 20V10l6 3V7l5 3V4h5l2 16ZM7 17h1m4 0h1m4 0h1"/>',
    network:
      '<circle cx="12" cy="5" r="3"/><circle cx="5" cy="18" r="3"/><circle cx="19" cy="18" r="3"/><path d="m10 8-4 7m8-7 4 7M8 18h8"/>',
    command:
      '<path d="m12 2 9 5v10l-9 5-9-5V7Zm0 5 5 3v5l-5 3-5-3v-5Zm0 0V2m5 8 4-3M7 10 3 7m9 11v4"/>',
    hack: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M7 12l3 3 7-7"/>',
    weapons: '<path d="m14 2-9 12h6l-1 8 9-12h-6Z"/>',
    defense: '<path d="m12 3 8 3v6c0 5-8 9-8 9S4 17 4 12V6Zm-4 8h8m-4-4v8"/>',
    armor: '<path d="m12 3 8 3v6c0 5-8 9-8 9S4 17 4 12V6Zm0 4v10"/>',
    repair: '<path d="m14 4 3 3 4-1a6 6 0 0 1-7 7L6 21l-3-3 8-8a6 6 0 0 1 3-7Zm-9 13 2 2"/>',
    condenser: '<path d="M5 19V7h14v12ZM8 16h8M9 5V3m6 2V3M12 7v6m-3-3 3 3 3-3"/>',
    alloy: '<path d="m12 3 8 9-8 9-8-9Zm-8 9h16M12 3v18"/>',
  };
  const icon = (name) => (root.SignalEngine?.C[name] || name === "hero") && root.SignalSelectionPanel
    ? root.SignalSelectionPanel.icon(name)
    : `<svg viewBox="0 0 24 24" aria-hidden="true" data-glyph="${Object.prototype.hasOwnProperty.call(paths,name) ? name : "node"}">${paths[name] || paths.node}</svg>`;
  const categories = { build: "Стройка", production: "Армия", economy: "Добыча", research: "Технологии" };
  const producerKinds = ["barracks", "foundry", "arsenal"];
  class DevelopmentPanel {
    constructor(element, options) {
      this.el = element;
      this.options = options;
      this.tab = "production";
      this.selected = null;
      this.key = "";
      this.expanded = true;
      this.job = null;
      this.section = "troops";
      this.groupKind = null;
      this.scrollPositions = new Map();
      this.queueIndex = 0;
      this.offers = new Map();
      this.inspected = null;
      this.shopVisible = false;
      options.inspector?.addEventListener("click", (event) => {
        if (event.target.closest("[data-field-profile]")) this.closeProfile(true);
        const link = event.target.closest("[data-prerequisite]");
        if (link) {
          const id = "develop-" + link.dataset.prerequisite;
          this.openTab(link.dataset.section);
          // Navigate without purchasing, placing a building or changing the army.
          const target = document.getElementById(id);
          if (!target || !this.offers.has(id)) return;
          this.inspect(id);
          target.scrollIntoView({ block: "nearest", inline: "nearest" });
          if (event.detail === 0) options.inspector.focus({ preventScroll: true });
        }
      });
      element.addEventListener("click", (e) => {
        // A locked card is also a large touch target for its requirements.
        const button = e.target.closest("button") ||
          e.target.closest(".shop-offer")?.querySelector(".offer-info");
        if (!button || !element.contains(button)) return;
        if (button.dataset.allProducers) return options.selectIndustry(button.dataset.allProducers);
        if (button.dataset.idleProbes) {
          const s = options.state(), D = root.SignalEngine.development,
            u = s.units.find((w) => w.id === Number(button.dataset.idleProbes) && !w.team && w.hp > 0 && !w.build);
          const ids = u && D.miningStatus(s, D.mineFor(s, u), u).idle;
          if (ids?.length) options.selectWorkers(ids);
          else this.render();
          return;
        }
        if (button.dataset.inspectOffer) {
          if (this.inspected === button.dataset.inspectOffer) this.closeProfile();
          else {
            this.inspect(button.dataset.inspectOffer);
            if (e.detail === 0) options.inspector.focus({ preventScroll: true });
          }
        } else if (button.hasAttribute("data-deck-back")) {
          this.openTab(this.tab);
          document.getElementById("develop-tab-" + this.tab)?.focus({ preventScroll: true });
        } else if (button.dataset.queueCycle) {
          this.queueIndex += Number(button.dataset.queueCycle);
          this.key = "";
          this.render();
        } else if (button.dataset.care) {
          options.care(button.dataset.care, Number(button.dataset.careId));
          this.key = ""; this.render();
        } else if (button.dataset.construct) {
          options.place(button.dataset.construct);
        } else if (button.dataset.productionGroup) {
          if (button.getAttribute("aria-pressed") !== "true") this.queueIndex = 0;
          this.groupKind = button.dataset.productionGroup;
          this.openTab("production");
        } else if (button.hasAttribute("data-all-buildings")) {
          this.select();
          this.expand(true);
        } else if (button.dataset.select) {
          this.select(Number(button.dataset.select));
          this.render();
        } else if (button.dataset.section) {
          this.section = button.dataset.section;
          this.expand(true);
        } else if (button.dataset.job) {
          this.job = null;
          options.buy("cancel", button.dataset.job);
          this.key = "";
          this.render();
        } else if (button.dataset.next) {
          this.requirement(button.dataset.next, button.dataset.focusTarget);
        } else if (button.dataset.rally) {
          options.rally(Number(button.dataset.rally));
        } else if (button.dataset.tab) {
          this.openTab(button.dataset.tab);
        } else if (button.dataset.action) {
          const offer = root.SignalEngine.supplyStatus(
            options.state(),
            button.dataset.action,
            button.dataset.site,
          );
          if (
            button.dataset.producer &&
            String(offer.producer?.id) !== button.dataset.producer
          ) {
            this.key = "";
            this.render();
            return;
          }
          if (offer.allowed && this.selected === null && this.tab === "production" && button.dataset.site) {
            const owner = button.dataset.site.split(",").indexOf(button.dataset.producer);
            if (owner >= 0) this.queueIndex = owner;
          }
          if (button.dataset.action === "cancel") this.job = null;
          options.buy(button.dataset.action, button.dataset.site);
        } else if (button.dataset.focus) {
          const [x, y] = button.dataset.focus.split(",").map(Number);
          options.focus(x, y);
        }
      });
    }
    reset() {
      this.offers.clear();
      this.tab = root.SignalEngine.construction.enabled(this.options.state()) ? "build" : "production";
      this.groupKind = null;
      this.queueIndex = 0;
      this.scrollPositions.clear();
      const scroll = this.el.querySelector(".shop-scroll");
      if (scroll) scroll.scrollTop = 0;
      this.select();
    }
    openTab(tab) {
      this.inspect(null);
      if (this.selected !== null) this.select();
      this.tab = tab;
      this.render();
    }
    setBuilding(id = null) {
      this.inspect(null);
      this.selected = id;
      this.job = null;
      this.section = "troops";
      this.el.scrollTop = 0;
      this.key = "";
    }
    select(id = null) {
      this.setBuilding(id);
      this.options.select?.(id);
    }
    setContext(visible, members) {
      if (this.shopVisible === visible && this.memberCount === members) return;
      this.shopVisible = visible;
      this.memberCount = members;
      if (!visible) this.inspect(null);
      else this.refreshProfile();
    }
    inspect(id) {
      const changed = this.inspected !== id;
      if (changed) {
        const mark = (key, value) => {
          if (key) this.el.querySelector('[data-inspect-offer="' + key + '"]')?.setAttribute("aria-pressed", String(value));
        };
        mark(this.inspected, false);
        this.inspected = id;
        mark(id, true);
      }
      this.refreshProfile();
      if (changed && id) this.options.inspector.scrollTop = 0;
    }
    closeProfile(restoreFocus = false) {
      const trigger = this.el.querySelector('[data-inspect-offer][aria-pressed="true"]');
      this.inspect(null);
      this.options.showSelection?.();
      if (restoreFocus) trigger?.focus({ preventScroll: true });
    }
    refreshProfile() {
      const { inspector, roster } = this.options;
      if (!inspector || !roster) return;
      const offer = this.shopVisible && this.offers.get(this.inspected);
      inspector.hidden = !offer;
      roster.hidden = !!offer;
      if (!offer) return;
      const { kind, symbol, category, item, role, status, prerequisite } = offer;
      const s = this.options.state(), D = root.SignalEngine.development, panel = root.SignalSelectionPanel;
      const timeLabel = { "Постройка": "Строительство", "Технология": "Исследование", "Войска": "Подготовка" }[category] || "Время";
      const facts = [["Стоимость", D.matter.price(item)], [timeLabel, item.time + " с"]];
      if (item.pop) facts.push(["Снабжение", item.pop]);
      facts.push(...panel.profileFacts(s, kind));
      let requirement = status ? '<p class="profile-status">' + status + '</p>' : "";
      if (prerequisite) {
        const [section, key] = prerequisite;
        requirement = `<button class="profile-jump" data-section="${section}" data-prerequisite="${key}" title="Показать · ${D.items(s)[key].label}">${status}<span aria-hidden="true">→</span></button>`;
      }
      const back = this.memberCount ? "К выделению" : "К разведчику";
      const markup = `<div class="profile-heading">${icon(symbol)}<div><small>${category}</small><h3 id="shop-profile-name">${item.label}</h3></div>` +
        `<button class="profile-return" data-field-profile aria-label="${back}" title="${back}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M6 18 18 6"/></svg></button></div>` +
        requirement + `<p class="profile-role">${role}</p>${panel.factList(facts)}`;
      panel.patch(inspector, markup);
    }
    expand(expanded) {
      this.expanded = expanded;
      this.el.closest(".command-dock").dataset.expanded = String(expanded);
      this.key = "";
      this.render();
      this.options.layout?.();
    }
    requirement(code, focusTarget) {
      const E = root.SignalEngine,
        s = this.options.state();
      const target = {
        matter: ["economy"],
        network: ["research", "network"],
        command: ["research", "command"],
        barracks: ["production", "barracks"],
        foundry: ["production", "foundry"],
        expansion: ["economy"],
        "second-node": ["economy"],
        capacity: ["economy"],
        funds: ["economy"],
        "worker-limit": ["economy"],
        exhausted: ["economy"],
      }[code];
      if (target) {
        this.select();
        this.tab = target[0];
        this.expand(true);
        if (target[1])
          document
            .getElementById("develop-" + target[1])
            ?.scrollIntoView({ block: "nearest" });
      } else if (code === "queue" || code === "researching") {
        const owner =
          s.units.find(
            (u) => u.hp > 0 && u.jobs?.some((j) => j.action === focusTarget),
          ) || s.units.find((u) => u.id === Number(focusTarget));
        if (owner) {
          this.select(owner.id);
          this.render();
        }
      } else {
        const enemy =
          code === "fortress"
            ? E.living(s, "bastion")
            : code === "secure"
              ? E.living(s, "jammer") || E.living(s, "turret")
              : null;
        const point =
          code === "relay"
            ? s.relay
            : enemy || E.development.pads(s).find((p) => p.id === focusTarget);
        if (point) this.options.focus(point.x, point.y);
      }
    }
    render() {
      const E = root.SignalEngine,
        s = this.options.state();
      if (!s.campaign) return;
      if (E.construction.enabled(s)) return this.renderConstruction(s);
      this.el.classList.remove("free-development", "command-deck");
      this.el._html = null;
      this.el.closest(".command-dock").dataset.building = String(
        this.selected !== null,
      );
      const D = E.development,
        summary = D.summary(s),
        ITEMS = D.items(s),
        long = D.extended(s);
      const key = JSON.stringify([
        this.tab,
        this.selected,
        this.expanded,
        this.section,
        this.job,
        s.economy,
        s.campaign.tier,
        s.campaign.weapons,
        s.campaign.armor,
        s.campaign.mines
          .filter((m) => E.explored(s, 0, m))
          .map((m) => m.remaining),
        s.recon?.explored[0],
        s.units
          .filter((u) => !u.team)
          .map((u) => [u.id, u.hp, u.build, u.node, u.defense, u.jobs]),
      ]);
      if (key === this.key) return;
      this.key = key;
      const focused = document.activeElement?.id,
        scroll = this.el.scrollTop,
        expandedStats = [
          ...this.el.querySelectorAll("details[open][data-unit]"),
        ].map((el) => el.dataset.unit);
      const reason = (o) =>
        o.reason === "funds"
          ? `Не хватает ${Math.max(0, o.cost - s.economy.alloy)} сплава`
          : this.options.reason(o.reason);
      const actionState = (o) =>
        o.reason === "installed"
          ? "complete"
          : o.reason === "researching"
            ? "working"
            : o.allowed
              ? "available"
              : "locked";
      const button = (action, site, label, detail = "", compact = false) => {
        const o = E.supplyStatus(s, action, site),
          item = ITEMS[action],
          producer =
            o.producer ||
            s.units.find((u) => u.id === Number(site) && u.hp > 0) ||
            E.living(
              s,
              {
                rifle: "barracks",
                scout: "barracks",
                weapons: "barracks",
                artillery: "foundry",
                armored: "foundry",
                armor: "foundry",
                network: "base",
                command: "base",
                hack: "base",
              }[action],
            ),
          id =
            "develop-" +
            action +
            (["drone", "repair", "defense", "outpost"].includes(action) && site
              ? "-" + String(site).replace(":", "-")
              : ""),
          done = o.reason === "installed",
          pending = o.reason === "researching",
          blocked = !o.allowed && !done && !pending,
          time = `${item.time} с${item.pop ? ` · ${item.pop} ${item.pop === 1 ? "место" : "места"}` : ""}`;
        const actualSite = site !== undefined ? site : producer?.id;
        const canLink = [
          "network",
          "command",
          "barracks",
          "foundry",
          "expansion",
          "second-node",
          "capacity",
          "funds",
          "worker-limit",
          "exhausted",
          "queue",
          "researching",
          "fortress",
          "secure",
          "relay",
          "distance",
          "hostiles",
        ].includes(o.reason);
        const requirement =
          !compact && (blocked || pending)
            ? `<${canLink ? "button" : "p"} id="${id}-reason" class="dev-note requirement-link" ${canLink ? `data-next="${o.reason}" data-focus-target="${o.reason === "researching" && !["repair", "defense"].includes(action) ? action : actualSite || ""}"` : ""}>${reason(o)}${canLink ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg>' : ""}</${canLink ? "button" : "p"}>`
            : "";
        return `<div class="offer"><button id="${id}" class="purchase" data-state="${actionState(o)}" data-action="${action}" ${actualSite !== undefined ? `data-site="${actualSite}"` : ""} ${producer ? `data-producer="${producer.id}"` : ""} ${o.allowed ? "" : "disabled"} ${!compact && (blocked || pending) ? `aria-describedby="${id}-reason"` : ""}><span class="purchase-label">${done ? "Исследовано" : label || item.label}<small>${done ? "Действует всю операцию" : pending ? "В очереди · после паузы" : compact && blocked ? reason(o) : time}</small></span><span class="price">${done ? "✓" : pending ? "…" : `${icon("alloy")}<span>${o.cost}<small>сплав</small></span>`}</span></button>${detail ? `<p class="dev-note">${detail}</p>` : ""}${requirement}</div>`;
      };
      const focus = (p, label) =>
        `<button class="map-link" data-focus="${p.x},${p.y}" aria-label="Показать: ${label}" title="Показать на карте"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6M8 12h8m-4-4v8"/></svg></button>`;
      const queue = (u, action) => {
        const jobs = (u?.jobs || [])
          .map((j, i) => ({ j, i }))
          .filter(({ j }) => !action || j.action === action);
        if (!jobs.length)
          return '<p class="queue-empty">Очередь свободна <span>0 / 3</span></p>';
        return `<div class="queue-caption">Очередь ${u.jobs.length} / 3 <span>${D.matter.enabled(s) ? "До начала 100% · после начала 75%" : "Нажатие — отмена · возврат 75%"}</span></div><ol class="production-queue">${jobs.map(({ j, i }) => `<li><button class="job-select" data-job="${u.id}:${j.id}" aria-label="Отменить: ${ITEMS[j.action].label}; вернуть ${D.matter.price({cost:D.matter.refund(s,j).alloy,matter:D.matter.refund(s,j).matter})}"><span>${ITEMS[j.action].label}</span><small>${i === 0 ? (ITEMS[j.action].pop && summary.population > summary.capacity ? "Нет мест" : Math.ceil(j.remaining) + " с") : "Ожидает · " + (i + 1)}</small><i style="--progress:${(1 - j.remaining / j.duration) * 100}%"></i></button></li>`).join("")}</ol>`;
      };
      const descriptions = {
        rifle: "Универсальная пехота · прикрытие и наступление",
        scout: "Без оружия · широкий обзор и быстрая разведка",
        artillery: "Дальний огонь · осада укреплений",
        armored: "Быстрый резерв · прикрытие добычи",
        drone: "Добыча и доставка сплава",
        weapons: "Урон союзников +20%",
        armor: "Урон по армии и разведчику −15%",
        network: "Ступень II · тяжёлый цех и улучшения",
        command: "Ступень III · артиллерия и проникновение",
        hack: "Отключение защиты через терминал",
        defense: "Автоогонь · урон по узлу −65%",
      };
      const stats = (action) =>
        E.C[action]
          ? `<details class="unit-details" data-unit="${action}" ${expandedStats.includes(action) ? "open" : ""}><summary>Характеристики</summary><span>Корпус ${E.C[action].hp} · скорость ${E.C[action].speed}${E.C[action].damage ? ` · базовый урон ${E.C[action].damage} · дальность ${E.C[action].range}` : action === "scout" ? " · обзор 720" : ""}</span></details>`
          : "";
      const location = (u) =>
        u.kind === "outpost"
          ? D.pads(s).find((p) => p.id === u.site)?.name || "Добывающий узел"
          : "Домашняя база";
      const card = (
        title,
        detail,
        content,
        name,
        state = "available",
        top = "",
        unit = null,
      ) =>
        `<article class="card" data-state="${state}"><header>${this.selected !== null ? '<button class="building-back" data-all-buildings aria-label="Все здания" title="Все здания">←</button>' : ""}${this.selected === null ? `<span class="dev-icon">${icon(name)}</span>` : ""}<div><strong>${unit ? `<button class="building-title" data-select="${unit.id}">${title}<span aria-hidden="true"> ›</span></button>` : title}</strong><small>${detail}</small></div>${top}</header>${content}</article>`;
      const maintenance = (u) => {
        if (!long) return "";
        let html = "";
        if (["base", "outpost"].includes(u.kind) && !u.defense)
          html += button(
            "defense",
            u.id,
            "Защита узла",
            "Автоогонь · урон по узлу −65%",
          );
        if (u.hp < E.C[u.kind].hp)
          html += button(
            "repair",
            u.id,
            "Ремонт корпуса",
            `Корпус ${Math.ceil((u.hp / E.C[u.kind].hp) * 100)}% · ремонт +55% корпуса`,
          );
        return html ? `<div class="dev-service">${html}</div>` : "";
      };
      const construction = (u) =>
        `<div class="dev-build"><span>Строительство</span><strong>${Math.ceil(u.build)} с</strong><i style="--progress:${(1 - u.build / ITEMS[u.kind].time) * 100}%"></i></div>`;
      let content = "";
      const selected = s.units.find(
        (u) => u.id === this.selected && !u.team && u.hp > 0,
      );
      if (this.selected !== null) {
        if (!selected)
          content =
            '<div class="building-missing"><strong>Здание уничтожено</strong><p>Очередь потеряна. Выберите другое здание.</p><button data-all-buildings>Все здания</button></div>';
        else {
          const u = selected,
            title = ITEMS[u.kind]?.label || "Посадочный узел";
          let controls;
          if (u.build > 0)
            controls =
              construction(u) +
              `<p class="dev-note">${u.kind === "outpost" && E.dist(E.hero(s), u) > 210 ? "Подведите разведчика: стройка приостановлена" : "Продолжится после выхода из паузы"}</p>`;
          else {
            const troops =
              u.kind === "barracks"
                ? ["rifle", ...(E.fogged(s) ? ["scout"] : [])]
                : u.kind === "foundry"
                  ? root.SignalSelectionPanel.recruits("foundry", ITEMS)
                  : ["drone"];
            const tech =
              u.kind === "barracks"
                ? ["weapons"]
                : u.kind === "foundry"
                  ? ["armor"]
                  : u.kind === "base"
                    ? [
                        "network",
                        ...(long ? ["command"] : []),
                        "hack",
                        ...(long ? ["defense"] : []),
                      ]
                    : long
                      ? ["defense"]
                      : [];
            controls = `<div class="catalog"><div class="building-tabs" role="tablist" aria-label="Производство здания"><button id="building-tab-troops" role="tab" data-section="troops" aria-selected="${this.section === "troops"}">Войска</button>${tech.length ? `<button id="building-tab-tech" role="tab" data-section="tech" aria-selected="${this.section === "tech"}">Улучшения</button>` : ""}</div><div class="unit-offers">${(this.section === "tech" && tech.length ? tech : troops).map((a) => `<div class="unit-offer">${button(a, u.id, ITEMS[a].label, "", true)}</div>`).join("")}</div></div><div class="building-queue">${queue(u)}</div><div class="building-context">${(this
              .section === "tech" && tech.length
              ? tech
              : troops
            )
              .map((a) => {
                const o = E.supplyStatus(s, a, u.id);
                return `<p class="dev-note">${descriptions[a]}</p>${stats(a)}${!o.allowed && o.reason !== "installed" ? `<button id="develop-${a}-reason" class="requirement-link dev-note" data-next="${o.reason}" data-focus-target="${o.reason === "researching" ? a : u.id}">${reason(o)} <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg></button>` : ""}`;
              })
              .join("")}</div>`;
            controls += `<div class="building-service">${["barracks", "foundry"].includes(u.kind) ? `<button class="rally-button" data-rally="${u.id}">Точка сбора <span>↗</span></button>` : ""}${long ? button("repair", u.id, "Ремонт", "", true) : ""}</div>`;
          }
          content = card(
            title,
            `${location(u)} · корпус ${Math.ceil(u.hp)} / ${E.C[u.kind].hp}`,
            controls,
            u.kind,
            "ready",
            focus(u, title),
          );
        }
      } else if (this.tab === "economy") {
        const nodes = [
          { ...E.living(s, "base"), id: "home", name: "Посадочный узел" },
          ...E.pads(s),
        ];
        content = nodes
          .map((p, i) => {
            const u = s.units.find(
                (u) =>
                  u.hp > 0 &&
                  (p.id === "home"
                    ? u.kind === "base"
                    : u.kind === "outpost" && u.site === p.id),
              ),
              mine = s.campaign.mines.find((m) => m.id === p.id),
              title = i ? `${i} · ${p.name}` : p.name;
            if (!u)
              return card(
                title,
                "Добыча сплава · +3 места в отряде",
                button("outpost", p.id, "Построить узел"),
                "node",
                actionState(E.supplyStatus(s, "outpost", p.id)),
                focus(p, p.name),
              );
            if (u.build > 0)
              return card(
                title,
                "Добыча сплава · +3 места в отряде",
                construction(u) +
                  `<p class="dev-note">${E.dist(E.hero(s), u) <= 210 ? "Разведчик обеспечивает стройку" : "Подведите разведчика: стройка приостановлена"}</p>`,
                "node",
                "working",
                focus(u, p.name),
              );
            const count = D.workers(s, u).length;
            const ore = `<div class="dev-ore"><span>Запас сплава</span><strong>${mine.remaining}</strong><i style="--progress:${(mine.remaining / mine.stock) * 100}%"></i></div>`;
            return card(
              title,
              `${Math.min(4, count)} / 4 дрона${count > 4 ? ` · ${count - 4} в резерве` : ""}${u.defense ? " · защита установлена" : ""}`,
              ore +
                button("drone", u.id, "Обучить дрона") +
                queue(u) +
                maintenance(u),
              "node",
              "ready",
              focus(u, p.name),
              u,
            );
          })
          .join("");
      } else if (this.tab === "production") {
        for (const kind of ["barracks", "foundry"]) {
          const u = s.units.find((u) => u.kind === kind && u.hp > 0),
            label = ITEMS[kind].label,
            detail =
              kind === "barracks"
                ? "Пехота и усиление огня"
                : "Артиллерия и защита армии";
          if (!u)
            content += card(
              label,
              detail,
              button(kind, undefined, "Построить"),
              kind,
              actionState(E.supplyStatus(s, kind)),
              focus(D.buildings(s)[kind], label),
            );
          else if (u.build > 0)
            content += card(
              label,
              detail,
              construction(u) +
                '<p class="dev-note">Продолжится после выхода из паузы</p>',
              kind,
              "working",
              focus(u, label),
              u,
            );
          else {
            const action = kind === "barracks" ? "rifle" : "artillery";
            content += card(
              label,
              detail,
              button(
                action,
                undefined,
                action === "rifle" ? "Обучить бойца" : "Собрать орудие",
              ) +
                (kind === "foundry" && ITEMS.armored ? button("armored", u.id, "Собрать бронемашину", descriptions.armored) : "") +
                (kind === "barracks" && E.fogged(s)
                  ? button(
                      "scout",
                      undefined,
                      "Обучить дозорного",
                      descriptions.scout,
                    )
                  : "") +
                queue(u) +
                '<p class="dev-note">Очередь и точка сбора — в панели здания</p>' +
                maintenance(u),
              kind,
              "ready",
              focus(u, label),
              u,
            );
          }
        }
      } else {
        for (const [action, detail] of [
          [
            "network",
            long
              ? "Ступень II · цех и улучшения армии"
              : "Открывает цех и модуль проникновения",
          ],
          ...(long
            ? [["command", "Ступень III · артиллерия и проникновение"]]
            : []),
          ["hack", "Отключение защиты через терминал"],
          ["weapons", "Урон союзников +20%"],
          ["armor", "Урон по разведчику и армии −15%"],
        ]) {
          const o = E.supplyStatus(s, action),
            producer = s.units.find(
              (u) => u.hp > 0 && u.jobs?.some((j) => j.action === action),
            );
          content += card(
            ITEMS[action].label,
            detail,
            button(action, undefined, "Исследовать") + queue(producer, action),
            action,
            actionState(o),
          );
        }
      }
      this.el.innerHTML = `<div class="dev-tabs" role="tablist" aria-label="Развитие базы">${[
        ["economy", "Добыча"],
        ["production", "Производство"],
        ["research", "Технологии"],
      ]
        .map(
          ([id, label]) =>
            `<button id="develop-tab-${id}" role="tab" aria-selected="${this.tab === id}" aria-controls="development-body" data-tab="${id}">${label}</button>`,
        )
        .join(
          "",
        )}</div><div id="development-body" role="tabpanel" aria-labelledby="develop-tab-${this.tab}">${content}</div>`;
      if (this.selected !== null) {
        this.el.querySelector(".dev-tabs").outerHTML = "";
        const body = this.el.querySelector("#development-body");
        body.classList.add("producer");
        body.removeAttribute("role");
        body.removeAttribute("aria-labelledby");
      }
      this.el.scrollTop = scroll;
      this.options.layout?.();
      if (focused && document.getElementById(focused))
        document.getElementById(focused).focus({ preventScroll: true });
    }
    renderConstruction(s) {
      const E = root.SignalEngine,
        D = E.development,
        C = E.construction,
        items = D.items(s),
        alive = s.units.filter((u) => u.hp > 0 && !u.team),
        name = (u) => {
          const label = items[u.kind]?.label || "Посадочный узел",
            peers = alive.filter((v) => v.kind === u.kind);
          return u.construction && peers.length > 1 ? label + " №" + (peers.indexOf(u) + 1) : label;
        },
        roles = {
          condenser: "На кратере · 2 зонда · тёмная материя",
          logistics: "+12 снабжения · +4 зонда · 2×2",
          bunker: "4 места · дальность и обзор +25%",
          barracks: items.medic ? "Пехота, разведка и лечение" : "Бойцы и дозорные",
          outpost: "4×4 · рядом со свободным месторождением",
          foundry: items.armored ? "Бронемашины и артиллерия" : "Тяжёлая артиллерия",
          arsenal: "Улучшения армии и проникновение",
          rifle: E.balance.enabled(s) ? "Основная пехота · 11 клеток" : "Основная боевая пехота",
          medic: "Лечит бойцов и героя · " + E.support.fieldCare.range / 40 + " клетки",
          shield: "Принимает огонь спереди · сектор " + Math.round(E.support.plate.halfAngle * 360 / Math.PI) + "°",
          grenadier: "Огонь по площади · радиус " + E.GRENADE.radius / 40 + " кл. · цель успевает выйти из круга",
          armored: "Быстрый резерв · защита добычи · 9 клеток",
          scout: E.balance.enabled(s) ? "Разведка · обзор 24,5 клетки" : "Дальний обзор и разведка",
          artillery: E.balance.enabled(s) ? "20 клеток · огонь с разведкой" : "Дальнобойный огонь по укреплениям",
          drone: "Добыча, строительство и ремонт",
          network: "Ступень II · цех и арсенал",
          command: "Ступень III · артиллерия и проникновение",
          weapons: "Урон союзников +20%",
          armor: "Входящий урон −15%",
          hack: "Отключение защиты через терминал",
          defense: "Защита базы или экстрактора",
          repair: "Восстановить прочность здания",
        },
        reason = (o) =>
          o.reason === "funds"
            ? `Не хватает ${Math.max(0, o.cost - s.economy.alloy)} сплава`
            : o.reason === "matter" ? `Не хватает ${Math.max(0, o.matter - (s.economy.matter || 0))} материи` : this.options.reason(o.reason);
      const key = JSON.stringify([
        this.tab,
        this.selected,
        this.groupKind,
        this.section,
        this.queueIndex,
        innerWidth,
        innerHeight,
        this.el.clientWidth,
        s.economy,
        s.campaign.tier,
        s.campaign.weapons,
        s.campaign.armor,
        s.recon.explored[0],
        alive.map((u) => [u.id, u.hp, u.build, u.node, u.construction, u.jobs,
          u.workerTask && [u.workerTask.kind, u.workerTask.targetId], u.buildingId, u.care]),
        s.campaign.mines.map((m) => m.remaining),
      ]);
      if (key === this.key) return;
      this.key = key;
      const offers = new Map(), panel = root.SignalSelectionPanel, buildingRoles = panel.buildingRoles(items);
      const requirementFor = (code) => {
        if (code === "network" || code === "command") return ["research", code];
        if (["barracks", "foundry", "arsenal"].includes(code)) {
          if (!alive.some(u => u.kind === code && u.build)) return ["build", code];
        }
        if (code === "second-node" || code === "expansion") return ["build", "outpost"];
        if (code === "capacity" && D.capacity(s) < 120) return ["build", D.logistics(s) ? "logistics" : "outpost"];
        if (code === "worker-limit" && D.logistics(s) && D.workerCapacity(s) < 48) return ["build", "logistics"];
        if (code === "matter" && D.matter.enabled(s)) return ["economy", "condenser"];
        return null;
      };
      // Keep action targets and names stationary even when a purchase changes
      // the limiting resource, available supply, technology or queue length.
      const purpose = {
        barracks: "Пехота и поддержка", foundry: "Бронетехника", arsenal: "Оружие и броня",
        outpost: "Сплав и лечение", bunker: "Укрытие для 4", condenser: "Тёмная материя",
        logistics: "+12 мест · +4 зонда", rifle: "Основная пехота", scout: "Разведка",
        medic: "Лечение", shield: "Передний ряд", grenadier: "Урон по площади",
        armored: "Защита фланга", artillery: "Дальний огонь", drone: "Добыча и ремонт",
        network: "Цех и арсенал", command: "Артиллерия и взлом",
        weapons: "+20% к урону", armor: "−15% урона по вам", hack: "Взлом терминала",
      };
      const prompt = (kind, code, note) => {
        if (code === "funds") return "Не хватает " + Math.max(0, items[kind].cost - s.economy.alloy) + " сплава";
        if (code === "matter") return "Не хватает " + Math.max(0, items[kind].matter - (s.economy.matter || 0)) + " материи";
        return ({ network: "Нужна сеть управления", command: "Нужен контур III", arsenal: "Нужен арсенал",
          barracks: "Нужны казармы", foundry: "Нужен цех", capacity: "Нет снабжения",
          queue: "Очередь полна", "worker-limit": "Лимит зондов", installed: "Исследовано",
          construction: "Строится", expansion: "Нужен экстрактор", "second-node": "Нужен экстрактор",
        })[code] || note;
      };
      const tile = (id, label, detail, note, attrs = "", symbol = "node", kind = null, code = null) => {
        const locked = attrs.includes("disabled"), item = items[kind], done = detail === "Исследовано";
        const title = [label, detail, note].filter(Boolean).join(" · ").replaceAll('"', "&quot;");
        const price = item && !done
          ? '<b class="cost-alloy"><i data-glyph="alloy" aria-hidden="true"></i>' + item.cost +
            '</b><span class="currency"> сплава</span>' +
            (item.matter ? '<b class="cost-matter"><i data-glyph="glass" aria-hidden="true"></i>' +
              item.matter + '</b><span class="currency"> материи</span>' : "") +
            '<span class="offer-time">' + item.time + ' с</span>'
          : detail;
        const caption = !item || done ? "" : locked ? prompt(kind, code, note) : purpose[kind];
        const description = '<span class="offer-copy"><strong>' + label + '</strong>' +
          (caption ? '<span class="offer-summary">' + caption + '</span>' : "") +
          '<small>' + price + '</small>' + (note ? '<em>' + note + '</em>' : "") + '</span>';
        const button = `<button ${id ? `id="${id}"` : ""} data-key="${id || label}" class="command-tile" title="${title}" aria-label="${title}" ${attrs}>${icon(symbol)}${description}</button>`;
        if (!kind || !this.options.inspector) return button;
        const building = !!C.shapes[kind];
        offers.set(id, { kind, item, symbol, category: building ? "Постройка" : E.C[kind] ? "Войска" : ["repair", "defense"].includes(kind) ? "Обслуживание" : "Технология",
          role: building ? buildingRoles[kind] : roles[kind], prerequisite: locked ? requirementFor(code) : null,
          status: locked ? (detail === "Исследовано" ? detail : note) : "" });
        return `<div class="shop-offer" data-key="offer-${id}">${button}<button class="offer-info" data-inspect-offer="${id}" aria-controls="shop-inspector" aria-pressed="${this.inspected === id}" aria-label="Характеристики: ${item.label}" title="Характеристики: ${item.label}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5m0-9v1"/></svg></button></div>`;
      };
      const construct = (kind, label = items[kind].label) => {
        const o = C.availability(s, kind);
        return tile(
          "develop-" + kind,
          label,
          `${D.matter.price(items[kind])} · ${items[kind].time} с`,
          o.allowed ? roles[kind] : reason(o),
          `data-construct="${kind}" ${o.allowed ? "" : "disabled"}`,
          kind,
          kind,
          o.reason,
        );
      };
      const purchase = (action, ids) => {
        const site = Array.isArray(ids) ? ids.join(",") : ids,
          o = E.supplyStatus(s, action, site),
          item = items[action],
          done = o.reason === "installed";
        return tile(
          "develop-" +
            action +
            (["drone", "repair", "defense"].includes(action) && site
              ? "-" + site
              : ""),
          item.label,
          done ? "Исследовано" : `${D.matter.price(item)} · ${item.time} с`,
          done
            ? "Действует всю операцию"
            : o.allowed
              ? roles[action] || "Нажмите для заказа"
              : reason(o),
          `data-action="${action}" ${site !== undefined ? `data-site="${site}"` : ""} ${o.producer ? `data-producer="${o.producer.id}"` : ""} ${o.allowed ? "" : "disabled"}`,
          paths[action] || ["rifle", "scout", "medic", "shield", "grenadier", "armored", "artillery", "drone"].includes(action) ? action : "command",
          action,
          o.reason,
        );
      };
      let queueKind = null;
      const queue = (u, cycle = false) => {
        queueKind = u.kind;
        const producers = cycle ? alive.filter((b) => b.kind === u.kind && !b.build) : [u],
          position = producers.indexOf(u) + 1;
        const count = u.jobs.length + "/3",
          matching = root.SignalSelectionPanel.recruits(u.kind, items).length ?
            alive.filter((v) => v.kind === u.kind).length : 0;
        const owner =
          this.selected === null
            ? `<button class="deck-producer" data-sequence="${cycle ? position + '/' + producers.length : count}" data-select="${u.id}" title="Открыть ${name(u)}" aria-label="${name(u)} · очередь ${count}"><span class="queue-owner">${items[u.kind].label}</span> <span class="queue-count">${cycle ? "№" + position + " · " : ""}${count} ›</span></button>`
            : `<span>Очередь · ${count}</span>` + (matching > 1 ?
              `<button data-all-producers="${u.kind}" title="Выбрать все здания этого типа">Все ×${matching}</button>` : "");
        return `<div class="deck-queue-heading">${owner}${cycle ? '<button data-queue-cycle="-1" aria-label="Предыдущее производство">‹</button><button data-queue-cycle="1" aria-label="Следующее производство">›</button>' : ""}</div><div class="free-queue" role="group" aria-label="Очередь заказов">${[
          0, 1, 2,
        ]
          .map((i) => {
            const j = u.jobs[i];
            if (!j) return '<div class="free-queue-empty" aria-hidden="true">—</div>';
            const refund = D.matter.refund(s, j);
            const cancel = `Отменить «${items[j.action].label}» и вернуть ${D.matter.price({cost:refund.alloy,matter:refund.matter})}`;
            return `<button class="job-select" data-key="job-${j.id}" data-job="${u.id}:${j.id}" title="${cancel}" aria-label="${cancel}">${icon(j.action)}<span>${items[j.action].label}</span><small>${i ? "Ожидает" : D.supplyBlocked(s, j) ? "Нет снабжения" : j.remaining ? Math.ceil(j.remaining) + " с" : "Выход занят"}</small><i style="--progress:${(1 - j.remaining / j.duration) * 100}%"></i></button>`;
          })
          .join("")}</div>`;
      };
      let heading = "", group = "",
        cards = [],
        extra = "",
        sections = "";
      const selected = alive.find((u) => u.id === this.selected);
      if (this.selected !== null) {
        if (!selected) {
          this.select();
          this.render();
          return;
        }
        heading = name(selected);
        if (selected.build > 0) {
          const progress = Math.floor(
              (1 - selected.build / items[selected.kind].time) * 100,
            ),
            worker = alive.find(
              (w) => w.id === selected.construction.builderId,
            ),
            replacement = C.replacement(s, selected.id);
          extra = `<div class="deck-build-status"><strong>${worker ? "Строительство" : "Ожидает строителя"} · ${progress}%</strong><progress max="100" value="${progress}"></progress></div>`;
          if (!worker)
            cards.push(
              tile(
                "",
                "Назначить дрона",
                "Продолжить стройку",
                replacement.allowed ? "Свободный дрон" : reason(replacement),
                `data-action="assign-builder" data-site="${selected.id}" ${replacement.allowed ? "" : "disabled"}`,
              ),
            );
          cards.push(
            tile(
              "",
              "Отменить стройку",
              `Вернуть ${-E.supplyStatus(s, "cancel-build", selected.id).cost} сплава`,
              "Площадка освободится",
              `data-action="cancel-build" data-site="${selected.id}"`,
            ),
          );
        } else {
          const troops = root.SignalSelectionPanel.recruits(selected.kind, items),
            tech =
              {
                base: ["network", "command", "defense"],
                outpost: ["defense"],
                barracks: [],
                foundry: [],
                arsenal: ["weapons", "armor", "hack"],
              }[selected.kind] || [],
            section =
              this.section === "troops" && !troops.length
                ? selected.kind === "bunker" ? "care" : ["logistics", "condenser"].includes(selected.kind) ? "service" : "tech"
                : this.section;
          sections = `<div class="building-tabs">${troops.length ? `<button data-section="troops" aria-pressed="${section === "troops"}">Выпуск</button>` : ""}${tech.length ? `<button data-section="tech" aria-pressed="${section === "tech"}">Технологии</button>` : ""}${E.support.facility(selected) ? `<button data-section="care" aria-pressed="${section === "care"}">${selected.kind === "bunker" ? "Гарнизон" : "Лечение"}</button>` : ""}<button data-section="service" aria-pressed="${section === "service"}">Здание</button></div>`;
          if (section === "care" && E.support.facility(selected)) {
            const patients = E.support.occupants(s, selected.id), h = E.hero(s), bunker = selected.kind === "bunker";
            cards = [tile("develop-heal-hero", bunker ? "Занять героем" : "Лечить разведчика", bunker ? "Дальность, обзор +25%" : "Внутри · 8 прочности/с", bunker ? h.care?.facility === selected.id ? "Уже в гарнизоне" : h.care ? "Сначала выйти из укрытия" : patients.length >= 4 ? "Все места заняты" : "Стрельба под вашим управлением" : "Автоматический выход после лечения",
              `data-care="admit" data-care-id="${selected.id}" ${(!bunker && h.hp >= E.C.hero.hp) || h.care || patients.length >= 4 ? "disabled" : ""}`, bunker ? "bunker" : "repair"),
              tile("develop-exit-all", "Вывести всех", `Занято ${patients.length} из 4 мест`, "Выход всех бойцов по вашему приказу",
                `data-care="evacuate" data-care-id="${selected.id}" ${patients.length ? "" : "disabled"}`, "command"),
              ...patients.map((u) => tile("develop-patient-" + u.id, items[u.kind]?.label || "Разведчик",
                Math.ceil(u.hp) + " / " + E.C[u.kind].hp + (u.care.inside ? u.care.exit ? " · выход занят" : bunker ? " · в гарнизоне" : u.hp >= E.C[u.kind].hp ? " · вылечен" : " · лечится" : " · в пути"), !bunker && u.care.inside && !u.care.exit && u.hp >= E.C[u.kind].hp ? "Выходит автоматически" : "Нажать — выйти",
                `data-care="exit" data-care-id="${u.id}"`, bunker ? "bunker" : "repair"))];
            if (bunker) {
              cards = cards.slice(0, 2);
              extra = '<div class="deck-queue-heading"><span>Гарнизон · ' + patients.length + '/4</span><small>Нажатие на бойца — выход</small></div>' +
                '<div class="free-queue bunker-slots">' + [0, 1, 2, 3].map((slot) => {
                  const u = patients.find((v) => v.care.slot === slot),
                    title = u ? (items[u.kind]?.label || 'Разведчик') + ' · ' + Math.ceil(u.hp) + '/' + E.C[u.kind].hp +
                      (u.care.exit ? ' · выход занят' : u.care.inside ? ' · в гарнизоне' : ' · в пути') + ' · нажать для выхода' : 'Свободное место ' + (slot + 1);
                  return u ? '<button class="roster-unit" data-care="exit" data-care-id="' + u.id + '" aria-label="Вывести: ' + title + '" title="' + title + '">' +
                    root.SignalSelectionPanel.icon(u.kind) + '<small class="roster-badge">' + (u.care.inside ? '◆' : '↗') + '</small></button>' :
                    '<span class="free-queue-empty" title="' + title + '">·</span>';
                }).join('') + '</div>';
            }
          } else if (selected.kind === "condenser" && section === "service") {
            const mine = D.mineFor(s, selected), crew = D.miningStatus(s, mine, selected).used,
              o = E.supplyStatus(s, "staff-condenser", selected.id);
            extra = `<div class="deck-build-status"><strong>Зонды ${crew} / 2 · в кратере ${mine.remaining} материи</strong><small>Прочность ${Math.ceil(selected.hp)} / ${E.C.condenser.hp} · груз поступает после доставки</small></div>`;
            cards = [tile("develop-staff-condenser", "Назначить зондов", "До двух на кратере",
              o.allowed ? "Перевести ближайших с добычи сплава" : reason(o),
              `data-action="staff-condenser" data-site="${selected.id}" ${o.allowed ? "" : "disabled"}`, "drone"),
              tile("", "Показать на карте", "Перейти к конденсатору", "", `data-focus="${selected.x},${selected.y}"`, "condenser")];
            if (selected.hp < E.C.condenser.hp) {
              const repair = C.repairOffer(s, selected.id);
              cards.push(tile("develop-repair-drone", "Ремонт зондом", "12 прочности/с · 1 сплава за 8",
                repair.allowed ? "После ремонта вернётся к добыче" : reason(repair),
                `data-action="repair-drone" data-site="${selected.id}" ${repair.allowed ? "" : "disabled"}`, "repair"));
            }
          } else if (section === "service") {
            const offer = C.repairOffer(s, selected.id),
              crew = alive.filter((w) => w.workerTask?.kind === "repair" && w.workerTask.targetId === selected.id);
            extra = `<div class="deck-build-status"><strong>Прочность ${Math.ceil(selected.hp)} / ${E.C[selected.kind].hp}${crew.length ? ` · Зонды: ${crew.length}` : ""}</strong><progress max="${E.C[selected.kind].hp}" value="${selected.hp}"></progress></div>`;
            if (selected.kind === "logistics") extra += `<p class="deck-empty">+12 снабжения армии · +4 зонда<br>Армия: ${D.capacity(s)} / 120 · Зонды: ${D.workerCapacity(s)} / 48</p>`;
            cards = [
              tile("develop-repair-drone", crew.length ? "Добавить зонда" : "Ремонт зондом",
                "12 прочности/с · 1 сплава за 8",
                offer.allowed ? s.economy.alloy ? "После ремонта вернётся к добыче" : "Начнёт работу, когда появится сплав" : reason(offer),
                `data-action="repair-drone" data-site="${selected.id}" ${offer.allowed ? "" : "disabled"}`, "repair"),
              ...(crew.length ? [tile("develop-stop-repair", "К добыче", "Отозвать ремонтных зондов",
                "Собранный груз сохраняется", `data-action="stop-repair" data-site="${selected.id}"`, "alloy")] : []),
              // Old operations retain their paid repair queue when continued.
              ...(!E.balance.enabled(s) ? [purchase("repair", selected.id)] : []),
              tile(
                "",
                "Точка выхода",
                "Укажите точку или ведущего",
                "Здание остаётся на месте",
                `data-rally="${selected.id}"`,
              ),
              tile(
                "",
                "Показать на карте",
                "Перейти к зданию",
                "Перейти к зданию",
                `data-focus="${selected.x},${selected.y}"`,
              ),
            ];
          } else {
            cards = (section === "tech" ? tech : troops).map((a) =>
              purchase(a, selected.id),
            );
            extra = queue(selected);
          }
        }
      } else if (this.tab === "production") {
        const kind = this.groupKind || producerKinds.find((k) => alive.some((u) => u.kind === k && !u.build)) || "barracks";
        group = kind;
        const buildings = alive.filter((u) => u.kind === kind),
          ready = buildings.filter((u) => !u.build),
          list = kind === "arsenal" ? ["weapons", "armor", "hack"] : root.SignalSelectionPanel.recruits(kind, items);
        sections = '<div class="building-tabs producer-types" role="group" aria-label="Производство">' +
          producerKinds.map((k) => `<button data-production-group="${k}" aria-pressed="${k === kind}" title="${items[k].label}">${k === "foundry" ? "Тяжёлый цех" : items[k].label}</button>`).join("") + "</div>";
        if (ready.length) {
          cards = list.map((action) => purchase(action, ready.map((u) => u.id)));
          const index = ((this.queueIndex % ready.length) + ready.length) % ready.length;
          extra = queue(ready[index], ready.length > 1);
        } else {
          cards = buildings.map((u) => tile("", name(u), "Строится", "Открыть стройку", `data-select="${u.id}"`, kind));
          cards.push(construct(kind, "Построить " + items[kind].label.toLowerCase()));
        }
      } else if (this.tab === "build") {
        cards = ["barracks", "outpost", ...(D.matter.enabled(s) ? ["condenser"] : []), ...(D.logistics(s) ? ["logistics"] : []), "bunker", "foundry", "arsenal"].map((kind) => construct(kind));
      } else if (this.tab === "economy") {
        cards = [
          construct("outpost"),
          ...alive
            .filter((u) => ["base", "outpost", "condenser"].includes(u.kind))
            .map((u) => {
              const mine = D.mineFor(s, u), title = name(u),
                { empty, used, capacity, idle } = D.miningStatus(s, mine, u);
              const card = tile(
                "", title,
                u.build ? "Строится · " + Math.floor((1 - u.build / items[u.kind].time) * 100) + "%" :
                  empty ? "Истощено" : "Зонды " + used + "/" + capacity,
                u.kind === "condenser" ? "Рабочие и добыча материи" : "Открыть выпуск и очередь",
                `data-select="${u.id}"`, u.kind === "condenser" ? "condenser" : "alloy",
              );
              if (u.build || !idle.length) return card;
              const pick = "Выделить свободных зондов · " + idle.length + " · " + title;
              return `<div class="shop-offer mine-offer" data-key="mine-${u.id}">${card}` +
                `<button class="mine-standby" data-idle-probes="${u.id}" title="${pick}" aria-label="${pick}">` +
                `<strong>${idle.length}</strong><small>Свободно</small></button></div>`;
            }),
          ...(D.matter.enabled(s) ? [construct("condenser")] : []),
        ];
      } else {
        cards = ["network", "command", "weapons", "armor", "hack"].map((a) =>
          purchase(a),
        );
      }
      const dock = this.el.closest(".command-dock");
      this.el.classList.add("free-development", "command-deck");
      dock.dataset.compact = String(this.el.clientWidth < 600);
      dock.dataset.deckDetail = String(!!selected || this.tab === "production");
      this.el.dataset.category = selected ? "selection" : this.tab;
      this.el.toggleAttribute("data-recruits", ["barracks", "foundry"].includes(queueKind));
      dock.dataset.building = String(!!selected);
      const highlighted = selected && !selected.build ?
        queueKind === "arsenal" || this.section === "tech" ? "research" :
          ["barracks", "foundry"].includes(queueKind) ? "production" :
          ["base", "outpost", "condenser"].includes(selected.kind) ? "economy" : "build"
        : this.tab;
      const tabs = Object.entries(categories).map(([id, label]) =>
        `<button id="develop-tab-${id}" role="tab" aria-selected="${highlighted === id}" aria-controls="development-body" tabindex="${highlighted === id ? 0 : -1}" data-tab="${id}">${label}</button>`).join("");
      const back = selected ? `<button class="deck-building-back" data-deck-back title="Вернуться в раздел «${categories[this.tab]}»" aria-label="Вернуться в раздел «${categories[this.tab]}»"><span aria-hidden="true">‹</span><span class="back-name"> ${heading}</span></button>` : "";
      const viewKey = selected ? `building-${selected.id}-${this.section}` : this.tab + group;
      const catalogue = cards.join("") || '<p class="deck-empty">Пока нет доступных объектов</p>';
      const previous = this.el.querySelector(".shop-scroll");
      const changedView = previous?.dataset.key !== viewKey;
      if (previous && changedView) this.scrollPositions.set(previous.dataset.key, previous.scrollTop);
      root.SignalSelectionPanel.patch(this.el,
        `<nav class="shop-categories" role="tablist" aria-label="Разделы магазина">${tabs}</nav>` +
        `<div class="shop-context" ${back || sections ? "" : "hidden"}>${back}${sections}</div>` +
        `<div id="development-body" class="shop-body" role="tabpanel" aria-labelledby="develop-tab-${highlighted}">` +
        `<div class="shop-scroll" data-key="${viewKey}"><div class="command-grid">${catalogue}</div></div>` +
        `<div class="shop-tail" ${extra ? "" : "hidden"}>${extra}</div></div>`);
      if (changedView) this.el.querySelector(".shop-scroll").scrollTop = this.scrollPositions.get(viewKey) || 0;
      this.offers = offers;
      if (!offers.has(this.inspected)) this.inspected = null;
      this.refreshProfile();
      this.options.layout?.();
    }
  }
  root.SignalDevelopmentPanel = DevelopmentPanel;
})(window);
