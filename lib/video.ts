'use client';

let ffmpeg: any = null;

async function fetchFile(file: Blob | string): Promise<Uint8Array> {
  if (typeof file === 'string') {
    const res = await fetch(file);
    return new Uint8Array(await res.arrayBuffer());
  }
  return new Uint8Array(await file.arrayBuffer());
}

export const ASPECTS: Record<string, { w: number; h: number; label: string }> = {
  '9:16': { w: 720, h: 1280, label: 'ريلز / تيك توك' },
  '16:9': { w: 1280, h: 720, label: 'يوتيوب' },
  '1:1': { w: 720, h: 720, label: 'مربع' },
};

async function getFFmpeg(onLog?: (m: string) => void) {
  if (ffmpeg) return ffmpeg;
  const modulePath = '/ffmpeg/esm/index.js';
  const mod: any = await import(/* webpackIgnore: true */ modulePath);
  const instance = new mod.FFmpeg();
  instance.on('log', ({ message }: { message: string }) => onLog?.(message));
  await instance.load({
    coreURL: '/ffmpeg/esm/ffmpeg-core.js',
    wasmURL: '/ffmpeg/esm/ffmpeg-core.wasm',
    classWorkerURL: '/ffmpeg/esm/worker.js',
  });
  ffmpeg = instance;
  return instance;
}

export function splitSubtitleChunks(text: string): string[] {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= 46) return [clean];
  const words = clean.split(' ');
  const chunks: string[] = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > 40 && line) { chunks.push(line.trim()); line = word; }
    else line = (line + ' ' + word).trim();
  }
  if (line) chunks.push(line.trim());
  const merged: string[] = [];
  for (let i = 0; i < chunks.length; i += 2) merged.push([chunks[i], chunks[i + 1]].filter(Boolean).join(' '));
  return merged;
}

async function renderStill(imageDataUrl: string, subtitle: string | null, w: number, h: number): Promise<Blob> {
  const img = new Image();
  img.src = imageDataUrl;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const scale = Math.max(w / img.width, h / img.height);
  const dw = img.width * scale, dh = img.height * scale;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  const grad = ctx.createLinearGradient(0, h * 0.55, 0, h);
  grad.addColorStop(0, 'rgba(4,2,12,0)');
  grad.addColorStop(1, 'rgba(4,2,12,0.82)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, h * 0.55, w, h * 0.45);
  if (subtitle) {
    const fontSize = Math.round(w * 0.062);
    ctx.font = `700 ${fontSize}px Cairo, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    const maxWidth = w * 0.86;
    const words = subtitle.split(' ');
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const test = (line + ' ' + word).trim();
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; }
      else line = test;
    }
    if (line) lines.push(line);
    const lineHeight = fontSize * 1.35;
    const totalHeight = lines.length * lineHeight;
    const startY = h - h * 0.1 - totalHeight / 2;
    lines.forEach((text, index) => {
      const y = startY + index * lineHeight;
      const width = ctx.measureText(text).width;
      const padX = fontSize * 0.35;
      const boxH = lineHeight * 0.94;
      ctx.fillStyle = 'rgba(6,3,16,0.62)';
      ctx.beginPath();
      ctx.roundRect(w / 2 - width / 2 - padX, y - boxH / 2, width + padX * 2, boxH, fontSize * 0.35);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 8;
      ctx.fillText(text, w / 2, y);
      ctx.shadowBlur = 0;
    });
  }
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.92));
}

export type AssemblyScene = { image: string; voiceover: string; audio: Blob; duration: number };

export async function assembleVideoWithFFmpeg(opts: {
  scenes: AssemblyScene[]; aspect: string; subtitles: boolean; music: string;
  onProgress?: (ratio: number, stage: string) => void; onLog?: (m: string) => void;
}): Promise<Blob> {
  const { w, h } = ASPECTS[opts.aspect] || ASPECTS['9:16'];
  const ff = await getFFmpeg(opts.onLog);
  opts.onProgress?.(0.02, 'بجهز الأدوات');
  const inputs: string[] = [];
  const videoChains: string[] = [];
  const audioChains: string[] = [];
  const files: string[] = [];
  let index = 0;
  const totalDuration = opts.scenes.reduce((sum, s) => sum + Math.max(1.2, s.duration + 0.25), 0);

  for (let i = 0; i < opts.scenes.length; i++) {
    const scene = opts.scenes[i];
    const duration = Math.max(1.2, scene.duration + 0.25);
    const chunks = opts.subtitles ? splitSubtitleChunks(scene.voiceover) : [null];
    const totalChars = chunks.filter(Boolean).reduce((sum, c) => sum + (c as string).length, 0) || 1;
    for (let c = 0; c < chunks.length; c++) {
      const chunk = chunks[c];
      const segDuration = chunks.length === 1 ? duration : Math.max(1.0, ((chunk as string).length / totalChars) * duration);
      const still = await renderStill(scene.image, chunk, w, h);
      const name = `seg_${i}_${c}.jpg`;
      await ff.writeFile(name, await fetchFile(still));
      files.push(name);
      inputs.push('-loop', '1', '-t', segDuration.toFixed(3), '-i', name);
      const idx = index++;
      const frames = Math.max(2, Math.round(segDuration * 24));
      videoChains.push(
        `[${idx}:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=30,` +
        `zoompan=z='min(1+0.0009*on,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${w}x${h}:fps=24,` +
        `trim=duration=${segDuration.toFixed(3)},setpts=PTS-STARTPTS[v${idx}]`
      );
    }
    const audioName = `aud_${i}.mp3`;
    await ff.writeFile(audioName, await fetchFile(scene.audio));
    files.push(audioName);
    inputs.push('-i', audioName);
    const aIdx = index++;
    audioChains.push(`[${aIdx}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS[a${aIdx}]`);
  }

  const videoLabels = videoChains.map((_, i) => `[v${i}]`).join('');
  const audioLabels = audioChains.map((_, i) => `[a${i}]`).join('');
  let musicChain = '';
  const useMusic = !!opts.music && opts.music !== 'none';
  if (useMusic) {
    inputs.push('-stream_loop', '-1', '-i', `/music/${opts.music}.mp3`);
    const mIdx = index++;
    musicChain = `;[${mIdx}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=0.16,atrim=0:${totalDuration.toFixed(3)},asetpts=PTS-STARTPTS[music]`;
  }

  const filter =
    videoChains.join(';') + ';' + audioChains.join(';') +
    `;${videoLabels}concat=n=${videoChains.length}:v=1:a=0[vout]` +
    `;${audioLabels}concat=n=${audioChains.length}:v=0:a=1[voice]` + musicChain +
    (useMusic
      ? ';[voice][music]amix=inputs=2:duration=first:dropout_transition=0,alimiter=limit=0.95[aout]'
      : ';[voice]alimiter=limit=0.95[aout]');

  opts.onProgress?.(0.08, 'بجمع الصور والصوت');
  ff.on('progress', ({ progress }: { progress: number }) => opts.onProgress?.(0.1 + Math.min(0.88, progress * 0.88), 'بصنع الفيديو'));
  await ff.exec([
    '-y', ...inputs,
    '-filter_complex', filter,
    '-map', '[vout]', '-map', '[aout]',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '26', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', 'out.mp4',
  ]);
  const data = await ff.readFile('out.mp4');
  const blob = new Blob([data as unknown as BlobPart], { type: 'video/mp4' });
  for (const name of files) { try { await ff.deleteFile(name); } catch {} }
  try { await ff.deleteFile('out.mp4'); } catch {}
  opts.onProgress?.(1, 'خلص');
  return blob;
}

