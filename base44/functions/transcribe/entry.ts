/**
 * transcribe - auto captions with word timings (OpenAI Whisper).
 * The browser extracts a small 16 kHz mono WAV of the clip and uploads it first.
 *
 * Body: { audio_url, language?, duration_ms, project_id }
 * Returns: { words: [{ word, start_ms, end_ms }], language }
 * Secret: OPENAI_API_KEY
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { AppError, aiJob, env, handle, json, priceMap, refund, requireUser, reserve, settle } from '../../shared/account.js';

const MAX_BYTES = 25 * 1024 * 1024; // Whisper upload limit

Deno.serve((req) =>
  handle(async () => {
    const base44 = createClientFromRequest(req);
    const user = await requireUser(base44);
    const sr = base44.asServiceRole;
    const { audio_url, language, duration_ms = 60000, project_id } = await req.json();
    if (!audio_url || !/^https:\/\//.test(audio_url)) throw new AppError('Missing audio.');
    const key = env('OPENAI_API_KEY');

    const minutes = Math.max(1, Math.ceil(Number(duration_ms) / 60000));
    const cost = minutes * ((await priceMap(sr)).captions_minute ?? 1);
    const ref = `captions:${crypto.randomUUID()}`;
    await reserve(sr, user.id, cost, `Auto captions (${minutes} min)`, ref);

    try {
      const audio = await fetch(audio_url);
      if (!audio.ok) throw new AppError('Could not read the audio file.');
      const blob = await audio.blob();
      if (blob.size > MAX_BYTES) throw new AppError('This clip is too long for one caption pass (about 13 minutes max). Split it and try again.');

      const form = new FormData();
      form.append('file', new File([blob], 'audio.wav', { type: 'audio/wav' }));
      form.append('model', 'whisper-1');
      form.append('response_format', 'verbose_json');
      form.append('timestamp_granularities[]', 'word');
      if (language) form.append('language', language);
      const r = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        console.error('Whisper error', r.status, JSON.stringify(body).slice(0, 500));
        throw new AppError('The captions service failed. Your credits were refunded.');
      }
      const words = (body.words || []).map((w) => ({ word: String(w.word).trim(), start_ms: Math.round(w.start * 1000), end_ms: Math.round(w.end * 1000) })).filter((w) => w.word);
      await settle(sr, user.id, cost, cost, 'Auto captions', ref);
      await aiJob(sr, { owner_id: user.id, project_id, type: 'captions', provider: 'openai-whisper', status: 'done', credits_reserved: cost, credits_charged: cost, input_ref: audio_url });
      return json({ words, language: body.language || language || '' });
    } catch (e) {
      await refund(sr, user.id, cost, 'Captions failed - refunded', ref);
      await aiJob(sr, { owner_id: user.id, project_id, type: 'captions', provider: 'openai-whisper', status: 'failed', credits_reserved: cost, error: String(e?.message || e).slice(0, 500) });
      throw e;
    }
  })
);
