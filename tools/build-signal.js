"use strict";
const fs = require("node:fs"),
  path = require("node:path"),
  { minify_sync } = require("terser"),
  CleanCSS = require("clean-css");
const esbuild = require("esbuild");
const files = [
  "index.html",
  "style.css",
  "console.css",
  "terrain.js",
  "districts.js",
  "east.js",
  "arc.js",
  "front-map.js",
  "front-bases.js",
  "front.js",
  "matter.js",
  "tactics.js",
  "campaign.js",
  "recon.js",
  "engine.js",
  "construction.js",
  "support.js",
  "orders.js",
  "maneuvers.js",
  "unit-models.js",
  "minimap.js",
  "terrain-art.js",
  "view.js",
  "audio.js",
  "development-ui.js",
  "cloud-core.js",
  "persistence.js",
  "account-ui.js",
  "selection-ui.js",
  "orders-ui.js",
  "field-tasks.js",
  "touch-controls.js",
  "app.js",
  "renderer-loader.js",
  "babylon-view.js",
  "babylon-LICENSE.txt",
];
const embedded = ["cloud-core.js", "persistence.js", "account-ui.js", "renderer-loader.js", "field-tasks.js", "touch-controls.js"];
// Cache terrain-only construction links. Runtime walls and buildings stay dynamic.
// Use the canonical sample tests on every build, including asymmetric ramp edges.
function constructionSource(source, text) {
  const { placementGrid } = require(path.join(source,"construction.js"));
  const E = require(path.join(source,"engine.js"));
  const links = {};
  for (const id of ["highlands", "districts", "districts-east", "districts-arc", "districts-front"]) {
    const flat = { ...E.map(id), walls: [] };
    links[id] = {};
    for (const radius of [8, 24]) {
      const { points, edges } = placementGrid(E, flat, radius);
      const offsets = [1, -1, flat.W / 40, -flat.W / 40];
      const runs = [];
      let last = "", n = 0;
      for (let i = 0; i < points.length; i++) {
        let flags = 0;
        if (points[i]) {
          flags |= 16;
          for (const next of edges[i]) flags |= 1 << offsets.indexOf(next - i);
        }
        const value = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef"[flags];
        if (value !== last) {
          if (n) runs.push(last + n);
          n = 0;
          last = value;
        }
        n++;
      }
      runs.push(last + n);
      links[id][radius] = runs.join("");
    }
  }
  const token = "const TERRAIN_LINKS = null;";
  if (!text.includes(token)) throw new Error("Missing construction grid placeholder");
  return text.replace(token, "const TERRAIN_LINKS = " + JSON.stringify(links) + ";");
}
function render(root = path.resolve(__dirname, "..")) {
  const source = path.join(root, "game-source/signal-frontier/src"),
    read = (f) =>
      fs.readFileSync(path.join(source, f), "utf8").replace(/\r\n/g, "\n"),
    construction = constructionSource(source, read("construction.js")),
    out = {};
  for (const file of files) {
    if(file === "babylon-LICENSE.txt") {
      out[file]=fs.readFileSync(path.join(source,"../vendor/BABYLON-LICENSE.txt"),"utf8");continue;
    }
    if(file === "babylon-view.js") {
      out[file]="/*! Babylon.js · Apache-2.0 · see babylon-LICENSE.txt */\n"+esbuild.buildSync({entryPoints:[path.join(source,file)],bundle:true,write:false,minify:true,
        format:"esm",platform:"browser",target:["es2020"],legalComments:"eof",logLevel:"silent"}).outputFiles[0].text.replace(/[\t ]+$/gm,"");
      continue;
    }
    let text = file === "construction.js" ? construction : read(file);
    if (file === "campaign.js")
      text =
        ["terrain.js","districts.js","east.js","arc.js","front-map.js","front-bases.js","front.js","matter.js","tactics.js"].map(read).join("\n;\n") + "\n;\n" + text;
    if (file === "engine.js")
      text =
        read("recon.js") + "\n;\n" + construction + "\n;\n" + read("support.js") + "\n;\n" + read("orders.js") + "\n;\n" + read("maneuvers.js") + "\n;\n" + text;
    if (file === "app.js")
      text = embedded.map(read).join("\n;\n") + "\n;\n" + text;
    if (file === "development-ui.js")
      text = read("selection-ui.js") + "\n;\n" + read("orders-ui.js") + "\n;\n" + text;
    if (file === "view.js")
      text =
        read("unit-models.js") + "\n;\n" + read("minimap.js") + "\n;\n" + read("terrain-art.js") + "\n;\n" + text;
    if (file.endsWith(".js"))
      text =
        minify_sync(text, {
          compress: false,
          mangle: false,
          format: { comments: false },
        }).code + "\n";
    else if (file.endsWith(".css")) {
      // Level 1 removes redundant syntax without reordering the cascade.
      const result = new CleanCSS({
        level: { 1: { optimizeBackground: false } },
        rebase: false,
      }).minify(text);
      if (result.errors.length) throw new Error(result.errors.join("; "));
      text = result.styles + "\n";
    } else if (file === "index.html")
      text = text.replace(
        /^\s*<script src="(?:terrain|districts|east|arc|front-map|front-bases|front|matter|tactics|recon|construction|support|orders|maneuvers|orders-ui|unit-models|minimap|terrain-art|cloud-core|persistence|account-ui|selection-ui|field-tasks|touch-controls|renderer-loader)\.js[^\"]*" defer><\/script>\n/gm,
        "",
      );
    out[file] = text;
  }
  return out;
}
function build(root = path.resolve(__dirname, "..")) {
  const destination = path.join(root, "games/signal-frontier"),
    out = render(root);
  fs.mkdirSync(destination, { recursive: true });
  for (const [file, text] of Object.entries(out)) {
    const target=path.join(destination,file);
    // Leave unchanged files alone, including a page currently being served.
    if(fs.existsSync(target)&&fs.readFileSync(target,"utf8")===text)continue;
    fs.writeFileSync(target, text);
  }
  fs.cpSync(path.join(root,"game-source/signal-frontier/src/assets"),
    path.join(destination,"assets"),{recursive:true});
  return out;
}
if (require.main === module) {
  build();
  console.log("Signal Frontier: " + files.length + " production files built.");
}
module.exports = { render, build, files };
