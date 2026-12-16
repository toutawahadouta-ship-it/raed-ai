'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getProject, newId, saveProject, type Project, type Scene } from '@/lib/db';
import { ASPECTS, assembleVideo, audioDuration } from '@/lib/video';

const TYPES = [['story','قصة'],['comedy','كوميدي'],['educational','تعليمي'],['horror','رعب'],['romantic','رومانسي'],['motivational','تحفيزي']];
const LENGTHS = [['30','٣٠ ثانية'],['60','دقيقة'],['3m','٣ دقايق']];
const VOICES = [['male','راجل مصري'],['female','ست مصرية'],['child','طفل'],['narrator','راوي']];
const STYLES = [['realistic','واقعي'],['cartoon','كرتون'],['cinematic','سينمائي'],['anime','أنمي']];
const MUSIC = [['none','بدون موسيقى'],['calm','هادية'],['epic','ملحمية'],['happy','مرحة'],['sad','حزينة']];

const emptyProject = (): Project => ({
  id: newId(), createdAt: Date.now(), updatedAt: Date.now(), idea: '', type: 'story', length: '30',
  title: '', character: { name: '', look: '' }, style: 'cinematic', voice: 'male', rate: 0, pitch: 0,
  aspect: '9:16', subtitles: true, music: 'calm', scenes: [],
});

function StepHeader({ n, title, hint }: { n: string; title: string; hint: string }) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 text-sm font-black text-white">{n}</span>
      <div>
        <h2 className="text-lg font-bold text-white">{title}</h2>
        <p className="text-xs text-violet-200/60">{hint}</p>
      </div>
    </div>
  );
}

