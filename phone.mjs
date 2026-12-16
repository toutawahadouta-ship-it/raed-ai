import puppeteer from 'puppeteer-core';
const base = process.env.BASE || 'https://raed-ai-cwo.pages.dev';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/chrome-raed-live', args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.goto(base + '/videos', { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise(r => setTimeout(r, 2500));
await p.screenshot({ path: '/downloads/videos-390.png', fullPage: true });
const info = await p.evaluate(() => ({
  docW: document.documentElement.scrollWidth, winW: window.innerWidth,
  cards: [...document.querySelectorAll('a,div')].filter(e => /افتح/.test(e.textContent || '')).slice(0, 2).map(e => { const r = e.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) }; }),
  overflow: [...document.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 6).map(e => (e.tagName + '.' + (e.className || '').toString().slice(0, 30))),
}));
console.log(JSON.stringify(info));
await b.close();
