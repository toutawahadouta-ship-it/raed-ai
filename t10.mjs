import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox'], userDataDir:'/tmp/chrome-t10' });
const p = await b.newPage();
await p.goto('http://localhost:3100/', {waitUntil:'domcontentloaded'});
const r = await p.evaluate(async () => {
  const mod = await import('/ffmpeg/esm/index.js').catch(() => null);
  // reuse the token port that ships in the server lib by re-implementing minimal call via fetch to a static copy
  const tok = await import('/ffmpeg/esm/const.js').then(() => null).catch(() => null);
  return { note: 'placeholder' };
});
// Instead: import the token module compiled to a browser-loadable file
const r2 = await p.evaluate(async () => {
  const { secMsGecV2 } = await import('/edgetts-token.js');
  const token = secMsGecV2();
  const url = `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=6A5AA1D4EAFF4E9FB37E23D68491D6F4&ConnectionId=${crypto.randomUUID().replace(/-/g,'')}&Sec-MS-GEC=${token}&Sec-MS-GEC-Version=2-143.0.3650.75`;
  return await new Promise((resolve) => {
    let bytes = 0; const msgs = [];
    let ws;
    try { ws = new WebSocket(url); } catch (e) { return resolve({ open: false, err: String(e).slice(0,150) }); }
    const done = (extra) => { try { ws.close(); } catch {} resolve({ bytes, msgs: msgs.slice(0,3), ...extra }); };
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      const date = new Date().toUTCString();
      ws.send(`X-Timestamp:${date}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n`);
      ws.send(`X-RequestId:${crypto.randomUUID().replace(/-/g,'')}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${date}Z\r\nPath:ssml\r\n\r\n<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='ar-EG-ShakirNeural'><prosody pitch='+0Hz' rate='+0%' volume='+0%'>أهلاً بيك يا صديقي</prosody></voice></speak>`);
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') { bytes += ev.data.byteLength || ev.data.length || 0; return; }
      msgs.push(ev.data.slice(0, 40).replace(/\r\n/g, '|'));
      if (ev.data.includes('turn.end')) done({ opened: true });
    };
    ws.onerror = () => done({ opened: true, error: 'ws error' });
    ws.onclose = (e) => done({ opened: true, closed: e.code });
    setTimeout(() => done({ opened: true, timeout: true }), 12000);
  });
});
console.log('RESULT', JSON.stringify(r2));
await b.close();
