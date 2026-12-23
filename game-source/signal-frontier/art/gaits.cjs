"use strict";
// Distance between two strikes of the same foot, time spent planted,
// and clearance in drawing units. Distances are measured on the map.
// The short double-support of heavy infantry is replaced by a flight
// phase at the scout's run. Walkers use diagonal pairs with a short lag.
const gaits = {
  hero:      [70, .36, 16],
  rifle:     [55, .43, 13],
  medic:     [56, .41, 14],
  shield:    [46, .52,  9],
  grenadier: [50, .47, 11],
  sentinel:  [43, .52, 10],
  warden:    [46, .51, 10],
  rocket:    [42, .55,  8],
  drone:     [32, .59,  8],
  scout:     [52, .43, 12],
  runner:    [54, .40, 16],
  bomber:    [43, .45, 12],
  flamer:    [39, .59,  8],
};

function foot(kind, phase) {
  const [length, duty, clearance] = gaits[kind];
  phase -= Math.floor(phase);
  if (phase < duty) {
    return { position: length * (duty / 2 - phase), lift: 0, swing: 0, grounded: true };
  }
  // Release the heel, fold the knee, pass the supporting leg, then reach.
  // Horizontal velocity at both ends is -length per cycle, just like the
  // planted portion. The shoe is already moving back at touchdown.
  const swing = (phase - duty) / (1 - duty);
  const position = length * (duty / 2 - phase + swing * swing * (3 - 2 * swing));
  const lift = clearance * Math.sin(swing * Math.PI) ** 2 * (1.22 - .52 * swing);
  return { position, lift, swing, grounded: false };
}

module.exports = { foot, gaits };
