import { NextResponse } from 'next/server';
import { generateScript } from '@/lib/providers';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { idea, type, length } = await req.json();
    if (!idea || String(idea).trim().length < 3) {
      return NextResponse.json({ error: 'اكتب فكرة الفيديو الأول' }, { status: 400 });
    }
    const script = await generateScript({ idea: String(idea).trim(), type, length });
    return NextResponse.json(script);
  } catch (e: any) {
    return NextResponse.json({ error: 'مقدرتش أكتب السكريبت: ' + (e?.message || 'خطأ') }, { status: 500 });
  }
}
