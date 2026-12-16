import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--disable-dev-shm-usage'], userDataDir:'/tmp/chrome-t5' });
const p = await b.newPage();
p.on('console', m=>{ const t=m.text(); if (/frame=|Error|error|Conversion|muxing|out\.mp4/.test(t)) console.log('PAGE:', t.slice(0,160)); });
await p.goto('http://localhost:3100/', {waitUntil:'domcontentloaded'});
const r = await p.evaluate(async () => {
  const t0 = performance.now();
  try {
    const mod = await import('/ffmpeg/esm/index.js');
    const ff = new mod.FFmpeg();
    await ff.load({ coreURL:'/ffmpeg/esm/ffmpeg-core.js', wasmURL:'/ffmpeg/esm/ffmpeg-core.wasm', classWorkerURL:'/ffmpeg/esm/worker.js' });
    const tLoad = performance.now() - t0;
    // one image + one audio, 6 seconds, 9:16
    const imgRes = await fetch('/downloads/kltest/k_b.jpg');
    const imgBuf = new Uint8Array(await imgRes.arrayBuffer());
    await ff.writeFile('a.jpg', imgBuf);
    const tts = await fetch('/api/tts', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ text:'أهلاً بيك يا صديقي، النهاردة هنحكي حكاية جميلة أوي.', voice:'male' }) });
    const aud = new Uint8Array(await (await tts.blob()).arrayBuffer());
    await ff.writeFile('a.mp3', aud);
    const t1 = performance.now();
    await ff.exec(['-y','-loop','1','-t','6','-i','a.jpg','-i','a.mp3',
      '-filter_complex', "[0:v]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1,fps=24,zoompan=z='min(1+0.0009*on,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=144:s=720x1280:fps=24,trim=duration=6,setpts=PTS-STARTPTS[vout];[1:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=0:6,asetpts=PTS-STARTPTS[aout]",
      '-map','[vout]','-map','[aout]','-c:v','libx264','-preset','ultrafast','-crf','26','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart','o.mp4']);
    const tEnc = performance.now() - t1;
    const data = await ff.readFile('o.mp4');
    const bytes = data.buffer ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : data;
    const head = String.fromCharCode(...bytes.slice(4, 12));
    return { ok:true, loadMs: Math.round(tLoad), encMs: Math.round(tEnc), size: bytes.length, head, b64: btoa(String.fromCharCode(...bytes.slice(0,0))) };
  } catch(e) { return { ok:false, err:String(e).slice(0,300) }; }
});
console.log('RESULT', JSON.stringify(r).slice(0,400));
await b.close();
