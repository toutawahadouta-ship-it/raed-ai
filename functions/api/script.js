import { scriptPrompt, extractJson, localScript, json } from '../_shared.js';

async function cfChat(env, messages, maxTokens) {
  if (env.AI) {
    const r = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', { messages, max_tokens: maxTokens, temperature: 0.8 });
    if (r?.response) return r.response;
    throw new Error('ai empty');
  }
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.CF_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, max_tokens: maxTokens, temperature: 0.8 }),
  });
  if (!res.ok) throw new Error('cf ' + res.status);
  const data = await res.json();
  const text = data?.result?.response;
  if (!text) throw new Error('cf empty');
  return text;
}

export async function onRequestPost({ request, env }) {
  try {
    const { idea, type, length } = await request.json();
    if (!idea || String(idea).trim().length < 3) return json({ error: 'اكتب فكرة الفيديو الأول' }, 400);
    const { system, prompt } = scriptPrompt({ idea: String(idea).trim(), type, length });
    const attempts = [
      async () => extractJson(await cfChat(env, [{ role: 'system', content: system }, { role: 'user', content: prompt }], 2600)),
      async () => extractJson(await cfChat(env, [{ role: 'system', content: system }, { role: 'user', content: prompt + '\nمهم: JSON صحيح ومغلق بالكامل بس.' }], 3200)),
    ];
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
            return json(data);
          }
        }
      } catch (e) { console.log('script attempt failed', e.message); }
    }
    return json(localScript({ idea: String(idea).trim(), type, length }));
  } catch (e) {
    return json({ error: 'مقدرتش أكتب السكريبت: ' + e.message }, 500);
  }
}
