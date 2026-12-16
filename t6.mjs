import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--disable-dev-shm-usage'], userDataDir:'/tmp/chrome-t6' });
const p = await b.newPage();
await p.goto('http://localhost:3100/', {waitUntil:'domcontentloaded'});
const r = await p.evaluate(async () => {
  const out = {};
  const mod = await import('/ffmpeg/esm/index.js');
  const ff = new mod.FFmpeg();
  const t0 = performance.now();
  await ff.load({ coreURL:'/ffmpeg/esm/ffmpeg-core.js', wasmURL:'/ffmpeg/esm/ffmpeg-core.wasm', classWorkerURL:'/ffmpeg/esm/worker.js' });
  out.loadMs = Math.round(performance.now()-t0);
  const img = new Uint8Array(await (await fetch('/downloads/kltest/k_b.jpg')).arrayBuffer());
  await ff.writeFile('a.jpg', img);
  const aud = new Uint8Array(await (await (await fetch('/api/tts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:'اختبار سريع للصوت',voice:'male'})})).blob()).arrayBuffer());
  await ff.writeFile('a.mp3', aud);
  async function run(label, vf, dur){
    const t = performance.now();
    try {
      await ff.exec(['-y','-loop','1','-t',String(dur),'-i','a.jpg','-i','a.mp3','-filter_complex',
        `[0:v]${vf},trim=duration=${dur},setpts=PTS-STARTPTS[v];[1:a]aresample=44100,apad,atrim=0:${dur},asetpts=PTS-STARTPTS[a]`,
        '-map','[v]','-map','[a]','-c:v','libx264','-preset','ultrafast','-crf','28','-pix_fmt','yuv420p','-c:a','aac','-b:a','96k','-movflags','+faststart',`${label}.mp4`]);
      const d = await ff.readFile(`${label}.mp4`);
      out[label] = { ms: Math.round(performance.now()-t), size: d.length || d.byteLength };
    } catch(e){ out[label] = { err: String(e).slice(0,120), ms: Math.round(performance.now()-t) }; }
  }
  await run('static', 'scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1,fps=24', 3);
  await run('zoom', "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1,fps=24,zoompan=z='min(1+0.001*on,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=72:s=720x1280:fps=24", 3);
  await run('crop', "scale=792:1408:force_original_aspect_ratio=increase,crop=w=720:h=1280:x='(iw-ow)/2':y='(ih-oh)*t/3',setsar=1,fps=24", 3);
  return out;
});
console.log('RESULT', JSON.stringify(r));
await b.close();
