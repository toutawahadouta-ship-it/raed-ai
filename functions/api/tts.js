import { VOICES } from '../_shared.js';
import { secMsGecV2, EDGE_DRM_VERSION, EDGE_CLIENT_TOKEN } from '../../lib/edgetts-token.js';

const BASE = 'speech.platform.bing.com/consumer/speech/synthesize/readaloud';

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

async function neuralTts(text, voice, rate, pitch) {
  const connId = crypto.randomUUID().replace(/-/g, '');
  const url = `https://${BASE}/edge/v1?TrustedClientToken=${EDGE_CLIENT_TOKEN}&ConnectionId=${connId}` +
    `&Sec-MS-GEC=${secMsGecV2()}&Sec-MS-GEC-Version=${EDGE_DRM_VERSION}`;
  const res = await fetch(url, {
    headers: {
      Upgrade: 'websocket',
      Pragma: 'no-cache',
      'Cache-Control': 'no-cache',
      Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
      Cookie: `muid=${crypto.randomUUID().replace(/-/g, '').toUpperCase()};`,
    },
  });
  const ws = res.webSocket;
  if (!ws) throw new Error('no websocket upgrade: ' + res.status);
  ws.accept();
  const chunks = [];
  const notes = [];
  const finished = new Promise((resolve) => {
    const timer = setTimeout(() => resolve('timeout'), 15000);
    ws.addEventListener('message', (event) => {
      const data = event.data;
      if (typeof data === 'string') {
        notes.push('txt:' + data.replace(/\s+/g, ' ').slice(0, 1200));
        if (data.includes('Path:turn.end')) { clearTimeout(timer); resolve('done'); }
        return;
      }
      const buf = new Uint8Array(data);
      if (notes.length < 12) notes.push('bin:' + buf.length + ':' + Object.prototype.toString.call(data));
      if (buf.length > 2) {
        const headerLen = (buf[0] << 8) | buf[1];
        const header = new TextDecoder().decode(buf.subarray(2, 2 + headerLen));
        if (header.includes('Path:audio')) chunks.push(buf.subarray(2 + headerLen));
      }
    });
    ws.addEventListener('close', () => { clearTimeout(timer); resolve('closed'); });
    ws.addEventListener('error', () => { clearTimeout(timer); resolve('error'); });
  });
  const now = new Date().toISOString();
  ws.send(`X-Timestamp:${now}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
    '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n');
  await new Promise((r) => setTimeout(r, 150));
  const rateStr = `${rate >= 0 ? '+' : ''}${Math.round(rate)}%`;
  const pitchStr = `${pitch >= 0 ? '+' : ''}${Math.round(pitch)}Hz`;
  const lang = voice.split('-').slice(0, 2).join('-');
  const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${lang}'><voice name='${voice}'><prosody pitch='${pitchStr}' rate='${rateStr}' volume='+0%'>${escapeXml(text)}</prosody></voice></speak>`;
  ws.send(`X-RequestId:${crypto.randomUUID().replace(/-/g, '')}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${now}\r\nPath:ssml\r\n\r\n${ssml}`);
  const outcome = await finished;
  try { ws.close(); } catch {}
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  if (total < 800) throw new Error('neural tts produced ' + total + ' bytes (' + outcome + ') notes=' + JSON.stringify(notes.slice(0, 6)));
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) { out.set(c, offset); offset += c.length; }
  return out;
}

async function googleTts(text) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const parts = [];
  for (let i = 0; i < clean.length; i += 180) parts.push(clean.slice(i, i + 180));
  const buffers = [];
  for (const part of parts) {
    const res = await fetch(`https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ar&ttsspeed=1&q=${encodeURIComponent(part)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        Referer: 'https://translate.google.com/',
      },
    });
    if (!res.ok) throw new Error('google tts ' + res.status);
    buffers.push(new Uint8Array(await res.arrayBuffer()));
  }
  const total = buffers.reduce((sum, b) => sum + b.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const b of buffers) { out.set(b, offset); offset += b.length; }
  return out;
}

const TTS_SERVICE = 'https://raed-tts.onrender.com';

async function serviceTts(env, text, voice, rate, pitch) {
  const url = ((env && env.TTS_SERVICE_URL) || TTS_SERVICE).replace(/\/$/, '') + '/tts';
  const body = JSON.stringify({ text, voice, rate, pitch });
  let lastError = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      if (!res.ok) throw new Error('service ' + res.status + ' ' + (await res.text()).slice(0, 120));
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.length < 800) throw new Error('service returned ' + buf.length + ' bytes');
      return buf;
    } catch (e) {
      lastError = e;
      await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt)));
    }
  }
  throw lastError || new Error('service failed');
}

export async function onRequestPost({ request, env }) {
  try {
    const { text, voice, rate = 0, pitch = 0, debug = false } = await request.json();
    const clean = String(text || '').trim();
    if (!clean) return new Response(JSON.stringify({ error: 'مفيش كلام يتقال' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    const voiceName = VOICES[voice] || VOICES.male;
    const edgeRate = Math.max(-40, Math.min(60, Number(rate) || 0));
    const edgePitch = voice === 'child' ? 45 : voice === 'narrator' ? -12 : Number(pitch) || 0;
    let firstError = '';
    try {
      const audio = await serviceTts(env, clean.slice(0, 900), voice, edgeRate, edgePitch);
      return new Response(audio, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-TTS-Engine': 'neural-' + voiceName } });
    } catch (e) {
      firstError = 'service: ' + String(e && e.message || e).slice(0, 200);
      console.log('tts service failed: ' + firstError);
    }
    try {
      const audio = await neuralTts(clean.slice(0, 900), voiceName, edgeRate, edgePitch);
      return new Response(audio, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-TTS-Engine': 'neural-' + voiceName } });
    } catch (e) {
      console.log('neural failed: ' + e.message);
      if (debug) return new Response(JSON.stringify({ neuralError: String(e && e.message || e).slice(0, 300), firstError, voiceName }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      return new Response(JSON.stringify({ error: 'الصوت المصري مش راضي يطلع دلوقتي، جرّب تاني بعد لحظة' }), { status: 502, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
  } catch (e) {
    return new Response(JSON.stringify({ error: 'الصوت مش راضي يطلع: ' + e.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
}
