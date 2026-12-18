// Headless test: stubbed GSI tiles (hand-made PNGs) + decode unit tests + offline fallback. Network to GSI is blocked in sandbox.
const {chromium}=require('/home/claude/.npm-global/lib/node_modules/playwright');
const zlib=require('zlib'),http=require('http'),fs=require('fs'),path=require('path');
const ROOT=path.resolve(__dirname,'..');
function crc(b){let c,t=[];for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}let r=~0;for(const x of b)r=t[(r^x)&255]^(r>>>8);return(~r)>>>0}
function chunk(t,d){const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c])}
function png(w,h,rgb){const raw=Buffer.alloc((w*3+1)*h);for(let y=0;y<h;y++){raw[y*(w*3+1)]=0;rgb.copy?rgb.copy(raw,y*(w*3+1)+1,y*w*3,(y+1)*w*3):0}
 const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])}
function enc(h){if(h===null)return[128,0,0];let x=Math.round(h/0.01);if(x<0)x+=16777216;return[x>>16&255,x>>8&255,x&255]}
const Z=14;
function tilePng(z,tx,ty){const n=2**z,buf=Buffer.alloc(256*256*3);
 for(let j=0;j<256;j++)for(let i=0;i<256;i++){const fx=(tx+(i+.5)/256)/n,fy=(ty+(j+.5)/256)/n;
  const lon=fx*360-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*fy)))*180/Math.PI;
  let h=250+120*Math.sin((lon-131.2)*40)*Math.cos((lat-34.2)*60); // known smooth field
  if(i<20&&j<20)h=null; // no-data patch at tile corner
  const [r,g,b]=enc(h);const o=(j*256+i)*3;buf[o]=r;buf[o+1]=g;buf[o+2]=b}
 return png(256,256,buf)}
const srv=http.createServer((q,s)=>{const f=path.join(ROOT,q.url.split('?')[0]==='/'?'index.html':q.url.split('?')[0]);
 fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);return s.end()}s.writeHead(200,{'content-type':f.endsWith('.js')?'text/javascript':f.endsWith('.html')?'text/html':'application/octet-stream'});s.end(d)})});
(async()=>{await new Promise(r=>srv.listen(8765,r));
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--proxy-bypass-list=localhost;127.0.0.1','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const base='http://localhost:8765/';let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++};
 // 1) decode unit test
 let p=await b.newPage();await p.goto(base+'index.html?offline=1&size=64');await p.waitForFunction(()=>window.__done);
 const dec=await p.evaluate(async()=>{const m=await import('./gsi-dem.js');return[m.decodeElevation(0,0,0),m.decodeElevation(0,48,57),m.decodeElevation(255,255,246),m.decodeElevation(128,0,0),m.tilesForBBox(m.squareBBox(131.3,34.25,20),14),m.metresPerPixelAt(34.25,14)]});
 ok(dec[0]===0,'0 m');ok(Math.abs(dec[1]-123.45)<1e-6,'123.45 m ('+dec[1]+')');ok(Math.abs(dec[2]+0.1)<1e-6,'-0.10 m via 0xFFFFF6 ('+dec[2]+')');ok(Number.isNaN(dec[3]),'no-data (128,0,0) -> NaN');
 console.log('tiles z14 for 20km box:',JSON.stringify(dec[4]),'native m/px z14 @34.25N:',dec[5].toFixed(3));
 const neg=await p.evaluate(()=>import('./gsi-dem.js').then(m=>m.decodeElevation(...(()=>{let x=Math.round(-10/0.01)+16777216;return[x>>16&255,x>>8&255,x&255]})())));ok(Math.abs(neg+10)<1e-6,'-10 m round trip ('+neg+')');
 // 2) stubbed GSI run
 p=await b.newPage({viewport:{width:600,height:900}});p.on('pageerror',e=>console.log('ERR',e.message));
 let reqs=0;await p.route('https://cyberjapandata.gsi.go.jp/**',r=>{const m=r.request().url().match(/\/(\d+)\/(\d+)\/(\d+)\.png/);reqs++;
  r.fulfill({status:200,contentType:'image/png',headers:{'access-control-allow-origin':'*'},body:tilePng(+m[1],+m[2],+m[3])})});
 await p.goto(base+'index.html');await p.waitForFunction(()=>window.__done,null,{timeout:60000});
 const r=await p.evaluate(()=>window.__hm);console.log(JSON.stringify(r),'requests',reqs);
 ok(r.source==='gsi','source gsi');ok(r.tiles.loaded===r.tiles.count&&r.tiles.count>0,'all tiles loaded');ok(r.min>=120&&r.max<=380&&Number.isFinite(r.min),'range plausible (no NaN from no-data fill)');
 await p.screenshot({path:ROOT+'/shot.png'});
 // 3) blocked network (no CORS / failure) -> fallback
 p=await b.newPage();await p.route('https://cyberjapandata.gsi.go.jp/**',r=>r.abort());await p.goto(base+'index.html');await p.waitForFunction(()=>window.__done,null,{timeout:60000});
 const f=await p.evaluate(()=>window.__hm);console.log(JSON.stringify(f));ok(f.source==='synthetic'&&f.reason,'fallback on network failure');
 // 4) NOT TESTED: no-CORS-header case. Playwright route.fulfill auto-adds ACAO, so it cannot be simulated; must be checked on real network.
 await b.close();srv.close();console.log(fail?'FAILURES '+fail:'ALL OK');process.exit(fail?1:0)})();
