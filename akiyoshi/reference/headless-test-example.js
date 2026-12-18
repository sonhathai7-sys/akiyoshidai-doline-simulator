const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:900,height:600}});p.on('console',m=>console.log('C:',m.text()));p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('file:///home/claude/dt/'+process.argv[2]);await p.waitForTimeout(4000);
console.log(await p.evaluate(()=>window.__dt?JSON.stringify(__dt.stats()):'no dt'));
await b.close()})();
