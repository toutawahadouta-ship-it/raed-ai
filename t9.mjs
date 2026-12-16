import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const b = await puppeteer.launch({ executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'], userDataDir:'/tmp/chrome-t9' });
const p = await b.newPage();
await p.goto('http://localhost:3100/', {waitUntil:'domcontentloaded'});
const r = await p.evaluate(async () => {
  const results = [];
  for (const mime of ['video/mp4;codecs=avc1', 'video/mp4;codecs=avc1.42E01E']) {
    if (!MediaRecorder.isTypeSupported(mime)) { results.push({ mime, supported: false }); continue; }
    const canvas = document.createElement('canvas'); canvas.width=720; canvas.height=1280;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(30);
    const ac = new AudioContext(); const dest = ac.createMediaStreamDestination();
    const osc = ac.createOscillator(); const g = ac.createGain(); g.gain.value=0.05; osc.connect(g); g.connect(dest); osc.start();
    dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3000000 });
    const chunks = []; rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const t0 = performance.now(); const done = new Promise((res) => { rec.onstop = res; });
    rec.start(200);
    await new Promise((resolve) => { let i=0; function frame(){ ctx.fillStyle=`hsl(${i*3},60%,45%)`; ctx.fillRect(0,0,720,1280); i++; if (performance.now()-t0<2000) requestAnimationFrame(frame); else resolve(); } requestAnimationFrame(frame); });
    rec.stop(); await done; osc.stop();
    const blob = new Blob(chunks, { type: mime });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    results.push({ mime, supported: true, actual: rec.mimeType, size: bytes.length, head: String.fromCharCode(...bytes.slice(4,12)), b64: btoa(String.fromCharCode(...bytes.slice(0, 100000))) });
  }
  return results;
});
fs.writeFileSync('/tmp/mr_results.json', JSON.stringify(r.map(({b64, ...rest}) => rest)));
r.forEach((x, i) => { if (x.b64) fs.writeFileSync(`/tmp/mr_${i}.mp4`, Buffer.from(x.b64, 'base64')); });
console.log('RESULT', JSON.stringify(r.map(({b64, ...rest}) => rest)));
await b.close();
