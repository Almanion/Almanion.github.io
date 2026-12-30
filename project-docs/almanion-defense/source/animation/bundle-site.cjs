/* Inline every request from the generated stylesheets, including fragment
   targets inside winter-skyline.svg. All input paths are local. */
const path=require('node:path'),fs=require('node:fs');
const {site,sha,read,write,host,revision}=require('./release.cjs');
const used=new Map(),assets=new Map();
const types={svg:'image/svg+xml',woff2:'font/woff2',woff:'font/woff',ttf:'font/ttf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif'};
function relative(src,owner){
 const url=new URL(src,new URL(owner,host));
 if(url.origin+'/'===host)return decodeURIComponent(url.pathname.slice(1));
 if(url.hostname==='fonts.gstatic.com'&&/\/onest\/v11\//.test(url.pathname))return url.href;
 throw Error('Unsupported asset '+url.href);
}
function data(src,owner){
 if(/^(?:data:|#)/.test(src))return src;
 const [name,fragment]=src.split('#'),file=relative(name,owner);
 if(!assets.has(file)){
  const font=file.startsWith('https:'),target=font?path.join(__dirname,'../reference',path.basename(file)):path.join(site,file);
  const bytes=fs.readFileSync(target),mime=types[path.extname(target).slice(1)];
  if(!mime)throw Error('Unknown MIME '+target);
  used.set(file,sha(bytes));
  assets.set(file,'data:'+mime+';base64,'+bytes.toString('base64'));
 }
 return assets.get(file)+(fragment?'#'+fragment:'');
}
function css(file,seen){
 if(seen.has(file))return '';
 seen.add(file);
 const source=read(path.join(site,file));used.set(file,sha(source));
 // All supported browsers have WOFF2. Do not ship duplicate KaTeX glyphs
 // in the two older fallback formats when a WOFF2 face is present.
 const raw=file.endsWith('/katex.min.css')?source.replace(/(url\([^)]+\.woff2\)\s*format\(["']?woff2["']?\)),url\([^)]+\.woff\)[^}]+?(?=;|})/g,'$1'):source;
 // Resolve URLs in the owning file before substituting imported CSS.
 const imports=[];
 const body=raw.replace(/@import\s+(?:url\()?['"]([^'"]+)['"]\)?\s*;/g,(_,src)=>'/*include'+(imports.push(relative(src,file))-1)+'*/');
 return body.replace(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g,(_,src)=>'url("'+data(src,file)+'")')
  .replace(/\/\*include(\d+)\*\//g,(_,i)=>css(imports[+i],seen));
}
function inlineImages(raw){
 return raw.replace(/(<img\b[^>]*\bsrc=")([^"]+)(")/g,(_,a,s,b)=>a+data(s,'index.html')+b);
}
for(const name of ['home','physics']){
 const snap=JSON.parse(read(path.join(__dirname,name+'.json'))),seen=new Set();
 if(snap.revision!==revision)throw Error('Wrong capture version');
 const styles=snap.styles.map(file=>css(file,seen)).concat(snap.inlineStyles).join('\n');
 const body=inlineImages(snap.body);
 const extra=name==='home'?{after:snap.after,defaults:snap.defaults,quick:snap.quick,prior:snap.prior,visited:snap.visited}:{tools:snap.tools,grades:snap.grades,test:snap.test};
 write(name+'-offline.json',{body,css:styles,classes:snap.classes,attributes:snap.attributes,...extra});
 console.log(name,body.length,styles.length);
}
write('site-resource-manifest.json',JSON.stringify([...used].map(([resource,sha256])=>({resource,sha256})),null,2)+'\n');
