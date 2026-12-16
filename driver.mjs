import puppeteer from 'puppeteer-core';

const step = process.argv[2] || 'all';
const openId = process.argv[3] || '';
const base = process.env.BASE || 'http://localhost:3100';
const out = (o) => console.log('RESULT ' + JSON.stringify(o));

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  userDataDir: process.env.UDD || '/tmp/chrome-raed',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 1000 });
page.on('console', (m) => { const t = m.text(); if (!t.includes('Download the React DevTools')) console.log('PAGE:', t.slice(0, 200)); });
page.on('pageerror', (e) => console.log('PAGEERROR:', String(e).slice(0, 300)));

const url = openId ? `${base}/?open=${openId}` : base;
await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise((r) => setTimeout(r, 1500));

async function projectId() {
  return page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open('raed-ai', 1);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('projects', 'readonly');
      const all = tx.objectStore('projects').getAll();
      all.onsuccess = () => resolve(all.result.sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id || null);
      all.onerror = () => resolve(null);
    };
    req.onerror = () => resolve(null);
  }));
}

const wantedId = process.env.PID || '';
async function state() {
  return page.evaluate((wantedId) => {
    const projectsReq = indexedDB.open('raed-ai', 1);
    return new Promise((resolve) => {
      projectsReq.onsuccess = () => {
        const db = projectsReq.result;
        const tx = db.transaction('projects', 'readonly');
        const all = tx.objectStore('projects').getAll();
        all.onsuccess = () => {
          const list = all.result.sort((a, b) => b.updatedAt - a.updatedAt);
          const p = wantedId ? list.find((x) => x.id === wantedId) || list[0] : list[0];
          resolve({
            id: p?.id, title: p?.title, scenes: p?.scenes?.length || 0,
            scenesWithImage: (p?.scenes || []).filter((s) => s.image).length,
            hasCharacter: !!p?.characterImage,
            videoSize: p?.video?.size || 0,
            firstVoiceover: p?.scenes?.[0]?.voiceover?.slice(0, 60) || '',
            audioDurations: (p?.scenes || []).map((s) => Math.round((s.audioDuration || 0) * 10) / 10),
          });
        };
        all.onerror = () => resolve(null);
      };
      projectsReq.onerror = () => resolve(null);
    });
  }, wantedId);
}

async function clickByText(text) {
  return page.evaluate((t) => {
    const els = [...document.querySelectorAll('button')];
    const el = els.find((e) => (e.textContent || '').includes(t));
    if (!el) return false;
    el.click();
    return true;
  }, text);
}

try {
  if (step === 'script' || step === 'all') {
    await page.type('textarea', 'كشك قهوة في وسط البلد وأول يوم ليه', { delay: 10 });
    await clickByText('اكتب السكريبت');
    await page.waitForFunction(() => document.body.innerText.includes('مشهد 1'), { timeout: 90000 });
    await new Promise((r) => setTimeout(r, 1500));
    await page.screenshot({ path: '/downloads/raed-step1.png', fullPage: false });
    out({ step: 'script', id: await projectId(), state: await state() });
  }

  if (step === 'voice' || step === 'all') {
    await clickByText('اسمع الصوت');
    await new Promise((r) => setTimeout(r, 12000));
    const audio = await page.evaluate(() => {
      const el = document.querySelector('audio');
      return { src: !!el?.src, duration: el?.duration || 0, engineText: (document.body.innerText.match(/المحرك: \S+/) || [''])[0] };
    });
    await page.screenshot({ path: '/downloads/raed-step2.png' });
    const banner = await page.evaluate(() => {
      const divs = [...document.querySelectorAll('div')].filter((d) => /border-red|border-emerald/.test(d.className));
      return divs.map((d) => d.textContent).join(' || ').slice(0, 300);
    });
    const buttons = await page.evaluate(() => [...document.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).slice(0, 20));
    out({ step: 'voice', audio, banner, buttons, state: await state() });
  }

  if (step === 'images') {
    await clickByText('اعمل صور المشاهد');
    await page.waitForFunction(() => {
      const imgs = [...document.querySelectorAll('figure img')];
      return imgs.length >= 5;
    }, { timeout: 110000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 2000));
    await page.screenshot({ path: '/downloads/raed-step3.png', fullPage: true });
    out({ step: 'images', state: await state() });
  }

  if (step === 'video') {
    await clickByText('انتج الفيديو');
    await page.waitForFunction(() => !!document.querySelector('video'), { timeout: 110000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 2000));
    await page.screenshot({ path: '/downloads/raed-step4.png', fullPage: true });
    const progress = await page.evaluate(() => (document.body.innerText.match(/بسجل[^\n]*|خلص[^\n]*|بصنع[^\n]*/) || [''])[0]);
    const saved = await page.evaluate(async () => {
      const all = await new Promise((res) => { const r = indexedDB.open('raed-ai',1); r.onsuccess = () => { const db=r.result; const tx=db.transaction('projects','readonly'); const q=tx.objectStore('projects').getAll(); q.onsuccess=()=>res(q.result); }; });
      const p = all.sort((a,b)=>b.updatedAt-a.updatedAt)[0];
      if (!p?.video) return null;
      const buf = new Uint8Array(await p.video.arrayBuffer());
      let binary = '';
      for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
      return { size: buf.length, b64: btoa(binary) };
    });
    if (saved) {
      const fs = await import('node:fs');
      fs.writeFileSync('/tmp/raed-output.mp4', Buffer.from(saved.b64, 'base64'));
      console.log('SAVED /tmp/raed-output.mp4 ' + saved.size);
    }
    out({ step: 'video', progress, state: await state() });
  }
} catch (e) {
  out({ step, error: String(e).slice(0, 400), state: await state().catch(() => null) });
}
await browser.close();
