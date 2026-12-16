import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const base = process.env.BASE || 'https://raed-ai-cwo.pages.dev';
const step = process.argv[2] || 'script';
const pid = process.env.PID || '';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: 'new',
  userDataDir: '/tmp/chrome-raed-live',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 1100 });
page.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) console.log('HTTP', r.status(), r.url().slice(0, 110)); });
page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 200)));

const url = pid ? `${base}/?open=${pid}` : base;
await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise((r) => setTimeout(r, 1800));

const click = (text) => page.evaluate((t) => {
  const b = [...document.querySelectorAll('button')].find(e => (e.textContent || '').includes(t));
  if (!b) return 'notfound';
  if (b.disabled) return 'disabled';
  b.click(); return 'clicked';
}, text);

if (step === 'script') {
  await page.type('textarea', 'كشك قهوة في وسط البلد وأول يوم ليه');
  console.log('CLICK_SCRIPT', await click('اكتب السكريبت'));
  await page.waitForFunction(() => document.body.innerText.includes('مشهد 1'), { timeout: 60000 }).catch(() => console.log('SCRIPT_TIMEOUT'));
  await new Promise((r) => setTimeout(r, 2000));
  const scenes = await page.evaluate(() => (document.body.innerText.match(/مشهد \d/g) || []).length);
  console.log('SCENES_IN_DOM', scenes);
  console.log('CLICK_VOICE', await click('اسمع الصوت'));
  await new Promise((r) => setTimeout(r, 14000));
  const voice = await page.evaluate(() => ({
    engine: (document.body.innerText.match(/المحرك:[^\n]*/) || [''])[0],
    dur: document.querySelector('audio')?.duration || 0,
  }));
  console.log('VOICE', JSON.stringify(voice));
  await page.goto(`${base}/videos`, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 2500));
  const links = await page.evaluate(() => ({
    hrefs: [...document.querySelectorAll('a')].map(a => a.getAttribute('href')).filter(h => h && h.includes('open=')),
    txt: document.body.innerText.replace(/\s+/g, ' ').slice(0, 400),
  }));
  console.log('VIDEOS', JSON.stringify(links));
  await page.screenshot({ path: '/downloads/raed-videos.png', fullPage: true });
}

if (step === 'images') {
  console.log('CLICK_IMAGES', await click('اعمل صور المشاهد'));
  for (let i = 0; i < 26; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const s = await page.evaluate(() => ({
      figs: document.querySelectorAll('figure img').length,
      prog: (document.body.innerText.match(/بصمم مشهد[^\n]*|بجهز شكل[^\n]*|الصور جاهزة[^\n]*/) || [''])[0],
    }));
    console.log('T' + (i + 1) * 3, JSON.stringify(s));
    if (s.figs >= 5) break;
  }
  const imgs = await page.evaluate(() => [...document.querySelectorAll('figure img')].map(i => i.src).filter(s => s.startsWith('data:')));
  fs.mkdirSync('/downloads/live', { recursive: true });
  imgs.forEach((d, i) => fs.writeFileSync(`/downloads/live/scene${i + 1}.jpg`, Buffer.from(d.split(',')[1], 'base64')));
  console.log('SAVED_IMAGES', imgs.length);
  await page.screenshot({ path: '/downloads/raed-step3.png', fullPage: true });
}

if (step === 'video') {
  console.log('CLICK_VIDEO', await click('انتج الفيديو'));
  for (let i = 0; i < 56; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const s = await page.evaluate(() => ({
      video: !!document.querySelector('video'),
      dur: document.querySelector('video')?.duration || 0,
      prog: (document.body.innerText.match(/بسجل[^\n]*|بجهز[^\n]*|خلص[^\n]*|الفيديو جاهز[^\n]*/) || [''])[0],
    }));
    if (i % 5 === 0 || s.video) console.log('T' + (i + 1) * 2, JSON.stringify(s));
    if (s.video && s.dur > 5) break;
  }
  const mp4 = await page.evaluate(async () => {
    const v = document.querySelector('video');
    if (!v || !v.src) return null;
    const blob = await fetch(v.src).then(r => r.blob());
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = ''; for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
    return { size: buf.length, type: blob.type, b64: btoa(bin) };
  });
  if (mp4) { fs.writeFileSync('/tmp/raed-output.mp4', Buffer.from(mp4.b64, 'base64')); console.log('MP4', mp4.size, mp4.type); }
  const dl = await page.evaluate(() => [...document.querySelectorAll('button')].some(b => (b.textContent || '').includes('نزّل الفيديو')) ? 'download-button-present' : 'missing');
  console.log('DOWNLOAD', dl);
  await page.screenshot({ path: '/downloads/raed-step4.png', fullPage: true });
}

if (step === 'videos-page') {
  await page.goto(`${base}/videos`, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 2500));
  const info = await page.evaluate(() => ({
    txt: document.body.innerText.replace(/\s+/g, ' ').slice(0, 600),
    hrefs: [...document.querySelectorAll('a')].map(a => a.getAttribute('href')).filter(h => h && h.includes('open=')),
    btns: [...document.querySelectorAll('button')].map(b => (b.textContent || '').trim()).filter(Boolean).slice(0, 12),
  }));
  console.log('VIDEOS_PAGE', JSON.stringify(info));
  await page.screenshot({ path: '/downloads/raed-videos.png', fullPage: true });
}

await browser.close();