export async function audioDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const d = isFinite(audio.duration) ? audio.duration : 3;
      URL.revokeObjectURL(url);
      resolve(d);
    };
    audio.onerror = () => { URL.revokeObjectURL(url); resolve(3); };
    audio.src = url;
  });
}

// ---------- Real-time canvas recorder (fast path, H.264 MP4) ----------

type Chunk = { text: string; start: number; end: number };

function subtitleTimeline(voiceover: string, start: number, duration: number): Chunk[] {
  const pieces = splitSubtitleChunks(voiceover);
  const totalChars = pieces.reduce((sum, p) => sum + p.length, 0) || 1;
  const chunks: Chunk[] = [];
  let cursor = start;
  for (const piece of pieces) {
    const span = (piece.length / totalChars) * duration;
    chunks.push({ text: piece, start: cursor, end: cursor + span });
    cursor += span;
  }
  return chunks;
}

function pickMimeType(): string {
  const candidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1',
    'video/mp4',
  ];
  for (const candidate of candidates) {
    try {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(candidate)) return candidate;
    } catch {}
  }
  return '';
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed'));
    img.src = src;
  });
}

export async function assembleVideo(opts: {
  scenes: AssemblyScene[]; aspect: string; subtitles: boolean; music: string;
  onProgress?: (ratio: number, stage: string) => void; onLog?: (m: string) => void;
}): Promise<Blob> {
  const mimeType = pickMimeType();
  if (!mimeType) {
    throw new Error('المتصفح ده مش بيدعم تسجيل الفيديو. جرّب Chrome أو Edge.');
  }
  const { w, h } = ASPECTS[opts.aspect] || ASPECTS['9:16'];
  const gap = 0.25;
  const plan = opts.scenes.map((scene) => {
    const duration = Math.max(1.2, scene.duration + gap);
    return { scene, duration };
  });
  const total = plan.reduce((sum, p) => sum + p.duration, 0);

  opts.onProgress?.(0.02, 'بجهز الصور');
  const images = await Promise.all(plan.map((p) => loadImage(p.scene.image)));

  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const destination = audioCtx.createMediaStreamDestination();

  opts.onProgress?.(0.05, 'بجهز الصوت');
  const decoded: AudioBuffer[] = [];
  for (const p of plan) {
    const buf = await p.scene.audio.arrayBuffer();
    decoded.push(await audioCtx.decodeAudioData(buf.slice(0)));
  }
  let musicBuffer: AudioBuffer | null = null;
  if (opts.music && opts.music !== 'none') {
    try {
      const res = await fetch(`/music/${opts.music}.mp3`);
      musicBuffer = await audioCtx.decodeAudioData(await res.arrayBuffer());
    } catch (e) {
      opts.onLog?.('music load failed: ' + String(e));
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const stream = canvas.captureStream(30);
  for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);

  const subtitles: Chunk[] = [];
  if (opts.subtitles) {
    let cursor = 0;
    for (const p of plan) {
      subtitles.push(...subtitleTimeline(p.scene.voiceover, cursor, p.duration));
      cursor += p.duration;
    }
  }

  const drawFrame = (t: number) => {
    let elapsed = 0;
    let index = 0;
    for (let i = 0; i < plan.length; i++) {
      if (t < elapsed + plan[i].duration) { index = i; break; }
      elapsed += plan[i].duration;
      index = i;
    }
    const p = plan[index];
    const local = Math.max(0, Math.min(1, (t - elapsed) / p.duration));
    const img = images[index];
    const zoom = 1.04 + 0.07 * local;
    const scale = Math.max(w / img.width, h / img.height) * zoom;
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);

    const grad = ctx.createLinearGradient(0, h * 0.52, 0, h);
    grad.addColorStop(0, 'rgba(4,2,12,0)');
    grad.addColorStop(1, 'rgba(4,2,12,0.86)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, h * 0.52, w, h * 0.48);

    if (opts.subtitles) {
      const active = subtitles.find((c) => t >= c.start && t < c.end);
      if (active) {
        const fontSize = Math.round(w * 0.062);
        ctx.font = `700 ${fontSize}px Cairo, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        const maxWidth = w * 0.86;
        const words = active.text.split(' ');
        const lines: string[] = [];
        let line = '';
        for (const word of words) {
          const test = (line + ' ' + word).trim();
          if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; }
          else line = test;
        }
        if (line) lines.push(line);
        const lineHeight = fontSize * 1.35;
        const startY = h - h * 0.1 - (lines.length * lineHeight) / 2;
        lines.forEach((text, i) => {
          const y = startY + i * lineHeight;
          const width = ctx.measureText(text).width;
          const padX = fontSize * 0.35;
          const boxH = lineHeight * 0.94;
          ctx.fillStyle = 'rgba(6,3,16,0.62)';
          ctx.beginPath();
          ctx.roundRect(w / 2 - width / 2 - padX, y - boxH / 2, width + padX * 2, boxH, fontSize * 0.35);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = 'rgba(0,0,0,0.55)';
          ctx.shadowBlur = 8;
          ctx.fillText(text, w / 2, y);
          ctx.shadowBlur = 0;
        });
      }
    }
  };

  drawFrame(0);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3500000, audioBitsPerSecond: 128000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });

  const voiceGain = audioCtx.createGain();
  voiceGain.gain.value = 1;
  voiceGain.connect(destination);
  const musicGain = audioCtx.createGain();
  musicGain.gain.value = 0.14;
  musicGain.connect(destination);

  await audioCtx.resume();
  const startAt = audioCtx.currentTime + 0.15;
  recorder.start(200);

  let cursor = 0;
  for (let i = 0; i < plan.length; i++) {
    const source = audioCtx.createBufferSource();
    source.buffer = decoded[i];
    source.connect(voiceGain);
    source.start(startAt + cursor);
    cursor += plan[i].duration;
  }
  if (musicBuffer) {
    const musicSource = audioCtx.createBufferSource();
    musicSource.buffer = musicBuffer;
    musicSource.loop = true;
    musicSource.connect(musicGain);
    musicSource.start(startAt);
    musicSource.stop(startAt + total + 0.2);
  }

  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = audioCtx.currentTime - startAt;
      if (t >= total) {
        drawFrame(total - 0.001);
        resolve();
        return;
      }
      if (t >= 0) {
        drawFrame(t);
        opts.onProgress?.(0.1 + (t / total) * 0.85, 'بسجل الفيديو');
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  await new Promise((r) => setTimeout(r, 250));
  recorder.stop();
  await stopped;
  for (const track of stream.getTracks()) track.stop();
  await audioCtx.close();
  opts.onProgress?.(1, 'خلص');
  return new Blob(chunks, { type: 'video/mp4' });
}
