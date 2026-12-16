const TYPE_LABEL = { story: 'قصة', comedy: 'كوميدي', educational: 'تعليمي', horror: 'رعب', romantic: 'رومانسي', motivational: 'تحفيزي' };

export function targetSeconds(length) {
  if (length === '3m') return 180;
  if (length === '60') return 60;
  return 30;
}

function sceneCount(seconds) {
  if (seconds >= 180) return 8;
  if (seconds >= 60) return 5;
  return 4;
}

export function scriptPrompt({ idea, type, length }) {
  const seconds = targetSeconds(length);
  const n = sceneCount(seconds);
  const system = [
    'أنت كاتب سكريبتات مصري محترف لڤيديوهات السوشيال ميديا (ريلز، تيك توك، يوتيوب).',
    'تكتب بالعامية المصرية القاهرية الحقيقية زي ما الناس بتتكلم في الشارع، مش بالفصحى.',
    'ردّك لازم يكون JSON صحيح بس، من غير أي كلام قبله أو بعده، بالشكل ده بالظبط:',
    '{"title":"عنوان الفيديو","character":{"name":"اسم الشخصية","look":"ENGLISH detailed fixed look: age, face shape, skin tone, hair, exact clothes, any mark"},"scenes":[{"title":"عنوان المشهد","voiceover":"النص اللي هيتقال بصوت عالي بالعامية المصرية","imagePrompt":"ENGLISH description of the place, action and mood only"}]}',
    `عدد المشاهد: ${n} بالظبط.`,
    `طول الفيديو المطلوب حوالي ${seconds} ثانية (تقريبًا ${Math.round(seconds * 2.2)} كلمة).`,
    'الـ voiceover بالعامية المصرية وبالحروف العربية بس.',
    'الـ imagePrompt بالإنجليزي: المكان والحركة والمزاج بس، من غير كلام عن شكل الشخصية.',
  ].join('\n');
  return { system, prompt: `فكرة الفيديو: ${idea}\nالنوع: ${TYPE_LABEL[type] || type}\nالمدة: ${seconds} ثانية\nاكتب السكريبت دلوقتي كـ JSON بس.`, n, seconds };
}

export function balanceJson(raw) {
  let depth = 0, inString = false, escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '{' || ch === '[') depth++;
    if (ch === '}' || ch === ']') depth--;
  }
  let out = raw;
  if (inString) out += '"';
  out = out.replace(/,\s*$/, '');
  while (depth > 0) { out += '}'; depth--; }
  return out;
}

export function extractJson(text) {
  let cleaned = String(text).replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  if (start === -1) throw new Error('no json');
  cleaned = cleaned.slice(start);
  const end = cleaned.lastIndexOf('}');
  const candidates = [];
  if (end !== -1) candidates.push(cleaned.slice(0, end + 1));
  candidates.push(cleaned, balanceJson(cleaned));
  for (const candidate of candidates) {
    for (const variant of [candidate, candidate.replace(/,\s*([}\]])/g, '$1')]) {
      try { return JSON.parse(variant); } catch {}
    }
  }
  const scenes = [];
  const re = /\{[^{}]*"voiceover"[^{}]*\}/g;
  let m;
  while ((m = re.exec(cleaned))) { try { scenes.push(JSON.parse(m[0])); } catch {} }
  if (scenes.length) return { scenes };
  throw new Error('unparseable json');
}

export function localScript({ idea, type, length }) {
  const seconds = targetSeconds(length);
  const n = sceneCount(seconds);
  const themes = {
    story: ['في يوم من الأيام', 'وبعدها حصل حاجة غريبة', 'والحكاية كبرت', 'وآخرتها كانت مفاجأة'],
    comedy: ['الموقف بدأ عادي', 'وبعدين دخلت اللخبطة', 'والناس كلها بقت تضحك', 'وآخرتها كانت كارثة'],
    educational: ['تعالى أقولك حاجة', 'وأول حاجة لازم تعرفها', 'وتاني حاجة مهمة أوي', 'وكده تكون فهمت'],
    horror: ['كانت ليلة هادية أوي', 'وبعدين سمعت صوت', 'والنور قطع', 'وآخر حاجة شفتها كانت'],
    romantic: ['قابلتها صدفة', 'والكلام بينا كبر', 'والقلب اتحرك', 'وآخرتها كانت أحلى'],
    motivational: ['اسمع الكلام ده كويس', 'أول خطوة هي الأصعب', 'وانت أقوى مما تتخيل', 'وابدأ دلوقتي مش بكرة'],
  };
  const lines = themes[type] || themes.story;
  const scenes = Array.from({ length: n }, (_, i) => ({
    title: `مشهد ${i + 1}`,
    voiceover: `${lines[i % lines.length]} — ${idea}. خلي بالك من النقطة دي وهتلاقي فرق كبير في النتيجة لو مشيت عليها صح.`,
    imagePrompt: `cinematic scene, Egyptian street, ${idea}, scene ${i + 1}, warm dramatic lighting`,
  }));
  return {
    title: idea.slice(0, 60),
    character: { name: 'البطل', look: 'Egyptian man, early 30s, short black hair, trimmed beard, white shirt, brown apron' },
    scenes,
  };
}

export const STYLE = {
  realistic: 'photorealistic, natural skin texture, 35mm photo, sharp focus',
  cartoon: '2d cartoon illustration, bold clean outlines, flat vibrant colors',
  cinematic: 'cinematic film still, anamorphic lens, dramatic rim lighting, film grain',
  anime: 'anime style, cel shaded, detailed background, expressive eyes',
};

export const VOICES = {
  male: 'ar-EG-ShakirNeural',
  female: 'ar-EG-SalmaNeural',
  child: 'ar-EG-SalmaNeural',
  narrator: 'ar-SA-HamedNeural',
};

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}

// deploy marker 2026-12-16T21:20:23Z
