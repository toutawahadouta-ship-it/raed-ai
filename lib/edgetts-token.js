// Edge read-aloud client token (Sec-MS-GEC v2). Ported to match the reference client.
const INITIAL = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225];
const STATE0 = [4255104674, 2435071207, 3192492180, 3442351626, 1811967817, 79508907, 4272990180, 66059218];
const SCHEDULE = [3945054110, 358115615, 2696978146, 217723578, 2787307148, 3520959633, 3235718560, 4192668342, 4039316851, 1884868174, 1904797190, 15051571, 3529027680, 1920361828];
const ROUND_K = [1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221, 3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580, 3835390401, 4022224774, 264347078, 604807628, 770255983, 1249150122, 1555081692, 1996064986, 2554220882, 2821834349, 2952996808, 3210313671, 3336571891, 3584528711, 113926993, 338241895, 666307205, 773529912, 1294757372, 1396182291, 1695183700, 1986661051, 2177026350, 2456956037, 2730485921, 2820302411, 3259730800, 3345764771, 3516065817, 3600352804, 4094571909, 275423344, 430227734, 506948616, 659060556, 883997877, 958139571, 1322822218, 1537002063, 1747873779, 1955562222, 2024104815, 2227730452, 2361852424, 2428436474, 2756734187, 3204031479, 3329325298];
const BLOCK_K = [1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221, 3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 3386640039, 3248222580, 3835390401, 4022224774, 264347078, 604807628, 770255983, 1249150122, 1555081692, 1996064986, 2554220882, 2821834349, 2952996808, 3210313671, 3336571891, 3584528711, 113926993, 338241895, 666307205, 773529912, 1294757372, 1396182291, 1695183700, 1986661051, 2177026350, 2456956037, 2730485921, 2820302411, 3259730800, 3345764771, 3516065817, 3600352804, 4094571909, 275423344, 430227734, 506948616, 659060556, 883997877, 958139571, 1322822218, 1537002063, 1747873779, 1955562222, 2024104815, 2227730452, 2361852424, 2428436474, 2756734187, 3204031479, 3329325298];
const CS64_COEF = [[3895366065, 3005677776], [1155409094, 2296378653], [1005282748, 693190712], [3365689651, 3005795295], [2367603217, 3557143765], [827258325, 652566332], [3911487921, 1618477510], [4037392853, 2192753147], [101076211, 4199654362], [3665427040, 545047652], [3201434976, 1010595059], [2314848760, 3536931681], [905590982, 3137643201], [3410617286, 3311559015]];
const CS64_FACTOR = 2190031155;
const CS64_ADJ0 = 4076407578;
const CS64_ADJ1 = 186253312;
const SHA_ADJ = 3386640039;
const SIGMA1_ADJ = 758464;
const SIGMA0_ADJ = 94112640;
const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const WIN_EPOCH = 11644473600;

const u = (x) => x >>> 0;
const mul = (a, b) => Math.imul(a | 0, b | 0) >>> 0;
const rol16 = (x) => (((x << 16) | (x >>> 16)) >>> 0);
const rotr = (x, n) => (((x >>> n) | (x << (32 - n))) >>> 0);
const sigma0 = (v) => (((v >>> 7) ^ (v << 25) ^ (v >>> 18) ^ (v << 14) ^ (v >>> 3)) >>> 0);
const sigma1 = (v) => (((v >>> 17) ^ (v << 15) ^ (v >>> 19) ^ (v << 13) ^ (v >>> 10)) >>> 0);

function expandSchedule(words, first) {
  for (let i = first; i < 64; i++) {
    const x = words[i - 2] >>> 0;
    const y = words[i - 15] >>> 0;
    const s1 = ((x >>> 17) ^ (x << 15) ^ (x >>> 19) ^ (x << 13) ^ (x >>> 10)) >>> 0;
    const s0 = ((y >>> 7) ^ (y << 25) ^ (y >>> 18) ^ (y << 14) ^ (y >>> 3)) >>> 0;
    words[i] = (s1 + words[i - 7] + s0 + words[i - 16]) >>> 0;
  }
}

function rounds(state, words, firstRound) {
  let [a, b, c, d, e, f, g, h] = state.map(u);
  const K = firstRound === 14 ? BLOCK_K : ROUND_K;
  for (let i = firstRound; i < 64; i++) {
    const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
    const ch = (g ^ (e & (f ^ g))) >>> 0;
    const t1 = (h + S1 + ch + K[i] + (words[i] >>> 0)) >>> 0;
    const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
    const maj = ((a & b) | (c & (a | b))) >>> 0;
    const t2 = (S0 + maj) >>> 0;
    h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
  }
  return [a, b, c, d, e, f, g, h];
}

function shaInit(data7) {
  const words = new Array(14).fill(0);
  words.push(((data7[0] << 16) | (data7[1] << 8) | data7[2]) >>> 0);
  words.push(((data7[3] << 24) | (data7[4] << 16) | (data7[5] << 8) | data7[6]) >>> 0);
  for (let i = 16; i <= 29; i++) {
    let value = SCHEDULE[i - 16];
    if (i - 2 >= 14) {
      const s = sigma1(words[i - 2] >>> 0);
      value += (i === 16 ? (s ^ SIGMA1_ADJ) : s);
    }
    if (i - 7 >= 14) value += words[i - 7];
    if (i - 15 >= 14) {
      const s = sigma0(words[i - 15] >>> 0);
      value += (i === 29 ? (s ^ SIGMA0_ADJ) : s);
    }
    words.push(value >>> 0);
  }
  words.push((sigma1(words[28]) + words[23] + sigma0(words[15]) + words[14] + SHA_ADJ - ROUND_K[14]) >>> 0);
  expandSchedule(words, 31);
  const working = rounds(STATE0, words, 14);
  return INITIAL.map((x, i) => (x + working[i]) >>> 0);
}

