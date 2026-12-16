import { STYLE, json } from '../_shared.js';

async function runModel(env, model, body) {
  if (env.AI) {
    const r = await env.AI.run(model, body);
    if (r?.image) return { result: r };
    throw new Error(model + ' empty');
  }
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/ai/run/${model}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.CF_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(model + ' ' + res.status + ' ' + (await res.text()).slice(0, 150));
  return res.json();
}

function dataUrlToBytes(dataUrl) {
  const [meta, b64] = dataUrl.split(',');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, type: /data:(image\/[a-z+]+)/.exec(meta)?.[1] || 'image/jpeg' };
}

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const style = STYLE[body.style] || STYLE.cinematic;
    if (body.mode === 'character') {
      const prompt = ['Character reference portrait, one person only, upper body, facing camera, plain dark background,', body.character || '', 'sharp detail on the face, ' + style].join(' ');
      const data = await runModel(env, '@cf/black-forest-labs/flux-1-schnell', { prompt, steps: 6 });
      if (!data?.result?.image) throw new Error('no image');
      return json({ image: `data:image/jpeg;base64,${data.result.image}` });
    }
    const scenePrompt = [
      'Keep the exact same person as the reference image: identical face, identical hair, identical skin tone, identical clothes.',
      'Person (must match the reference exactly, same outfit): ' + (body.character || ''),
      'Scene: ' + (body.scenePrompt || ''),
      'cinematic composition, ' + style,
    ].join(' ');
    if (body.reference) {
      try {
        const { bytes, type } = dataUrlToBytes(body.reference);
        const form = new FormData();
        form.append('prompt', scenePrompt);
        form.append('steps', '6');
        form.append('input_image', new Blob([bytes], { type }), 'reference.jpg');
        if (env.AI) {
          const kr = await env.AI.run('@cf/black-forest-labs/flux-2-klein-4b', form);
          if (kr?.image) return json({ image: `data:image/jpeg;base64,${kr.image}` });
        }
        const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${env.CF_API_TOKEN}` },
          body: form,
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.result?.image) return json({ image: `data:image/jpeg;base64,${data.result.image}` });
        } else {
          console.log('klein failed', res.status, (await res.text()).slice(0, 150));
        }
      } catch (e) { console.log('reference path failed', e.message); }
    }
    const fallbackPrompt = [body.scenePrompt || '', 'consistent character:', body.character || '', style].join(' ');
    const data = await runModel(env, '@cf/black-forest-labs/flux-1-schnell', { prompt: fallbackPrompt, steps: 6 });
    if (!data?.result?.image) throw new Error('no image');
    return json({ image: `data:image/jpeg;base64,${data.result.image}` });
  } catch (e) {
    return json({ error: 'مقدرتش أعمل الصورة: ' + e.message }, 500);
  }
}
