const CF_ACCOUNT = process.env.CF_ACCOUNT_ID || '';
const CF_TOKEN = process.env.CF_API_TOKEN || '';
const CF_BASE = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT}/ai/run/`;

const TYPE_LABEL = {
  story: 'قصة', comedy: 'كوميدي', educational: 'تعليمي', horror: 'رعب', romantic: 'رومانسي', motivational: 'تحفيزي',
};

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

async function cfRun(model, body, contentType = 'application/json') {
  const res = await fetch(CF_BASE + model, {
    method: 'POST',
    headers: { Authorization: `Bearer ${CF_TOKEN}`, 'Content-Type': contentType },
    body: contentType === 'application/json' ? JSON.stringify(body) : body,
  });
  if (!res.ok) throw new Error(`cloudflare ${model} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

async function cfChat(messages, maxTokens = 2600) {
  const data = await cfRun('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
    messages, max_tokens: maxTokens, temperature: 0.8,
  });
  const text = data?.result?.response;
  if (!text) throw new Error('cloudflare empty response');
  return text;
}

async function pollinationsChat(prompt, system) {
  const url = `https://text.pollinations.ai/${encodeURIComponent(prompt)}?system=${encodeURIComponent(system)}&json=true&seed=${Math.floor(Math.random() * 1e6)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(75000) });
  if (!res.ok) throw new Error('pollinations ' + res.status);
  const text = await res.text();
  if (!text || text.length < 20) throw new Error('pollinations empty');
  return text;
}

function balanceJson(raw) {
  let depth = 0;
  let inString = false;
  let escaped = false;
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
  if (start === -1) throw new Error('no json in model output');
  cleaned = cleaned.slice(start);
  const end = cleaned.lastIndexOf('}');
  const candidates = [];
  if (end !== -1) candidates.push(cleaned.slice(0, end + 1));
  candidates.push(cleaned);
  candidates.push(balanceJson(cleaned));
  for (const candidate of candidates) {
    for (const variant of [candidate, candidate.replace(/,\s*([}\]])/g, '$1')]) {
      try { return JSON.parse(variant); } catch {}
    }
  }
  // last resort: keep every complete scene object we can parse
  const scenes = [];
  const sceneRe = /\{[^{}]*"voiceover"[^{}]*\}/g;
  let match;
  while ((match = sceneRe.exec(cleaned))) {
    try { scenes.push(JSON.parse(match[0])); } catch {}
  }
  if (scenes.length) return { scenes };
  throw new Error('unparseable json from model');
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
    `طول الفيديو المطلوب حوالي ${seconds} ثانية، فخلي إجمالي كلام المشاهد مناسب للمدة دي (تقريبًا ${Math.round(seconds * 2.2)} كلمة).`,
    'كل مشهد لازم يكون جملتين أو تلاتة بالكتير، طبيعي وسلس زي حد بيعيد حكاية.',
    'الـ voiceover بالعامية المصرية وبالحروف العربية بس، من غير أي رموز أو تعليقات.',
    'الـ look بالإنجليزي وبس: وصف ثابت ومفصل للشخصية (السن، شكل الوش، لون البشرة، الشعر، الهدوم بالظبط).',
    'الـ imagePrompt بالإنجليزي: وصف المكان والحركة والمزاج بس، من غير أي كلام عن شكل الشخصية أو هدومها، لأن شكلها بيتحدد من صورة مرجعية واحدة.',
  ].join('\n');
  const prompt = `فكرة الفيديو: ${idea}\nالنوع: ${TYPE_LABEL[type] || type}\nالمدة: ${seconds} ثانية\nاكتب السكريبت دلوقتي كـ JSON بس.`;
  return { system, prompt, n, seconds };
}

function localScript({ idea, type, length }) {
  const seconds = targetSeconds(length);
  const n = sceneCount(seconds);
  const perScene = Math.round((seconds * 2.2) / n);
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
    imagePrompt: `cinematic scene, Egyptian setting, consistent character: a 30 year old Egyptian person, same face and same clothes in every scene, ${idea}, scene ${i + 1}, warm dramatic lighting`,
  }));
  return {
    title: idea.slice(0, 60),
    character: { name: 'البطل', look: 'Egyptian man, early 30s, short black hair, trimmed beard, white shirt, brown apron' },
    scenes,
  };
}

export async function generateScript({ idea, type, length }) {
  const { system, prompt } = scriptPrompt({ idea, type, length });
  const attempts = [];
  if (CF_TOKEN) {
    attempts.push(async () => extractJson(await cfChat([{ role: 'system', content: system }, { role: 'user', content: prompt }])));
    attempts.push(async () => extractJson(await cfChat([
      { role: 'system', content: system },
      { role: 'user', content: prompt + '\nمهم: ردّ بـ JSON صحيح ومغلق بالكامل، ومن غير أي كلام إضافي.' },
    ], 3200)));
  }
  attempts.push(async () => extractJson(await pollinationsChat(prompt, system)));
  for (const attempt of attempts) {
    try {
      const data = await attempt();
      if (data && Array.isArray(data.scenes) && data.scenes.length) {
        data.scenes = data.scenes.map((s, i) => ({
          title: s.title || `مشهد ${i + 1}`,
          voiceover: String(s.voiceover || '').trim(),
          imagePrompt: String(s.imagePrompt || '').trim(),
        })).filter((s) => s.voiceover);
        if (data.scenes.length) {
          data.character = data.character && data.character.look
            ? data.character
            : { name: 'البطل', look: 'Egyptian man, early 30s, short black hair, trimmed beard, white shirt, brown apron' };
          data.title = (data.title && String(data.title).trim()) || data.scenes[0].title || idea.slice(0, 50);
          return data;
        }
      }
    } catch (e) {
      console.warn('[script] provider failed:', e.message);
    }
  }
  return localScript({ idea, type, length });
}

export async function imageFromPrompt(prompt) {
  if (CF_TOKEN) {
    try {
      const data = await cfRun('@cf/black-forest-labs/flux-1-schnell', { prompt, steps: 6 });
      if (data?.result?.image) return `data:image/jpeg;base64,${data.result.image}`;
    } catch (e) { console.warn('[image] cloudflare failed:', e.message); }
  }
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=768&height=768&nologo=true&seed=${Math.floor(Math.random() * 1e6)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!res.ok) throw new Error('pollinations image ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  return `data:${res.headers.get('content-type') || 'image/jpeg'};base64,${buf.toString('base64')}`;
}

export async function imageFromReference(prompt, referenceDataUrl) {
  if (!CF_TOKEN) throw new Error('reference editing needs the cloudflare provider');
  const match = /^data:(image\/[a-z+]+);base64,(.*)$/i.exec(referenceDataUrl || '');
  if (!match) throw new Error('bad reference image');
  const form = new FormData();
  form.append('prompt', prompt);
  form.append('steps', '6');
  const bytes = Buffer.from(match[2], 'base64');
  form.append('input_image', new Blob([bytes], { type: match[1] }), 'reference.jpg');
  const res = await fetch(CF_BASE + '@cf/black-forest-labs/flux-2-klein-4b', {
    method: 'POST',
    headers: { Authorization: `Bearer ${CF_TOKEN}` },
    body: form,
  });
  if (!res.ok) throw new Error(`cloudflare klein ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  if (!data?.result?.image) throw new Error('klein empty image');
  return `data:image/jpeg;base64,${data.result.image}`;
}

const VOICES = {
  male: 'ar-EG-ShakirNeural',
  female: 'ar-EG-SalmaNeural',
  child: 'ar-EG-SalmaNeural',
  narrator: 'ar-SA-HamedNeural',
};

export function edgeVoice(id) {
  return VOICES[id] || VOICES.male;
}

export async function googleTts(text) {
  const parts = [];
  const clean = text.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < clean.length; i += 180) parts.push(clean.slice(i, i + 180));
  const buffers = [];
  for (const part of parts) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ar&ttsspeed=1&q=${encodeURIComponent(part)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        Referer: 'https://translate.google.com/',
      },
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error('google tts ' + res.status);
    buffers.push(Buffer.from(await res.arrayBuffer()));
  }
  return Buffer.concat(buffers);
}
