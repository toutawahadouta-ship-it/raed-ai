import { NextResponse } from 'next/server';
import { imageFromPrompt, imageFromReference } from '@/lib/providers';

export const runtime = 'nodejs';
export const maxDuration = 120;

const STYLE: Record<string, string> = {
  realistic: 'photorealistic, natural skin texture, 35mm photo, sharp focus',
  cartoon: '2d cartoon illustration, bold clean outlines, flat vibrant colors',
  cinematic: 'cinematic film still, anamorphic lens, dramatic rim lighting, film grain',
  anime: 'anime style, cel shaded, detailed background, expressive eyes',
};

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const style = STYLE[body.style] || STYLE.cinematic;
    if (body.mode === 'character') {
      const prompt = [
        'Character reference portrait, one person only, upper body, facing camera, plain dark background,',
        body.character || '',
        'sharp detail on the face, ' + style,
      ].join(' ');
      const image = await imageFromPrompt(prompt);
      return NextResponse.json({ image });
    }
    const scenePrompt = [
      'Keep the exact same person as the reference image: identical face, identical hair, identical skin tone, identical clothes.',
      'Scene: ' + (body.scenePrompt || ''),
      'cinematic composition, ' + style,
    ].join(' ');
    let image: string;
    try {
      if (!body.reference) throw new Error('no reference');
      image = await imageFromReference(scenePrompt, body.reference);
    } catch (e: any) {
      console.warn('[image] reference path failed, falling back:', e?.message);
      image = await imageFromPrompt([body.scenePrompt || '', 'consistent character:', body.character || '', style].join(' '));
    }
    return NextResponse.json({ image });
  } catch (e: any) {
    return NextResponse.json({ error: 'مقدرتش أعمل الصورة: ' + (e?.message || 'خطأ') }, { status: 500 });
  }
}
