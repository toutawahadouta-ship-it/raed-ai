import crypto from 'node:crypto';
import WebSocket from 'ws';
import { secMsGecV2, EDGE_DRM_VERSION, EDGE_CLIENT_TOKEN } from './edgetts-token.js';

const BASE = 'speech.platform.bing.com/consumer/speech/synthesize/readaloud';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

export function synthesize({ text, voice, rate = 0, pitch = 0, timeoutMs = 25000 }) {
  return new Promise((resolve, reject) => {
    const connId = crypto.randomUUID().replace(/-/g, '');
    const url =
      `wss://${BASE}/edge/v1?TrustedClientToken=${EDGE_CLIENT_TOKEN}&ConnectionId=${connId}` +
      `&Sec-MS-GEC=${secMsGecV2()}&Sec-MS-GEC-Version=${EDGE_DRM_VERSION}`;
    const muid = crypto.randomUUID().replace(/-/g, '').toUpperCase();
    const ws = new WebSocket(url, {
      headers: {
        Pragma: 'no-cache',
        'Cache-Control': 'no-cache',
        Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        'User-Agent': UA,
        'Accept-Encoding': 'gzip, deflate, br',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: `muid=${muid};`,
      },
      perMessageDeflate: true,
    });
    const chunks = [];
    let settled = false;
    const timer = setTimeout(() => finish(new Error('edge-tts timeout')), timeoutMs);
    function finish(err) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch {}
      if (err) return reject(err);
      const audio = Buffer.concat(chunks);
      if (audio.length < 500) return reject(new Error('edge-tts returned no audio'));
      resolve(audio);
    }
    ws.on('open', () => {
      ws.send(
        `X-Timestamp:${new Date().toString()}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
          JSON.stringify({
            context: { synthesis: { audio: {
              metadataoptions: { sentenceBoundaryEnabled: 'false', wordBoundaryEnabled: 'false' },
              outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
            } } },
          })
      );
      const rateStr = `${rate >= 0 ? '+' : ''}${Math.round(rate)}%`;
      const pitchStr = `${pitch >= 0 ? '+' : ''}${Math.round(pitch)}Hz`;
      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ar-EG'>` +
        `<voice name='${voice}'><prosody pitch='${pitchStr}' rate='${rateStr}' volume='+0%'>${escapeXml(text)}</prosody></voice></speak>`;
      ws.send(
        `X-RequestId:${crypto.randomUUID().replace(/-/g, '')}\r\nContent-Type:application/ssml+xml\r\n` +
          `X-Timestamp:${new Date().toString()}Z\r\nPath:ssml\r\n\r\n${ssml}`
      );
    });
    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
        if (buf.length > 2) {
          const headerLen = buf.readUInt16BE(0);
          const header = buf.subarray(2, 2 + headerLen).toString('utf8');
          if (header.includes('Path:audio')) chunks.push(buf.subarray(2 + headerLen));
        }
      } else if (data.toString().includes('Path:turn.end')) {
        finish();
      }
    });
    ws.on('error', (e) => finish(new Error('edge-tts socket error: ' + e.message)));
    ws.on('close', (code, reason) => {
      if (chunks.length) finish();
      else finish(new Error(`edge-tts closed ${code} ${reason.toString().slice(0, 60)}`));
    });
  });
}
