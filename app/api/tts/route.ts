import { NextResponse } from 'next/server';
import { synthesize } from '@/lib/edgetts';
import { edgeVoice, googleTts } from '@/lib/providers';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { text, voice, rate = 0, pitch = 0 } = await req.json();
    const clean = String(text || '').trim();
    if (!clean) return NextResponse.json({ error: 'مفيش كلام يتقال' }, { status: 400 });
    const voiceName = edgeVoice(voice);
    const edgeRate = Math.max(-40, Math.min(60, Number(rate) || 0));
    const edgePitch = voice === 'child' ? 45 : voice === 'narrator' ? -12 : Number(pitch) || 0;
    try {
      const audio = await synthesize({ text: clean.slice(0, 900), voice: voiceName, rate: edgeRate, pitch: edgePitch });
      return new NextResponse(new Uint8Array(audio), {
        headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-TTS-Engine': 'neural-' + voiceName },
      });
    } catch (e: any) {
      console.warn('[tts] neural failed, using google:', e?.message);
      const audio = await googleTts(clean.slice(0, 900));
      return new NextResponse(new Uint8Array(audio), {
        headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-TTS-Engine': 'google' },
      });
    }
  } catch (e: any) {
    return NextResponse.json({ error: 'الصوت مش راضي يطلع: ' + (e?.message || 'خطأ') }, { status: 500 });
  }
}
