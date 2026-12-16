import puppeteer from 'puppeteer-core';
const base = process.env.BASE || 'https://raed-ai-cwo.pages.dev';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: 'new',
  userDataDir: '/tmp/chrome-raed-live',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 1000 });
page.on('response', (r) => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url().slice(0, 110)); });
page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 200)));
page.on('console', (m) => { const t = m.text(); if (!t.includes('DevTools')) console.log('PAGE:', t.slice(0, 160)); });

await page.goto(base, { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise((r) => setTimeout(r, 1500));

const st = () => page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('raed-ai', 1);
  r.onsuccess = () => { const db = r.result; const q = db.transaction('projects', 'readonly').objectStore('projects').getAll();
    q.onsuccess = () => { const p = q.result.sort((a, b) => b.updatedAt - a.updatedAt)[0];
      res({ id: p?.id, scenes: p?.scenes?.length || 0, withImg: (p?.scenes || []).filter(s => s.image).length, char: !!p?.characterImage,
        figs: document.querySelectorAll('figure img').length }); }; };
}));

console.log('BEFORE', JSON.stringify(await st()));
const clicked = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find(e => (e.textContent || '').includes('اعمل صور المشاهد'));
  if (b) b.click(); return !!b;
});
console.log('CLICKED', clicked);
for (let i = 0; i < 26; i++) {
  await new Promise((r) => setTimeout(r, 3000));
  const s = await st();
  console.log('T' + (i + 1) * 3, JSON.stringify(s));
  if (s.withImg >= s.scenes && s.scenes > 0 && s.char) break;
}
await page.screenshot({ path: '/downloads/raed-step3.png', fullPage: true });
const dump = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('raed-ai', 1);
  r.onsuccess = () => { const db = r.result; const q = db.transaction('projects', 'readonly').objectStore('projects').getAll();
    q.onsuccess = () => { const p = q.result.sort((a, b) => b.updatedAt - a.updatedAt)[0];
      res({ char: p?.characterImage || null, scenes: (p?.scenes || []).map(s => s.image || null), looks: p?.character?.look, titles: (p?.scenes || []).map(s => s.title) }); }; };
}));
const fs = await import('node:fs');
const save = (dataUrl, path) => { if (!dataUrl) return; const b64 = dataUrl.split(',')[1]; if (b64) fs.writeFileSync(path, Buffer.from(b64, 'base64')); };
fs.mkdirSync('/downloads/live', { recursive: true });
save(dump.char, '/downloads/live/char.jpg');
dump.scenes.forEach((s, i) => save(s, `/downloads/live/scene${i + 1}.jpg`));
console.log('SAVED', JSON.stringify({ look: dump.looks, titles: dump.titles, have: [!!dump.char, ...dump.scenes.map(Boolean)] }));
await browser.close();
