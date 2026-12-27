/* Layered, bounded procedural audio. No network assets or progress state. */
(function (root) {
  "use strict";
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // Broadcasts never use the coordinates of a distant transmitter for pan.
  // Local enemy sounds reach this layer only through observed events/units.
  const radio = new Set([
    "order", "collect", "field-task", "upgrade", "build", "post-ready",
    "salvage", "reload", "end", "raid", "objective", "online", "breach",
    "front-warning", "front-link", "front-contested", "archive-warning", "archive-open", "archive-claimed",
  ]);
  const warning = new Set(["front-warning", "raid", "archive-warning"]);
  const link = new Set(["front-link", "online", "archive-open", "archive-claimed"]);
  const artillery = new Set(["citadel", "bastion", "mortar"]);
  const dangerous = new Set([...artillery, "tank", "bomber", "rocket", "flamer"]);
  const major = new Set(["citadel", "base", "bastion", "jammer", "archive-depot"]);
  const voiceLimit = 24;
  const pitch = index => 1 + (index - 3) * .016;

  // Shared envelopes for live playback and the mono effects bank. Offset
  // each layer in the seeded noise bed so coincident hits don't phase-lock.
  function layers(c, buffer, output, now, variation, nodes, attach, release = .005) {
    let offset = variation * 103;
    function layer(wave, start, end, duration, level, delay, attack, filter) {
      const t = now + delay, peak = t + Math.min(duration * .72, attack);
      const envelope = c.createGain(), sample = wave === "noise";
      const source = sample ? c.createBufferSource() : c.createOscillator();
      let frequency;
      if (sample) {
        source.buffer = buffer;
        const color = c.createBiquadFilter();
        color.type = filter;
        color.Q.value = filter === "bandpass" ? 1.15 : .65;
        frequency = color.frequency;
        envelope.connect(color);
        color.connect(output);
        nodes?.push(color);
      } else {
        source.type = wave;
        frequency = source.frequency;
        envelope.connect(output);
      }
      source.connect(envelope);
      // A scheduled source can start one sample before its automation.
      // Unity gain for that sample produces a click on the delayed bolt.
      envelope.gain.value = 0;
      frequency.setValueAtTime(start, t);
      frequency.exponentialRampToValueAtTime(end, t + duration * .83);
      envelope.gain.setValueAtTime(0, t);
      envelope.gain.linearRampToValueAtTime(level, peak);
      envelope.gain.exponentialRampToValueAtTime(level * .035, peak + (t + duration - peak) * .76);
      envelope.gain.exponentialRampToValueAtTime(.00001, t + duration);
      envelope.gain.linearRampToValueAtTime(0, t + duration + .001);
      nodes?.push(envelope);
      attach?.(source);
      if (sample) source.start(t, ((offset += 157) % 739) / 1000);
      else source.start(t);
      source.stop(t + duration + release);
    }
    const tone = (f, end, len, level, delay = 0, wave = "sine", attack = .003) =>
      layer(wave, f, end, len, level, delay, attack);
    const noise = (f, end, len, level, delay = 0, filter = "lowpass", attack = .002) =>
      layer("noise", f, end, len, level, delay, attack, filter);
    return { tone, noise };
  }

  function shotKind(e) {
    switch (e.kind) {
      case "runner": case "armored": case "hero": case "tank": case "warden":
        return e.kind;
      case "turret": case "bastion": case "base": case "outpost":
        return "turret";
      case "shield": return "sidearm";
      default: return e.team ? "sentinel" : "rifle";
    }
  }
  // [duration including the tail, variations]. Only these frequently
  // repeated events get a bank entry. Slow messages remain live.
  const samples = {
    hero: [.25, 7], rifle: [.19, 5], sidearm: [.155, 3], armored: [.29, 5],
    runner: [.18, 3], sentinel: [.19, 5], warden: [.25, 5], turret: [.28, 3],
    tank: [.38, 3], mortar: [.55, 3], cannon: [.54, 3],
    hit: [.14, 5], spark: [.18, 3], hull: [.23, 3], step: [.16, 4],
    blast: [.97, 3], destroy: [.47, 3], grenade: [.44, 3], rocket: [.71, 3],
  };
  function sampleName(e) {
    switch (e.type) {
      case "shot": return shotKind(e);
      case "mortar": return e.kind === "artillery" ? "cannon" : "mortar";
      case "hit": return e.team === 0 ? "hull" : "hit";
      case "blast": return e.kind === "grenade" ? "grenade" : "blast";
      case "destroy": return major.has(e.kind) ? "blast" : "destroy";
      case "step": case "spark": case "rocket": return e.type;
    }
  }

  function effect(name, index, tone, noise) {
    const p = pitch(index);
    switch (name) {
      // A sharp coil transient and a small returning bolt for the scout.
      case "hero":
        noise(5100 * p, 900, .057, .195);
        tone(217 * p, 71, .143, .124, 0, "triangle");
        tone(1210 * p, 578, .069, .034, .003, "triangle");
        noise(1510, 430, .201, .126, .012, "bandpass", .009);
        noise(3590 * p, 1600, .04, .058, .097, "bandpass");
        break;
      case "rifle":
        noise(4130 * p, 640, .068, .135);
        tone(246 * p, 92, .103, .077, 0, "triangle");
        noise(1200, 480, .14, .072, .023, "bandpass");
        noise(2900, 1200, .033, .04, .063, "highpass");
        break;
      case "sidearm":
        noise(3250 * p, 900, .044, .122);
        tone(475 * p, 171, .095, .052, 0, "triangle");
        noise(1400, 610, .108, .045, .023);
        break;
      case "armored":
        noise(2850 * p, 380, .12, .23);
        tone(146 * p, 45, .21, .133);
        noise(840, 395, .14, .107, .021, "bandpass");
        noise(2600, 920, .058, .105, .083, "bandpass");
        tone(320 * p, 130, .14, .032, .086, "triangle");
        break;
      // Hostile burst weapons have a downward rasp rather than a bolt.
      case "sentinel":
        tone(470 * p, 132, .14, .066, 0, "triangle");
        noise(2080 * p, 490, .108, .157, 0, "bandpass");
        noise(1070, 180, .124, .091, .019);
        break;
      case "warden":
        noise(2390 * p, 640, .084, .132, 0, "bandpass");
        tone(245 * p, 74, .212, .097, 0, "triangle");
        tone(810 * p, 246, .108, .034, .013, "triangle");
        noise(760, 307, .183, .11, .047);
        break;
      case "runner":
        noise(550, 2270, .105, .11, 0, "bandpass", .046);
        noise(1800 * p, 150, .09, .178, .052);
        tone(162 * p, 55, .094, .066, .053);
        break;
      case "turret":
        noise(3600, 410, .11, .18);
        tone(186 * p, 79, .19, .098, 0, "triangle");
        tone(1220 * p, 880, .125, .027, .005);
        noise(1600, 500, .157, .085, .087, "bandpass");
        break;
      case "tank":
        noise(3400, 310, .125, .233);
        tone(139 * p, 38, .32, .168);
        tone(280 * p, 99, .183, .058, .014, "triangle");
        noise(870, 180, .305, .17, .033, "bandpass", .02);
        noise(2650, 560, .11, .083, .187, "bandpass");
        break;
      case "cannon":
        noise(4600, 870, .092, .208);
        tone(170 * p, 49, .297, .167);
        noise(1620, 170, .425, .191, .034, "bandpass", .022);
        tone(750 * p, 265, .29, .039, .035, "triangle");
        noise(1740, 930, .104, .095, .252);
        break;
      case "mortar":
        tone(115 * p, 43, .452, .18);
        noise(1700, 144, .338, .24);
        noise(820, 1510, .42, .097, .082, "bandpass", .064);
        tone(326 * p, 612, .36, .029, .056, "sine", .073);
        break;
      case "rocket":
        noise(2700, 820, .132, .18);
        tone(172 * p, 51, .243, .116);
        noise(670, 2400, .435, .142, .023, "bandpass", .087);
        noise(2230, 420, .512, .083, .15, "bandpass", .09);
        break;
      case "step":
        noise(1080 * p, 305, .079, .047, 0, "bandpass");
        tone((index % 2 ? 99 : 119) * p, 60, .112, .027);
        noise(2200, 540, .091, .025, .038, "bandpass");
        break;
      case "hit":
        noise(4240 * p, 810, .052, .081);
        tone(927 * p, 433, .106, .024, .003, "triangle");
        break;
      case "hull":
        noise(1740, 410, .091, .097, 0, "bandpass");
        tone(332 * p, 113, .159, .046, .003, "triangle");
        noise(940, 330, .16, .055, .029);
        break;
      case "spark":
        noise(4950, 1130, .043, .065, 0, "highpass");
        tone(2100 * p, 619, .144, .023, .004);
        noise(2300, 990, .077, .042, .08, "bandpass");
        break;
      case "blast":
        noise(3200, 350, .206, .274);
        tone(107 * p, 33, .661, .206);
        noise(730, 124, .897, .261, .024, "bandpass", .028);
        tone(193 * p, 64, .298, .06, .038, "triangle");
        noise(2800, 520, .195, .1, .155, "bandpass");
        noise(1770, 340, .23, .066, .337, "bandpass");
        noise(910, 260, .32, .044, .511);
        break;
      case "destroy":
        noise(2830 * p, 220, .222, .19);
        tone(156 * p, 43, .304, .101);
        noise(1440, 430, .227, .101, .088, "bandpass");
        noise(3180, 1220, .1, .045, .236, "bandpass");
        break;
      case "grenade":
        noise(3750, 270, .19, .194);
        tone(169 * p, 53, .24, .132);
        noise(1370, 310, .32, .144, .068, "bandpass");
        break;
    }
  }

  // Leave the final part of a wind-up clear for the projectile itself.
  // A late sighting shortens the warning, it never postpones the shot.
  function windUp(e, tone, noise) {
    const time = Math.min(e.left || Infinity,
      artillery.has(e.kind) ? 1.4 : e.kind === "flamer" ? .6 : .8);
    if (e.kind === "bomber") {
      for (const [i, fraction] of [0, .35, .59, .76].entries()) {
        const f = 810 + i * 120;
        tone(f, f * .88, time * .109, .069, time * fraction, "triangle");
        noise(2640, 495, time * .107, .052, time * fraction, "bandpass");
      }
    } else if (artillery.has(e.kind)) {
      noise(490, 2010, time * .87, .072, 0, "bandpass", time * .36);
      tone(314, 750, time * .56, .046, 0, "triangle", time * .23);
      tone(732, 460, time * .38, .051, time * .45, "sine", time * .055);
    } else if (e.kind === "rocket") {
      tone(600, 1280, time * .26, .045, 0, "triangle");
      tone(780, 1350, time * .28, .045, time * .23, "triangle");
      noise(1300, 2320, time * .68, .06, 0, "bandpass", time * .28);
    } else if (e.kind === "flamer") {
      noise(2500, 820, time * .84, .107, 0, "bandpass", time * .31);
      noise(3960, 1770, time * .12, .068, time * .68, "highpass");
    } else if (e.kind === "tank") {
      noise(720, 1480, time * .55, .108, 0, "bandpass", time * .19);
      tone(120, 272, time * .77, .063, 0, "triangle", time * .29);
      noise(2210, 860, time * .17, .124, time * .55);
    } else {
      noise(1320, 2190, .14, .041, 0, "bandpass", .043);
      tone(285, 460, .16, .014, .02, "triangle", .024);
    }
  }

  function cue(e, won, tone, noise) {
    const type = e.type;
    if (type === "charge") {
      windUp(e, tone, noise);
    } else if (type === "flame") {
      noise(3250, 730, .091, .166);
      noise(310, 1160, .85, .172, .016, "bandpass", .16);
      noise(1230, 350, .97, .15, .235, "bandpass", .23);
      noise(990, 1640, .69, .07, .483, "bandpass", .29);
    } else if (type === "hurt") {
      noise(1200, 167, .198, .18);
      tone(137, 54, .225, .117);
      tone(304, 177, .129, .038, .074, "triangle");
    } else if (type === "grenade-launch") {
      noise(1240, 280, .126, .136, 0, "bandpass");
      tone(173, 64, .157, .092);
      noise(2750, 931, .058, .061, .07, "bandpass");
    } else if (type === "shield-block" || type === "shield") {
      const field = type === "shield";
      noise(3880, 1340, .07, .104, 0, "bandpass");
      tone(field ? 740 : 474, 201, field ? .265 : .146, .047, .004, "triangle");
      tone(field ? 1260 : 935, 562, .202, .023, .009);
    } else if (type === "dash") {
      noise(520, 2650, .167, .152, 0, "bandpass", .074);
      noise(2620, 340, .25, .143, .079, "bandpass", .018);
      tone(191, 55, .263, .075, .031);
    } else if (type === "reload") {
      // Unlatch, slide in the cell, lock. The action lasts 1.1 seconds.
      noise(3160, 825, .072, .114);
      tone(491, 216, .09, .046, .016, "triangle");
      noise(1820, 495, .153, .093, .119, "bandpass");
      noise(580, 2520, .247, .08, .597, "bandpass", .135);
      noise(2270, 460, .076, .128, .82);
      tone(301, 157, .104, .06, .82, "triangle");
      noise(4070, 1320, .067, .097, 1.01, "bandpass");
      tone(1080, 822, .085, .027, 1.015);
    } else if (type === "field-heal") {
      noise(1000, 2460, .135, .035, 0, "bandpass", .035);
      tone(514, 643, .181, .016, .023, "sine", .049);
    } else if (type === "order") {
      noise(2420, 1280, .034, .043, 0, "bandpass");
      tone(760, 584, .076, .035);
      tone(1160, 979, .077, .019, .032);
    } else if (type === "front-contested") {
      // The carrier drops out while an occupied circle is contested.
      tone(742, 321, .154, .065, 0, "triangle");
      noise(2680, 670, .167, .089, .071, "bandpass");
      tone(315, 189, .208, .068, .152, "triangle");
    } else if (warning.has(type)) {
      // Radio squelch, two descending calls. Keep the centre clear of
      // weapon tails even when the scout is on the other side of the map.
      noise(1640, 2620, .125, .096, 0, "bandpass", .014);
      for (const at of [.046, .285]) {
        tone(914, 554, .183, .092, at, "triangle", .012);
        tone(452, 270, .211, .046, at);
      }
      noise(2240, 640, .146, .072, .497, "bandpass");
    } else if (link.has(type) || type === "objective" || type === "field-task") {
      const done = link.has(type) || e.stage === "done";
      noise(970, 2680, .185, .052, 0, "bandpass", .05);
      tone(462, 569, .177, .042, .016);
      tone(721, done ? 1082 : 822, .267, .043, .137, "sine", .035);
      if (done) {
        tone(1082, 1076, .39, .027, .328, "sine", .039);
        noise(2460, 980, .306, .046, .281, "bandpass");
      }
    } else if (type === "collect" || type === "salvage") {
      noise(2530, 710, .078, .066, 0, "bandpass");
      tone(670, 603, .137, .031);
      tone(991, 966, .177, .027, .073);
    } else if (type === "build" || type === "care-door") {
      noise(1030, 220, .2, .108);
      noise(720, 1840, .212, .087, .035, "bandpass", .044);
      tone(184, 67, .259, .069, .124, "triangle");
    } else if (type === "post-ready" || type === "upgrade" || type === "reinforce") {
      noise(1640, 249, .149, .076);
      tone(284, 440, .164, .038, .033, "triangle");
      if (e.team !== 1) {
        tone(667, 675, .182, .032, .149);
        if (type === "upgrade") tone(1001, 983, .259, .031, .266);
      }
    } else if (type === "breach") {
      noise(2280, 162, .61, .127, 0, "bandpass");
      tone(598, 121, .566, .079, 0, "triangle");
      tone(255, 680, .304, .046, .384);
    } else if (type === "end") {
      noise(won ? 316 : 1980, won ? 2410 : 265, .89, .095, 0, "bandpass", .109);
      tone(193, won ? 384 : 79, .89, .071, .05, "sine", .088);
      tone(won ? 573 : 236, won ? 584 : 122, .88, .04, .299, "sine", .052);
    }
  }

  // A pair of damped early reflections adds depth without a tail from a
  // hidden enemy. They are part of the mono sample, before pan and fog.
  const tail = .096;
  function reflections(c, output, nodes) {
    const input = c.createGain(), color = c.createBiquadFilter();
    input.connect(output);
    color.type = "lowpass";
    color.frequency.value = 2410;
    color.Q.value = .45;
    input.connect(color);
    nodes?.push(input, color);
    for (const [time, amount] of [[.039, .23], [.083, .115]]) {
      const delay = c.createDelay(.1), level = c.createGain();
      delay.delayTime.value = time;
      level.gain.value = amount;
      color.connect(delay);
      delay.connect(level);
      level.connect(output);
      nodes?.push(delay, level);
    }
    return input;
  }
  // An offline graph mixes even future nodes. Render small groups so a
  // late clip doesn't run hundreds of silent filters. Expose completed
  // groups as they arrive, always with the same live spatial gain and pan.
  async function renderShots(Offline, rate, buffer, bank) {
    const names = Object.keys(samples);
    while (names.length) {
      const clips = {};
      let frames = 0, count = 0;
      while (names.length && count < 10) {
        const name = names.shift(), [length, variants] = samples[name];
        const duration = length + tail;
        const stride = 128 * Math.ceil((duration + .015) * rate / 128);
        clips[name] = { offset: frames / rate, duration, count: variants, stride: stride / rate };
        frames += stride * variants;
        count += variants;
      }
      const c = new Offline(1, frames, rate), output = reflections(c, c.destination);
      for (const [name, clip] of Object.entries(clips)) {
        for (let i = 0; i < clip.count; i++) {
          const time = clip.offset + i * clip.stride;
          const { tone, noise } = layers(c, buffer, output, time, i);
          effect(name, i, tone, noise);
        }
      }
      const pcm = await c.startRendering();
      for (const [name, clip] of Object.entries(clips)) bank[name] = { ...clip, buffer: pcm };
    }
  }

  function spacing(type, name, busy) {
    switch (type) {
      case "front-contested": return 5;
      case "field-heal": return busy ? 1.4 : .82;
      case "grenade-launch": return .09;
      case "shot": return busy && name === "rifle" ? .089 : .045;
      case "hurt": return .16;
      case "hit": case "spark": return busy ? .13 : .07;
      case "shield": case "shield-block": return .07;
      default: return .035;
    }
  }

  function priority(e, name) {
    const type = e.type;
    if (warning.has(type) || link.has(type) || type === "end") return 6;
    if (type === "front-contested" || type === "hurt" ||
        (type === "charge" && (e.kind === "bomber" || e.urgent))) return 5;
    if (name === "hero" || type === "order" || type === "reload" ||
        (type === "charge" && (e.kind === "rocket" || artillery.has(e.kind)))) return 4;
    if (radio.has(type) || type === "charge" || type === "dash" || type === "rocket") return 3;
    if (type === "step" || type === "spark" || type === "hit") return 0;
    if (type === "shot" && name !== "tank") return 1;
    return 2;
  }
  class SignalAudio {
    constructor(options = {}) {
      this.ctx = options.context || null;
      this.getVolume = options.volume || (() => 40);
      this.listener = { x: 0, y: 0 };
      this.last = {};
      this.voices = new Set();
      this.shots = {};
      this.ready = false;
      this.serial = 0;
      this.ambientLevel = 0;
      this.mode = "menu";
      this.won = false;
      this.charges = new Map();
      this.contested = false;
      this.walk = { x: null, y: null, distance: 0 };
    }
    setup() {
      if (this.ready || !this.ctx) return;
      const c = this.ctx;
      this.master = c.createGain();
      this.volumeValue = clamp(this.getVolume(), 0, 100) / 100;
      this.master.gain.value = this.volumeValue;
      this.limiter = c.createDynamicsCompressor();
      this.limiter.threshold.value = -12;
      this.limiter.knee.value = 12;
      this.limiter.ratio.value = 5;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.18;
      this.limiter.connect(this.master);
      this.master.connect(c.destination);
      this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const samples = this.noise.getChannelData(0);
      let seed = 5831;
      for (let i = 0; i < samples.length; i++) {
        seed = (1664525 * seed + 1013904223) >>> 0;
        samples[i] = (seed / 4294967296) * 2 - 1;
      }
      this.field = c.createGain();
      this.field.connect(this.limiter);
      this.ambience = c.createGain();
      this.ambience.gain.value = 0;
      this.ambience.connect(this.field);
      // A slow pressure change in the wind and the converter's vibration.
      // All of this runs on the audio thread, with no simulation timer.
      const wind = c.createBufferSource(), low = c.createBiquadFilter();
      const sweep = c.createOscillator(), depth = c.createGain();
      wind.buffer = this.noise;
      wind.loop = true;
      low.type = "lowpass";
      low.frequency.value = 405;
      low.Q.value = .52;
      sweep.frequency.value = .071;
      depth.gain.value = 152;
      sweep.connect(depth);
      depth.connect(low.frequency);
      wind.connect(low);
      low.connect(this.ambience);
      wind.start();
      sweep.start();
      this.bedNodes = [wind, low, sweep, depth];
      for (const [frequency, level] of [[81.6, .091], [164, .034]]) {
        const osc = c.createOscillator(), gain = c.createGain();
        osc.frequency.value = frequency;
        gain.gain.value = level;
        osc.connect(gain);
        gain.connect(this.ambience);
        osc.start();
        this.bedNodes.push(osc, gain);
      }
      this.ready = true;
      if (!c.startRendering && this.volumeValue) {
        const warm = () => this.prepareShots();
        if (root.requestIdleCallback) root.requestIdleCallback(warm, { timeout: 1500 });
        else setTimeout(warm, 100);
      }
    }
    prepareShots() {
      const Offline = root.OfflineAudioContext;
      if (!this.ready || !Offline || !this.volumeValue) return;
      // Keep the procedural path available during setup and on WebViews
      // that cannot create an offline context at the output sample rate.
      return this.preparing ??= renderShots(Offline, this.ctx.sampleRate, this.noise, this.shots)
        .catch(() => {});
    }
    start() {
      try {
        if (!this.ctx)
          this.ctx = new (root.AudioContext || root.webkitAudioContext)();
        this.setup();
        if (this.ctx.state !== "running" && this.ctx.state !== "closed" && this.ctx.resume)
          return this.ctx.resume().catch(() => {});
      } catch (_) {}
      return Promise.resolve();
    }
    stop() {
      this.ambientLevel = 0;
      this.charges.clear();
      this.contested = false;
      this.walk.x = this.walk.y = null;
      this.walk.distance = 0;
      if (!this.ready) return;
      const now = this.ctx.currentTime;
      this.ambience.gain.cancelScheduledValues(now);
      this.ambience.gain.setValueAtTime(0, now);
      this.field.gain.cancelScheduledValues(now);
      this.field.gain.setValueAtTime(1, now);
      this.duckUntil = 0;
      for (const voice of this.voices) voice.close();
      this.last = {};
      if (this.ctx.state !== "closed" && this.ctx.suspend)
        this.ctx.suspend().catch(() => {});
    }
    update(s, mode, volume = this.getVolume()) {
      this.listener = s.units.find(u => u.id === s.heroId) || this.listener;
      const paused = mode === "tactical" && this.mode === "playing";
      this.mode = mode;
      this.won = s.status === "won";
      if (!this.ready) return;
      const now = this.ctx.currentTime;
      const level = clamp(volume, 0, 100) / 100;
      if (level !== this.volumeValue) {
        this.master.gain.cancelScheduledValues(now);
        if (!level) {
          this.master.gain.setValueAtTime(0, now);
          for (const voice of this.voices) voice.close();
        } else this.master.gain.setTargetAtTime(level, now, .025);
        this.volumeValue = level;
        if (level && !this.preparing && !this.ctx.startRendering) this.prepareShots();
      }
      const active = mode === "playing" && s.status === "playing";
      if (paused) {
        for (const voice of this.voices)
          if (voice.spatial || voice.type === "reload") voice.close();
      }
      if (s.fog) {
        for (const voice of this.voices)
          if (voice.spatial && !root.SignalEngine.visible(s, s.fog.team, voice.point))
            voice.close();
      }
      const contested = !!s.observationTask?.contested && s.observationTask.progress > 0;
      if (active && contested && !this.contested) this.play({ type: "front-contested" });
      this.contested = contested;
      // Only live, visible wind-ups belong here. No per-enemy cooldown
      // history is retained when a unit dies or drops out of sight.
      for (const entry of this.charges.values()) entry.present = false;
      for (const u of s.units) {
        if (!active || !u.team || !u.hp || !u.wind || u.kind === "runner") continue;
        let entry = this.charges.get(u.id);
        if (!entry) {
          this.charges.set(u.id, entry = { present: true });
          if (u.wind > .055) {
            const mark = u.kind === "bomber" ? u : u.target;
            const urgent = dangerous.has(u.kind) && mark &&
              (mark.id === s.heroId || Math.hypot(mark.x - this.listener.x, mark.y - this.listener.y) < 120);
            this.play({ type: "charge", id: u.id, kind: u.kind, x: u.x, y: u.y, left: u.wind, urgent });
          }
        }
        entry.present = true;
      }
      for (const [id, entry] of this.charges) {
        if (entry.present) continue;
        entry.voice?.close();
        this.charges.delete(id);
      }
      const distance = this.walk.x === null ? 0 :
        Math.hypot(this.listener.x - this.walk.x, this.listener.y - this.walk.y);
      if (active && distance < 50 && s.dashT === 0) {
        this.walk.distance += distance;
        if (this.walk.distance >= 40) {
          this.play({ type: "step", x: this.listener.x, y: this.listener.y });
          this.walk.distance %= 40;
        }
      } else this.walk.distance = 0;
      this.walk.x = this.listener.x;
      this.walk.y = this.listener.y;
      const target = active ? s.terminal.window > 0 ? .025 : s.relay.online ? .035 : .045 : 0;
      if (target !== this.ambientLevel) {
        this.ambientLevel = target;
        this.ambience.gain.setTargetAtTime(target, now, target === 0 ? .05 : .6);
      }
    }
    play(e) {
      const c = this.ctx;
      if (!this.ready || !this.volumeValue || !this.getVolume() ||
          (c.state !== "running" && typeof c.startRendering !== "function")) return false;
      const type = e.type, name = sampleName(e), now = c.currentTime;
      const key = type === "charge" ? null : name || type;
      const density = clamp((this.voices.size - 5) / 10, 0, 1);
      const interval = spacing(type, name, density >= .4);
      if (key && now - (this.last[key] ?? -100) < interval) return false;

      const spatial = !e.radio && !(radio.has(type) && e.team !== 1) &&
        !(type === "reinforce" && e.action);
      const dx = (e.x || 0) - this.listener.x, dy = (e.y || 0) - this.listener.y;
      const distance2 = spatial ? dx * dx + dy * dy : 0;
      if (distance2 > 1400 ** 2) return false;
      const rank = priority(e, name);
      const distanceGain = 1 / (1 + distance2 / (460 ** 2));
      // Leave space for instructions and the scout's own weapon. In a
      // crowd, thin incidental transients and lift only a visible lock
      // on the scout. Aiming elsewhere still sounds positional.
      const scale = e.urgent ? Math.max(.82, distanceGain) :
        rank <= 1 ? distanceGain * (1 - .52 * density) : distanceGain;
      // A volley may fill every voice. Interrupt incidental tails before
      // dropping an alert. Equal priorities keep their existing slots.
      let victim;
      if (this.voices.size >= voiceLimit) {
        for (const v of this.voices)
          if (v.rank < rank && (!victim || v.rank < victim.rank ||
              (v.rank === victim.rank && v.scale < victim.scale))) victim = v;
        if (!victim) return false;
      }
      const gain = c.createGain(), output = rank >= 4 ? this.limiter : this.field;
      gain.gain.value = scale;
      const pan = spatial && c.createStereoPanner ? c.createStereoPanner() : null;
      if (pan) {
        pan.pan.value = clamp(dx / 650, -.8, .8);
        gain.connect(pan);
        pan.connect(output);
      } else gain.connect(output);
      const nodes = pan ? [gain, pan] : [gain], sources = [];
      let pending = 0, closed = false;
      const voice = {
        type, rank, scale, spatial,
        point: { x: e.x || 0, y: e.y || 0 },
        close: () => {
          if (closed) return;
          closed = true;
          for (const source of sources) {
            source.onended = null;
            if (pending) {
              try { source.stop(); } catch (_) {}
            }
          }
          for (const node of nodes) node.disconnect();
          this.voices.delete(voice);
        },
      };
      const attach = source => {
        sources.push(source);
        nodes.push(source);
        pending++;
        source.onended = () => {
          if (--pending === 0) voice.close();
        };
      };
      const variant = this.serial++ % (name ? samples[name][1] : 7);
      const clip = name && this.shots?.[name];
      if (clip) {
        const source = c.createBufferSource();
        source.buffer = clip.buffer;
        source.connect(gain);
        attach(source);
        source.start(now, clip.offset + variant * clip.stride, clip.duration);
      } else {
        const dry = name ? reflections(c, gain, nodes) : gain;
        const { tone, noise } = layers(c, this.noise, dry, now, variant, nodes, attach, name ? tail : .005);
        if (name) effect(name, variant, tone, noise);
        else cue(e, this.won, tone, noise);
      }
      if (!pending) {
        voice.close();
        return false;
      }
      victim?.close();
      if (rank === 6 || ((e.urgent || type === "front-contested") && !(this.duckUntil > now))) {
        const bed = this.field.gain;
        this.duckUntil = now + (rank === 6 ? .49 : .32);
        bed.cancelScheduledValues(now);
        bed.setTargetAtTime(rank === 6 ? .42 : .61, now, .016);
        bed.setTargetAtTime(1, this.duckUntil, .113);
      }
      this.voices.add(voice);
      if (key) this.last[key] = now;
      else {
        const entry = this.charges.get(e.id);
        if (entry) entry.voice = voice;
      }
      return true;
    }
    diagnostics() {
      return {
        state: this.ctx?.state || "uninitialized",
        voices: this.voices.size,
        ambience: this.ambientLevel,
        volume: this.ready ? this.master.gain.value : this.getVolume() / 100,
      };
    }
  }
  root.SignalAudio = SignalAudio;
})(typeof window === "undefined" ? globalThis : window);
