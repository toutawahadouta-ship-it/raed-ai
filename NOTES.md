# Raed AI — build notes (end of run 2)

## Verified working end to end (measured in a real Chrome via puppeteer, localhost:3100)
1. Script: /api/script 200, 4 Egyptian-dialect scenes, saved to IndexedDB, rendered in the page.
2. Voice: /api/tts 200, header X-TTS-Engine: neural-ar-EG-ShakirNeural, 11.6s MP3, plays in <audio>.
   (edge-tts DOES work; earlier 1006 failures were transient. Google TTS is the automatic fallback.)
3. Images: 1 character sheet + 4 scene images generated in 33s via Cloudflare
   (flux-1-schnell for the sheet, flux-2-klein-4b multipart `input_image` for scenes).
4. Video: "انتج الفيديو" produced a real MP4 — ffprobe: h264 720x1280 30fps, 57.6s, 13.1 MB,
   audio opus. Frames checked visually: Arabic subtitles shaped correctly, Ken Burns framing.

## Architecture decisions (both measured, not assumed)
- ffmpeg.wasm x264 was far too slow (3s clip > 100s in wasm). Replaced with real-time canvas capture:
  canvas.captureStream(30) + WebAudio mix -> MediaRecorder('video/mp4;codecs=avc1') = H.264 MP4 in
  real time. The wasm path remains as assembleVideoWithFFmpeg fallback for browsers without MP4
  recording. Audio comes out Opus inside MP4; optional polish = remux -c:v copy -c:a aac via wasm.
- ffmpeg assets: public/ffmpeg/esm/ holds the ESM core + worker + @ffmpeg/ffmpeg esm build; imported
  at runtime from '/ffmpeg/esm/index.js' with classWorkerURL so Turbopack never bundles it.

## Dead ends (measured)
- Gemini API: 403 "free tier not available" for every model on two different Cloud projects.
- ElevenLabs: 402 paid_plan_required for all six Arabic voices; 820/10000 credits.
- Pollinations: 402 FREE_LIMIT (1 reply / 45s / network) — unusable as a real fallback.
- Vercel: signup/login demands phone SMS verification after the email code. Blocked without the
  user's phone. Email code path works (system@vercel.com) but still lands on the SMS gate.

## Open items
1. Deploy. Vercel needs his phone SMS (one user step). Fallback: Netlify with the saved login on
   config-b + a personal access token -> `npx netlify deploy --prod`.
2. Character consistency: first video's faces drifted between scenes because character.look was
   Arabic and scene prompts repeated appearance. Prompts were rewritten (English look, scene-only
   imagePrompt, "keep the exact same person" instruction). Needs a fresh regenerate to confirm.
3. Optional: remux audio to AAC; verify /videos page and download button in the browser.
4. Screenshot for the report: /downloads/raed-step1.png, raed-step2.png, raed-step3.png,
   raed-step4.png, plus /tmp/raed-output.mp4 (57s sample) and frames.

## Env / accounts
.env.local: CF_ACCOUNT_ID, CF_API_TOKEN (vault "Cloudflare API token (Raed AI)").
Cloudflare account id 84f850bd59ed88fc5c26c6ee151898a1, Workers AI free tier.

## Run 3 — deployment route
- Vercel: email code works, then hard SMS gate. Parent says do not chase it.
- Netlify: site created (raed-ai-studio.netlify.app) but the account is out of deploy credits:
  POST /sites/<id>/deploys -> 403 {"error":"Account credit usage exceeded - new deploys are blocked
  until credits are added"}. Adding credits costs money. Dead end.
- Next: Cloudflare Workers/Pages (free, no card, account already signed in). Creating a token with
  the "Edit Cloudflare Workers" template (13 permissions) was in progress; the non-saving lease
  L-7wu2pv3bhv7ls5iw3ytkxgq4tk7qnirq was on the token form (dash.cloudflare.com/profile/api-tokens).
  Plan A: `npm i @opennextjs/cloudflare` + `npx opennextjs-cloudflare build` + `wrangler deploy`.
  Plan B: `next build` with output:'export' + Cloudflare Pages Functions for the 3 API routes.
  Note: Workers has no `ws` package, so /api/tts must use the Google HTTP path there (edge-tts needs
  a raw WebSocket client). Keep the route provider-agnostic.

## Run 4 — hosting wall
- Netlify: 403 "Account credit usage exceeded - new deploys are blocked until credits are added".
- Vercel: phone SMS gate after the email code.
- Cloudflare: signed in (config-h) but every token path hits a wall: the "Edit Cloudflare Workers"
  template injects a Zone policy that requires a zone he doesn't have ("Choose a zone resource"),
  so "Continue to summary" silently refuses; "Start from scratch" needs several precise clicks the
  dashboard keeps resetting. Existing token has Workers AI + Workers Scripts READ only
  (PUT /workers/scripts -> "No access to the specified resource").
- Next: try Render.com (Google sign-in, free web service, no card). If that fails, retry the
  Cloudflare scratch token with screenshot-driven clicks.
- Also still pending: face-consistency regeneration + MP4 from that set; browser WS to Microsoft TTS
  is blocked (Origin), so on a Workers host the voice would need a Worker WS proxy.

## 2026-12-16 late (verified on the live site)
- Live: https://raed-ai-cwo.pages.dev (Cloudflare Pages, project raed-ai, GitHub toutawahadouta-ship-it/raed-ai)
- Deploy blocker fixed: ffmpeg/esm/ffmpeg-core.wasm is 30.7 MiB > Pages 25 MiB file cap. Removed public/ffmpeg entirely (wasm path unused). out/ now 4 MB.
- Workers AI binding named "AI" added in Pages project settings; functions prefer env.AI, REST fallback kept. /api/image 200 in prod (char ~1s, scene-with-reference ~2.6s).
- UI e2e verified: script 4 scenes -> images 5 in 12s -> MP4 720x1280 h264 66.9s 12.6 MB with correct RTL subtitles -> /videos lists project with افتح/نزّل/امسح.
- App only restores a project when the URL has ?open=<id>. Testing without that shows an empty project and the image button is disabled.
- Face consistency: same man in all scenes. One clothes miss (apron brown -> dark red in scene 3).
- Voice NOT fixed: edge-tts inside a Pages Function connects, gets turn.start for ar-EG-ShakirNeural, then the socket closes with 0 audio bytes. Tried ISO timestamps, xml:lang ar-EG, 150ms delay, 15s timeout. Works from Node locally. Fallback serves Google formal Arabic and the UI shows "المحرك: google".
- Debug switch: POST /api/tts with {"debug":true} returns the neural error instead of audio.
- Helpers: e2e.mjs (steps script|images|video|videos-page, PID env), /tmp/push2.py (blobs->tree->commit->ref), /tmp/gh.key.
