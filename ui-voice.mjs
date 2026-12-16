import puppeteer from 'puppeteer-core';
const base = 'https://raed-ai-cwo.pages.dev';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/chrome-raed-live', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 1000 });
p.on('console', m => { const t = m.text(); if (/error|fail/i.test(t)) console.log('PAGE:', t.slice(0, 120)); });
await p.goto(base + '/?open=p_vjeypabzmxqnc9br', { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise(r => setTimeout(r, 40000));
const clicked = await p.evaluate(() => { const bt = [...document.querySelectorAll('button')].find(e => (e.textContent || '').includes('اسمع الصوت')); if (!bt || bt.disabled) return bt ? 'disabled' : 'nf'; bt.click(); return 'clicked'; });
console.log('CLICK', clicked);
for (let i = 0; i < 12; i++) {
  await new Promise(r => setTimeout(r, 5000));
  const s = await p.evaluate(() => ({ engine: (document.body.innerText.match(/المحرك:[^\n]*/) || [''])[0], dur: document.querySelector('audio')?.duration || 0 }));
  console.log('T' + (i + 1) * 5, JSON.stringify(s));
  if (s.engine) break;
}
const audio = await p.evaluate(async () => {
  const a = document.querySelector('audio');
  if (!a || !a.src) return null;
  const blob = await fetch(a.src).then(r => r.blob());
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = ''; for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  return { size: buf.length, type: blob.type, b64: btoa(bin), engine: (document.body.innerText.match(/المحرك:[^\n]*/) || [''])[0] };
});
if (audio) {
  const fs = await import('node:fs');
  fs.writeFileSync('/downloads/cairene-from-app.mp3', Buffer.from(audio.b64, 'base64'));
  console.log('SAVED', audio.size, audio.type, audio.engine);
}
await p.screenshot({ path: '/downloads/voice-ui.png', fullPage: false });
await b.close();
