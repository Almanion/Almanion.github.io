"use strict";
const { E, foundryField } = require("./signal-frontier-armored.cjs"),
  { build } = require("./signal-frontier-construction.cjs");
let save;
function industry() {
  if (!save) {
    const s = foundryField();
    build(s, "barracks", E.hero(s));
    E.refreshRecon(s);
    save = E.snapshot(s);
  }
  const s = E.restore(save);
  if (!s) throw Error("Illegal industrial field");
  const sites = s.units.filter(u => u.hp > 0 && !u.team && ["barracks", "foundry"].includes(u.kind)),
    barracks = sites.filter(u => u.kind === "barracks"), factory = sites.find(u => u.kind === "foundry");
  return { s, sites, barracks, factory };
}
module.exports = { E, industry };
