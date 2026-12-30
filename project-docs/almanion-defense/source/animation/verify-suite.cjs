/* From the defense directory run: node source/animation/verify-suite.cjs
   One browser at a time. The route utility is imported by two tests. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const exec=require('node:child_process').execFileSync;
const root=path.resolve(__dirname,'../../../..'),out=path.resolve(__dirname,'../..');
const run=(file,...args)=>{
 console.log('▶ '+file+' '+args.join(' '));
 exec(process.execPath,[path.join(__dirname,file+'.cjs'),...args],{cwd:fs.existsSync(path.join(root,'package.json'))?root:out,stdio:'inherit'});
};
const checks=['verify','verify-intro','verify-first-five','verify-search-theme','verify-reading','verify-account',
 'verify-quick-access','verify-card-hint','verify-fsrs-navigation','verify-opening','verify-flight','verify-cursor',
 'verify-star-volume','verify-cosmos','verify-pulsar','verify-nebula','verify-explanations','verify-extras','verify-lab',
 'verify-ink','verify-frames','verify-defense','verify-browsers'];
fs.mkdirSync(path.join(out,'evidence-v2'),{recursive:true});
run('build');run('example','--check');run('sources','--check');run('presenter');
for(const check of checks)run(check);
run('reports','--collect');run('verify-presenter');
console.log(`PASS ${checks.length} audience checks, two-window presenter, offline build and numerical example.`);
