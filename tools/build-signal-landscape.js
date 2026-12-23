"use strict";
const path = require("node:path");
const fs = require("node:fs");
const build = require("../game-source/signal-frontier/art/landscape.cjs");
const directory = path.resolve(__dirname,"../game-source/signal-frontier/src/assets/landscape");
const verify = process.argv.includes("--check");
if (!verify) fs.mkdirSync(directory,{recursive:true});
for (const [name,bytes] of Object.entries(build())) {
  const file=path.join(directory,name);
  if (!fs.existsSync(file) || !bytes.equals(fs.readFileSync(file))) {
    if (verify) throw new Error("Stale landscape: "+name);
    fs.writeFileSync(file,bytes);
  }
  console.log(name+" · "+bytes.length+" bytes");
}
