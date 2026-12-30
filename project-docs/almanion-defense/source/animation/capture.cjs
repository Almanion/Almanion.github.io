/* Author task. See README for the full-site checkout and browser requirements.
   "capture.cjs --check" only reads files. The portable build does not use this script. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const exec=require('node:child_process').execFileSync;
const {site,root,revision,refresh,sources,read,sha}=require('./release.cjs');
const meta=path.join(site,'_build.json');
if(!fs.existsSync(meta))throw Error('Run npm run site:build in the Almanion repository first');
if(!fs.existsSync(path.join(root,'knowledge-check.js')))throw Error('Recording needs the full website repository at '+revision);

// Verify inputs, not the name of the branch. A change to this deck, a test or
// a size budget does not change the pages used for the recording.
const release=require('./release.json');
// SHA-256 from the actual deployment at e313dd6, normalized to LF.
const pages={
 "index.html": "d4d773f38d6a9e8ad5e44e66573b10a3723bc50078a4454398b31907dabf0c56",
 "physics-10.html": "0eb1c7df73f71da2522d0974362e7e28190afb83ee61430d8f0150871102594c",
 "chemistry-10.html": "234588b80161fc614d0939a456a56a53846c107ea3bd3f3fe55214bc7ccdba58",
 "search-index.json": "8c2bc059e0d305957107904201df6487cdac36b74d22d15dbf7a5965d300ccd8",
 "offline-library.json": "a90ce37aa92122049a60fa577ec03d017ec02b3982293068922c1f6fea03378e",
 "knowledge-check.js": "80fc91b197afe1ff9fe574f39d6ace93f4f8302b93ac9aeaf928f536de442f0b",
 "home-dashboard.js": "6351b5df023fdff1e0d4680b6513afd7017dc1d7b5a4b3415bcd2ed6cfc60e21",
 "study-ink.js": "8dd911789563107f411ad305047f1f6968c24a5735116bf733c60308b14ac7a1",
 "personal-notes.js": "02b95a26f2785f8f66e55f104492203fb3852abd6f4acad4b8b4dfa5dbf7ec97"
};
function inspect(name,actual,expected){
 if(actual!==expected)throw Error('Recording input changed: '+name+'. Recheck the page and its example before updating the snapshot.');
}
inspect('release',release.revision,revision);
const build=JSON.parse(read(meta));
for(const [name,value] of Object.entries(sources()))inspect(name,value,release.hashes[name]);
for(const [name,value] of Object.entries(pages))inspect(name,sha(read(path.join(site,name))),value);
const styles=require('./site-resource-manifest.json');
for(const {resource,sha256} of styles){
 const file=resource.startsWith('https:')?path.join(__dirname,'../reference',path.basename(resource)):path.join(site,resource);
 inspect(resource,sha(resource.endsWith('.css')?read(file):fs.readFileSync(file)),sha256);
}
const packs=JSON.parse(read(path.join(site,'offline-library.json'))).subjects;
let verified=0;
for(const subject of ['physics-10','chemistry-10']){
 const pack=packs.find(item=>item.id===subject);
 for(const {source,sha256} of pack.files){
  const filename=path.join(site,source);
  if(!filename.startsWith(site+path.sep))throw Error('Outside the site directory');
  inspect(source,sha(fs.readFileSync(filename)),sha256);verified++;
 }
}
inspect('search index',build.generator.search.version,release.generator.search.version);
console.log('Verified '+Object.keys(release.hashes).length+' sources, '+Object.keys(pages).length+' published files, '+styles.length+' assets and '+verified+' package entries.');
if(!process.argv.includes('--check')){
 refresh();
 for(const command of ['record-site','capture-extras','bundle-site','build','example','sources','notes','presenter']){
  console.log('Recording',command);
  exec(process.execPath,[path.join(__dirname,command+'.cjs')],{cwd:root,stdio:'inherit'});
 }
 console.log('Recorded home, physics, registration, recent pages, assignments, extra examples, code and notes.');
}
