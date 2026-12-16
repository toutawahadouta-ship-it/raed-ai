import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/chrome-raed-live', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.goto('https://raed-ai-cwo.pages.dev/?open=p_vjeypabzmxqnc9br', { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise(r => setTimeout(r, 2500));
const out = await p.evaluate(async () => {
  const res = [];
  const ta = [...document.querySelectorAll('textarea')];
  for (const t of ta) {
    const v = t.value.trim();
    if (v.length > 20) {
      const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: v, voice: 'male' }) });
      res.push({ len: v.length, engine: r.headers.get('x-tts-engine'), bytes: (await r.arrayBuffer()).byteLength });
    }
  }
  return res;
});
console.log(JSON.stringify(out));
await b.close();
