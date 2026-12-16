import { WebSocket } from 'ws';
import { randomUUID } from 'node:crypto';
import { secMsGecV2, EDGE_DRM_VERSION, EDGE_CLIENT_TOKEN } from './lib/edgetts-token.js';

const PORT = process.env.PORT || 3000;
const TRUSTED = EDGE_CLIENT_TOKEN;
const CHROMIUM_VERSION = '130.0.2849.68';
const BASE = 'speech.platform.bing.com/consumer/speech/synthesize/readaloud';

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function synthesize(text, voice, rate, pitch) {
  return new Promise((resolve, reject) => {
    const url = `wss://${BASE}/edge/v1?TrustedClientToken=${TRUSTED}&ConnectionId=${randomUUID().replace(/-/g, '')}` +
      `&Sec-MS-GEC=${secMsGecV2()}&Sec-MS-GEC-Version=${EDGE_DRM_VERSION}`;
    const ws = new WebSocket(url, {
      headers: {
        Pragma: 'no-cache',
        'Cache-Control': 'no-cache',
        Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
        Cookie: `muid=${randomUUID().replace(/-/g, '').toUpperCase()};`,
      },
    });
    const chunks = [];
    const timer = setTimeout(() => { try { ws.close(); } catch {} reject(new Error('timeout')); }, 20000);
    const finish = (err) => { clearTimeout(timer); if (err) return reject(err); if (!chunks.length) return reject(new Error('no audio')); resolve(Buffer.concat(chunks)); };
    ws.on('open', () => {
      const now = new Date().toISOString();
      ws.send(`X-Timestamp:${now}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
        '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n');
      const lang = voice.split('-').slice(0, 2).join('-');
      const rateStr = `${rate >= 0 ? '+' : ''}${Math.round(rate)}%`;
      const pitchStr = `${pitch >= 0 ? '+' : ''}${Math.round(pitch)}Hz`;
      const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${lang}'><voice name='${voice}'><prosody pitch='${pitchStr}' rate='${rateStr}' volume='+0%'>${escapeXml(text)}</prosody></voice></speak>`;
      ws.send(`X-RequestId:${randomUUID().replace(/-/g, '')}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${now}\r\nPath:ssml\r\n\r\n${ssml}`);
    });
    ws.on('message', (data, isBinary) => {
      if (!isBinary) {
        if (data.toString().includes('Path:turn.end')) finish(null);
        return;
      }
      const buf = Buffer.from(data);
      if (buf.length > 2) {
        const headerLen = buf.readUInt16BE(0);
        const header = buf.subarray(2, 2 + headerLen).toString();
        if (header.includes('Path:audio')) chunks.push(buf.subarray(2 + headerLen));
      }
    });
    ws.on('close', () => finish(null));
    ws.on('error', (e) => finish(e));
  });
}

let chain = Promise.resolve();
function queue(task) {
  const run = chain.then(task, task);
  chain = run.catch(() => {});
  return run;
}

const VOICES = {
  male: 'ar-EG-ShakirNeural',
  female: 'ar-EG-SalmaNeural',
  child: 'ar-EG-SalmaNeural',
  narrator: 'ar-EG-ShakirNeural',
};

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST,GET,OPTIONS',
};

const server = (await import('node:http')).createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.method === 'GET') {
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, service: 'raed-tts', voices: VOICES }));
  }
  if (req.method !== 'POST') { res.writeHead(405, cors); return res.end(); }
  let raw = '';
  for await (const chunk of req) raw += chunk;
  try {
    const { text = '', voice = 'male', rate = 0, pitch = 0 } = JSON.parse(raw || '{}');
    const clean = String(text).trim().slice(0, 900);
    if (!clean) throw new Error('empty text');
    const voiceName = VOICES[voice] || VOICES.male;
    const rateVal = Math.max(-40, Math.min(60, Number(rate) || 0));
    const pitchVal = voice === 'child' ? 45 : voice === 'narrator' ? -12 : Number(pitch) || 0;
    let audio = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 5 && !audio; attempt++) {
      try {
        audio = await queue(() => synthesize(clean, voiceName, rateVal, pitchVal));
      } catch (e) {
        lastErr = e;
        await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt)));
      }
    }
    if (!audio) throw lastErr || new Error('synthesis failed');
    res.writeHead(200, { ...cors, 'Content-Type': 'audio/mpeg', 'Content-Length': audio.length, 'X-TTS-Engine': 'neural-' + voiceName, 'Cache-Control': 'no-store' });
    res.end(audio);
  } catch (e) {
    res.writeHead(500, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: String(e && e.message || e) }));
  }
});
server.listen(PORT, () => console.log('raed-tts on ' + PORT));