export default function Studio() {
  const [project, setProject] = useState<Project>(emptyProject);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imageProgress, setImageProgress] = useState('');
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoStage, setVideoStage] = useState('');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [engine, setEngine] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const update = useCallback((patch: Partial<Project>) => setProject((prev) => ({ ...prev, ...patch })), []);

  const [ready, setReady] = useState(false);
  useEffect(() => {
    const openId = new URLSearchParams(window.location.search).get('open');
    if (!openId) { setReady(true); return; }
    getProject(openId).then((found) => { if (found) setProject(found); setReady(true); });
  }, []);
  useEffect(() => {
    if (!ready) return;
    if (!project.scenes.length && !project.idea && !project.characterImage) return;
    saveProject(project).catch(() => {});
  }, [project, ready]);

  useEffect(() => {
    fetch('https://raed-tts.onrender.com/', { mode: 'cors' }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!project.video) { setVideoUrl(null); return; }
    const url = URL.createObjectURL(project.video);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [project.video]);

  const scenes = project.scenes;

  function updateScene(index: number, patch: Partial<Scene>) {
    setProject((prev) => {
      const next = prev.scenes.slice();
      next[index] = { ...next[index], ...patch };
      return { ...prev, scenes: next };
    });
  }

  async function generateScript() {
    if (!project.idea.trim()) { setError('اكتب فكرة الفيديو الأول'); return; }
    setBusy('script'); setError(null); setNotice(null);
    try {
      const res = await fetch('/api/script', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idea: project.idea, type: project.type, length: project.length }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل توليد السكريبت');
      const list: Scene[] = data.scenes.map((s: any, i: number) => ({
        id: `s${i}_${Math.random().toString(36).slice(2, 7)}`,
        title: s.title, voiceover: s.voiceover, imagePrompt: s.imagePrompt,
      }));
      update({ title: data.title || project.idea.slice(0, 40), character: data.character, scenes: list, characterImage: undefined, video: undefined });
      setNotice('السكريبت جاهز، عدّله وبعدها روح للصوت');
    } catch (e: any) { setError(e.message); } finally { setBusy(null); }
  }

  async function playVoice() {
    if (!scenes.length) { setError('مفيش كلام يتقال، اكتب السكريبت الأول'); return; }
    setBusy('voice'); setError(null);
    try {
      const res = await fetch('/api/tts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: scenes[0].voiceover, voice: project.voice, rate: project.rate, pitch: project.pitch }),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'الصوت مش راضي يطلع'); }
      setEngine(res.headers.get('X-TTS-Engine') || '');
      const blob = await res.blob();
      if (audioRef.current) { audioRef.current.src = URL.createObjectURL(blob); await audioRef.current.play(); }
      updateScene(0, { audio: blob, audioDuration: await audioDuration(blob) });
    } catch (e: any) { setError(e.message); } finally { setBusy(null); }
  }

  async function generateImages() {
    if (!scenes.length) { setError('اكتب السكريبت الأول'); return; }
    setBusy('images'); setError(null); setImageProgress('بجهز شكل الشخصية');
    try {
      let reference = project.characterImage;
      if (!reference) {
        const res = await fetch('/api/image', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'character', style: project.style, character: `${project.character?.name || ''} ${project.character?.look || ''}`.trim() }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'فشل توليد الشخصية');
        reference = data.image;
        update({ characterImage: reference });
      }
      const next = scenes.slice();
      for (let i = 0; i < next.length; i++) {
        if (next[i].image) continue;
        setImageProgress(`بصمم مشهد ${i + 1} من ${next.length}`);
        const res = await fetch('/api/image', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'scene', style: project.style, scenePrompt: next[i].imagePrompt,
            character: `${project.character?.name || ''} ${project.character?.look || ''}`.trim(), reference,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'فشل توليد الصورة');
        next[i] = { ...next[i], image: data.image };
        setProject((prev) => ({ ...prev, scenes: next.slice() }));
      }
      setNotice('الصور جاهزة، نفس الشخصية في كل مشهد');
    } catch (e: any) { setError(e.message); } finally { setBusy(null); setImageProgress(''); }
  }

  async function produceVideo() {
    if (!scenes.length) { setError('اكتب السكريبت الأول'); return; }
    if (scenes.some((s) => !s.image)) { setError('لازم تعمل صور المشاهد الأول'); return; }
    setBusy('video'); setError(null); setVideoProgress(0); setVideoStage('بسجل الأصوات');
    try {
      const next = scenes.slice();
      for (let i = 0; i < next.length; i++) {
        setVideoStage(`بسجل صوت مشهد ${i + 1} من ${next.length}`);
        if (i > 0) await new Promise((r) => setTimeout(r, 1500));
        let res: Response | null = null;
        let lastError = '';
        for (let attempt = 0; attempt < 3 && !res; attempt++) {
          if (attempt > 0) await new Promise((r) => setTimeout(r, attempt * 3000));
          const r = await fetch('/api/tts', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: next[i].voiceover, voice: project.voice, rate: project.rate, pitch: project.pitch }),
          });
          if (r.ok) { res = r; break; }
          lastError = (await r.json().catch(() => ({}))).error || 'الصوت مش راضي يطلع';
        }
        if (!res) throw new Error(`المشهد ${i + 1}: ${lastError}`);
        const blob = await res.blob();
        next[i] = { ...next[i], audio: blob, audioDuration: await audioDuration(blob) };
        setProject((prev) => ({ ...prev, scenes: next.slice() }));
        setVideoProgress(((i + 1) / (next.length + 2)) * 0.25);
      }
      const blob = await assembleVideo({
        scenes: next.map((s) => ({ image: s.image!, voiceover: s.voiceover, audio: s.audio!, duration: s.audioDuration || 3 })),
        aspect: project.aspect, subtitles: project.subtitles, music: project.music,
        onProgress: (ratio, stage) => { setVideoProgress(0.25 + ratio * 0.75); setVideoStage(stage); },
      });
      update({ video: blob, videoSize: blob.size, scenes: next });
      setNotice('الفيديو جاهز، تقدر تنزله');
    } catch (e: any) { setError(e.message); } finally { setBusy(null); setVideoStage(''); }
  }

  function downloadVideo() {
    if (!project.video) return;
    const url = URL.createObjectURL(project.video);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(project.title || 'raed-ai').replace(/[\\/:*?"<>|]/g, '-')}.mp4`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function copyScript() {
    const text = [project.title, ...scenes.map((s, i) => `\nمشهد ${i + 1}: ${s.title}\n${s.voiceover}`)].join('\n');
    try { await navigator.clipboard.writeText(text); setNotice('السكريبت اتنسخ'); }
    catch { setError('المتصفح منع النسخ'); }
  }

  function startNew() {
    if (project.scenes.length && !confirm('هتبدأ مشروع جديد؟ الحالي محفوظ في فيديوهاتي.')) return;
    setProject(emptyProject()); setNotice(null); setError(null);
  }

  return (
    <main className="mx-auto max-w-5xl px-4 pb-24 pt-8">
      <header className="mb-10 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
            <span className="bg-gradient-to-l from-violet-400 to-blue-400 bg-clip-text text-transparent">Raed AI</span>
          </h1>
          <p className="mt-2 text-sm text-violet-200/70">استوديو فيديو مجاني بالكامل — من غير تسجيل ولا اشتراك</p>
        </div>
        <nav className="flex items-center gap-2 text-sm">
          <Link href="/videos" className="btn-ghost">فيديوهاتي</Link>
          <button onClick={startNew} className="btn-ghost">مشروع جديد</button>
        </nav>
      </header>

      {(error || notice) && (
        <div className={`mb-6 rounded-2xl border px-4 py-3 text-sm ${error ? 'border-red-400/40 bg-red-500/10 text-red-200' : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'}`}>
          {error || notice}
        </div>
      )}

      <section className="panel mb-6 p-6">
        <StepHeader n="١" title="السكريبت" hint="اكتب فكرتك واختار النوع والطول" />
        <textarea value={project.idea} onChange={(e) => update({ idea: e.target.value })} rows={3}
          placeholder="مثال: حكاية عن واحد مصري قرر يفتح كشك قهوة في وسط البلد وأول يوم ليه" />
        <div className="mt-4 flex flex-wrap gap-2">
          {TYPES.map(([id, label]) => (
            <button key={id} className="chip" data-on={project.type === id} onClick={() => update({ type: id })}>{label}</button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {LENGTHS.map(([id, label]) => (
            <button key={id} className="chip" data-on={project.length === id} onClick={() => update({ length: id })}>{label}</button>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button className="btn-primary" disabled={busy === 'script'} onClick={generateScript}>
            {busy === 'script' ? 'بكتب...' : 'اكتب السكريبت'}
          </button>
          {scenes.length > 0 && <button className="btn-ghost" onClick={copyScript}>انسخ السكريبت</button>}
        </div>
        {scenes.length > 0 && (
          <div className="mt-6 space-y-4">
            {scenes.map((scene, index) => (
              <div key={scene.id} className="rounded-2xl border border-violet-400/15 bg-black/25 p-4">
                <div className="mb-2 flex items-center gap-2">
                  <span className="rounded-lg bg-violet-500/20 px-2 py-0.5 text-xs text-violet-200">مشهد {index + 1}</span>
                  <input type="text" className="!border-0 !bg-transparent !p-0 text-sm font-bold text-violet-100"
                    value={scene.title} onChange={(e) => updateScene(index, { title: e.target.value })} />
                </div>
                <textarea rows={2} value={scene.voiceover} onChange={(e) => updateScene(index, { voiceover: e.target.value })} placeholder="الكلام اللي هيتقال" />
                <input type="text" className="mt-2 text-xs" value={scene.imagePrompt}
                  onChange={(e) => updateScene(index, { imagePrompt: e.target.value })} placeholder="وصف الصورة" />
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel mb-6 p-6">
        <StepHeader n="٢" title="الصوت" hint="اختار الصوت وجرب تسمعه" />
        <div className="flex flex-wrap gap-2">
          {VOICES.map(([id, label]) => (
            <button key={id} className="chip" data-on={project.voice === id} onClick={() => update({ voice: id })}>{label}</button>
          ))}
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm text-violet-200/80">السرعة: {project.rate > 0 ? '+' : ''}{project.rate}%
            <input type="range" min={-30} max={50} value={project.rate} onChange={(e) => update({ rate: Number(e.target.value) })} className="mt-2 w-full" />
          </label>
          <label className="text-sm text-violet-200/80">النبرة: {project.pitch > 0 ? '+' : ''}{project.pitch}Hz
            <input type="range" min={-30} max={40} value={project.pitch} onChange={(e) => update({ pitch: Number(e.target.value) })} className="mt-2 w-full" />
          </label>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button className="btn-primary" disabled={busy === 'voice'} onClick={playVoice}>
            {busy === 'voice' ? 'بجهز الصوت...' : 'اسمع الصوت'}
          </button>
          {engine && <span className="text-xs text-violet-300/60">المحرك: {engine}</span>}
        </div>
        <audio ref={audioRef} controls className="mt-4 w-full" />
      </section>

      <section className="panel mb-6 p-6">
        <StepHeader n="٣" title="الصور والشخصية" hint="نفس الشخصية ونفس الوش في كل مشهد" />
        <div className="flex flex-wrap gap-2">
          {STYLES.map(([id, label]) => (
            <button key={id} className="chip" data-on={project.style === id}
              onClick={() => update({ style: id, characterImage: undefined, scenes: scenes.map((x) => ({ ...x, image: undefined })) })}>{label}</button>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button className="btn-primary" disabled={busy === 'images' || !scenes.length} onClick={generateImages}>
            {busy === 'images' ? 'بصور...' : 'اعمل صور المشاهد'}
          </button>
          {imageProgress && <span className="text-sm text-violet-200/70">{imageProgress}</span>}
        </div>
        {(project.characterImage || scenes.some((s) => s.image)) && (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {project.characterImage && (
              <figure className="overflow-hidden rounded-2xl border border-violet-400/30">
                <img src={project.characterImage} alt="الشخصية" className="aspect-square w-full object-cover" />
                <figcaption className="bg-black/40 px-2 py-1 text-center text-xs text-violet-200">شكل الشخصية الثابت</figcaption>
              </figure>
            )}
            {scenes.map((scene, i) => (
              <figure key={scene.id} className="overflow-hidden rounded-2xl border border-white/10">
                {scene.image ? <img src={scene.image} alt={scene.title} className="aspect-square w-full object-cover" />
                  : <div className="skeleton aspect-square w-full" />}
                <figcaption className="flex items-center justify-between bg-black/40 px-2 py-1 text-xs text-violet-200">
                  <span>مشهد {i + 1}</span>
                  {scene.image && <button className="text-violet-300 hover:text-white" onClick={() => updateScene(i, { image: undefined })}>غيّرها</button>}
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>

      <section className="panel mb-6 p-6">
        <StepHeader n="٤" title="المونتاج" hint="ركّب الصوت والصور والترجمة في فيديو MP4" />
        <div className="flex flex-wrap gap-2">
          {Object.entries(ASPECTS).map(([id, cfg]) => (
            <button key={id} className="chip" data-on={project.aspect === id} onClick={() => update({ aspect: id })}>{id} — {cfg.label}</button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="chip" data-on={project.subtitles} onClick={() => update({ subtitles: !project.subtitles })}>
            الترجمة {project.subtitles ? 'مفعّلة' : 'مقفولة'}
          </button>
          {MUSIC.map(([id, label]) => (
            <button key={id} className="chip" data-on={project.music === id} onClick={() => update({ music: id })}>{label}</button>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button className="btn-primary" disabled={busy === 'video'} onClick={produceVideo}>
            {busy === 'video' ? 'بشتغل...' : 'انتج الفيديو'}
          </button>
          {videoUrl && <button className="btn-ghost" onClick={downloadVideo}>نزّل الفيديو</button>}
        </div>
        {busy === 'video' && (
          <div className="mt-4">
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-gradient-to-l from-violet-500 to-blue-500 transition-all" style={{ width: `${Math.round(videoProgress * 100)}%` }} />
            </div>
            <p className="mt-2 text-xs text-violet-200/70">{videoStage} — {Math.round(videoProgress * 100)}%</p>
          </div>
        )}
        {videoUrl && <video src={videoUrl} controls className="mt-5 w-full rounded-2xl border border-violet-400/20" />}
      </section>

      <p className="text-center text-xs text-violet-300/40">كل حاجة بتتحفظ في المتصفح بتاعك. مفيش حساب، مفيش سيرفر بيحفظ فيديوهاتك.</p>
    </main>
  );
}
