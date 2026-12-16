import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox'], userDataDir:'/tmp/chrome-t4' });
const p = await b.newPage();
p.on('console', m=>console.log('PAGE:', m.text().slice(0,200)));
await p.goto('http://localhost:3100/', {waitUntil:'domcontentloaded'});
const r = await p.evaluate(async () => {
  try {
    const url = 'https://esm.sh/@ffmpeg/ffmpeg@0.12.15';
    const mod = await import(url);
    const ff = new mod.FFmpeg();
    await ff.load({ coreURL:'/ffmpeg/ffmpeg-core.js', wasmURL:'/ffmpeg/ffmpeg-core.wasm' });
    await ff.exec(['-version']);
    return { ok:true, keys:Object.keys(mod).slice(0,5) };
  } catch(e) { return { ok:false, err:String(e).slice(0,300) }; }
});
console.log('RESULT', JSON.stringify(r).slice(0,400));
await b.close();