function shaDigest(data) {
  const length = 57 + data.length;
  const padLen = ((55 - length) % 64 + 64) % 64;
  const tail = [];
  for (let i = 7; i < data.length; i++) tail.push(data[i]);
  tail.push(0x80);
  for (let i = 0; i < padLen; i++) tail.push(0);
  const bits = length * 8;
  const hi = Math.floor(bits / 0x100000000) >>> 0;
  const lo = bits >>> 0;
  tail.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
  tail.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
  let state = shaInit(Array.from(data.slice(0, 7)));
  for (let off = 0; off < tail.length; off += 64) {
    const words = [];
    for (let j = 0; j < 16; j++) {
      const p = off + j * 4;
      words.push(((tail[p] << 24) | (tail[p + 1] << 16) | (tail[p + 2] << 8) | tail[p + 3]) >>> 0);
    }
    expandSchedule(words, 16);
    const working = rounds(state, words, 0);
    state = state.map((x, i) => (x + working[i]) >>> 0);
  }
  return state;
}

function wordsLe4Even(data) {
  const padded = data.slice();
  while (padded.length % 4 !== 0) padded.push(0);
  const words = [];
  for (let i = 0; i < padded.length; i += 4) {
    words.push((padded[i] | (padded[i + 1] << 8) | (padded[i + 2] << 16) | (padded[i + 3] << 24)) >>> 0);
  }
  if (words.length % 2) words.push(0);
  return words;
}

function cs64Digest(data, digestWords) {
  const bswap = (w) => (((w >>> 24) | ((w >>> 8) & 0xff00) | ((w << 8) & 0xff0000) | (w << 24)) >>> 0);
  let keyA = (bswap(digestWords[0]) | 1) >>> 0;
  let keyB = (bswap(digestWords[1]) | 1) >>> 0;
  const factors = [mul(keyA, CS64_FACTOR), mul(keyB, CS64_FACTOR)];
  const terms = [];
  const offsets = [];
  for (let i = 0; i < CS64_COEF.length; i++) {
    terms.push(mul(CS64_COEF[i][0], factors[i % 2]));
    offsets.push(CS64_COEF[i][1] >>> 0);
  }
  const words = wordsLe4Even([0, ...data]);
  for (let i = 0; i < words.length; i++) {
    const word = words[i] >>> 0;
    let term = mul(word, i % 2 === 0 ? keyA : keyB);
    let offset = mul(rol16(word), i % 2 === 0 ? 0xEF0569FB : 0xC31713DB);
    if (i === 0) {
      term = (term + mul(CS64_ADJ0, factors[0])) >>> 0;
      offset = (offset + CS64_ADJ1) >>> 0;
    }
    terms.push(term >>> 0);
    offsets.push(offset >>> 0);
  }
  let swapAcc = 0, swapLast = 0, state = 0, acc = 0;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i], y = terms[i + 1];
    let t = rol16((offsets[i] + x) >>> 0);
    let q = mul(t, 0x76F50F34);
    swapAcc = (swapAcc + ((mul(rol16(q), 0xC3EFEA97) + q) >>> 0)) >>> 0;
    t = rol16((offsets[i + 1] + y) >>> 0);
    q = mul(t, 0x1881CE3C);
    swapLast = (mul(rol16(q), 0x35BD1EC9) + q) >>> 0;
    swapAcc = (swapAcc + swapLast) >>> 0;

    state = (mul(state, keyA) + x) >>> 0;
    state = mul(rol16(state), 0xCF98B111);
    state = mul(rol16(state), 0x87085B9F);
    state = mul(rol16(state), 0x12CEB96D);
    state = mul(rol16(state), 0x257E1D83);
    acc = (acc + state) >>> 0;
    let t2 = (mul(state, keyB) + y) >>> 0;
    t2 = mul(rol16(t2), 0xA27416F5);
    t2 = mul(rol16(t2), 0xD38396FF);
    state = mul(rol16(mul(rol16(t2), 0x7C932B89)), 0xBFA49F69);
    acc = (acc + state) >>> 0;
  }
  return [(swapLast ^ state) >>> 0, (swapAcc ^ acc) >>> 0];
}

export function secMsGecV2(unixTimestamp = Date.now() / 1000) {
  let ticks = Math.floor(unixTimestamp) + WIN_EPOCH;
  ticks -= ticks % 300;
  ticks = (ticks * 1e9) / 100;
  const ascii = Array.from(String(Math.round(ticks)) + TRUSTED_CLIENT_TOKEN, (c) => c.charCodeAt(0));
  const digest = shaDigest(ascii);
  const [w0, w1] = cs64Digest(ascii, digest);
  const bswap32 = (w) => (((w >>> 24) | ((w >>> 8) & 0xff00) | ((w << 8) & 0xff0000) | (w << 24)) >>> 0);
  const cs64 = [w0, w1].map((w) => bswap32(w).toString(16).toUpperCase().padStart(8, '0')).join('');
  const sha = digest.map((w) => (w >>> 0).toString(16).toUpperCase().padStart(8, '0')).join('');
  return cs64 + '-' + sha;
}

export const EDGE_DRM_VERSION = '2-143.0.3650.75';
export const EDGE_CLIENT_TOKEN = TRUSTED_CLIENT_TOKEN;
