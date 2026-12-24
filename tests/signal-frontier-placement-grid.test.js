"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const E = require("../game-source/signal-frontier/src/engine.js");
const original = require("../game-source/signal-frontier/src/construction.js");
const { placementGrid } = require(path.resolve(process.env.ALMANION_TEST_SITE || ".",
  "games/signal-frontier/construction.js"));

const east = E.make("frontier-10", { resources:2 });
const west = E.make("frontier-9", { resources:2, arc:true });
const layouts = [E.map("highlands"), E.map("districts"), E.map(west), E.map(east), E.map(E.front.id)];
west.arc.open = true;
layouts.push(E.map(west));
east.east.entrance = east.east.service = true;
east.east.revision++;
layouts.push(E.map(east), E.map("districts-east"));

// The shipped lookup must answer without touching the old per-cell rays.
const noSampling = {
  free() { assert.fail("unexpected terrain rebuild"); },
  travelClear() { assert.fail("unexpected edge rebuild"); },
};
let nodes=0, edges=0;
for (const map of layouts) for (const radius of [8, 24]) {
  const oracle = original.placementGrid(E,map,radius);
  const loaded = placementGrid(noSampling,map,radius);
  assert.deepEqual(loaded,oracle,map.id+" "+map.revision+" radius "+radius);
  nodes+=loaded.points.length;
  for(const adjacent of loaded.edges) edges+=adjacent?.length || 0;
}

// A future narrow obstacle might fit between two clear centres.
const map=E.map("districts-arc");
const narrow={...map,walls:[...map.walls,{x:399,y:2300,w:2,h:200}]};
assert.deepEqual(placementGrid(E,narrow,8),original.placementGrid(E,narrow,8));
console.log("PASS placement · "+nodes+" cells and "+edges+" directed links, 8 terrain layouts and a thin barrier");
