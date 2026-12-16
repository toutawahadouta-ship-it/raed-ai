import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'], userDataDir:'/tmp/chrome-t7' });
const p = await b.newPage();
await p.goto('http://localhost:3100/', {waitUntil:'domcontentloaded'});
const r = await p.evaluate(async () => {
  const types = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4;codecs=avc1','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];
  const support = {};
  for (const t of types) support[t] = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t);
  // realtime capture test: 2s of canvas + silent audio -> mp4
  const canvas = document.createElement('canvas'); canvas.width=480; canvas.height=854;
  const ctx = canvas.getContext('2d');
  const stream = canvas.captureStream(30);
  const ac = new AudioContext();
  const dest = ac.createMediaStreamDestination();
  const osc = ac.createOscillator(); const g = ac.createGain(); g.gain.value = 0.05; osc.connect(g); g.connect(dest); osc.start();
  dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  const mime = MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42E01E,mp4a.40.2') ? 'video/mp4;codecs=avc1.42E01E,mp4a.40.2' : 'video/webm';
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2500000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const t0 = performance.now();
  const done = new Promise((res) => { rec.onstop = res; });
  rec.start(250);
  await new Promise((resolve) => {
    let i = 0;
    function frame(){ ctx.fillStyle = `hsl(${i*4},60%,40%)`; ctx.fillRect(0,0,480,854); i++; if (performance.now()-t0 < 2000) requestAnimationFrame(frame); else resolve(); }
    requestAnimationFrame(frame);
  });
  rec.stop(); await done; osc.stop();
  const blob = new Blob(chunks, { type: mime });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const head = String.fromCharCode(...bytes.slice(4,12));
  return { support, mime, size: bytes.length, head, ms: Math.round(performance.now()-t0) };
});
console.log('RESULT', JSON.stringify(r));
await b.close();
