/**
 * tts - AI voiceover with ElevenLabs.
 *   { action: 'voices' }                                  -> { voices: [{ id, name }] }
 *   { action: 'speak', text, voice_id, project_id }       -> { asset: MediaAsset }
 * Secret: ELEVENLABS_API_KEY (optional ELEVENLABS_MODEL, default eleven_multilingual_v2)
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { AppError, aiJob, env, handle, json, priceMap, refund, requireUser, reserve, settle } from '../../shared/account.js';
import { storeBytes } from '../../shared/storage.js';

const MAX_CHARS = 5000;

Deno.serve((req) =>
  handle(async () => {
    const base44 = createClientFromRequest(req);
    const user = await requireUser(base44);
    const sr = base44.asServiceRole;
    const body = await req.json();
    const key = env('ELEVENLABS_API_KEY');

    if (body.action === 'voices') {
      const r = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': key } });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new AppError('Could not load voices.');
      const voices = (data.voices || []).map((v) => ({ id: v.voice_id, name: [v.name, v.labels?.accent, v.labels?.gender].filter(Boolean).join(' · ') }));
      return json({ voices });
    }

    if (body.action !== 'speak') throw new AppError('Unknown action.');
    const text = String(body.text || '').trim();
    if (!text) throw new AppError('Type a script first.');
    if (text.length > MAX_CHARS) throw new AppError(`Scripts can be up to ${MAX_CHARS} characters. Split it into parts.`);
    if (!/^[A-Za-z0-9]{8,40}$/.test(body.voice_id || '')) throw new AppError('Choose a voice.');

    const cost = Math.max(1, Math.ceil(text.length / 1000)) * ((await priceMap(sr)).tts_1000_chars ?? 2);
    const ref = `tts:${crypto.randomUUID()}`;
    await reserve(sr, user.id, cost, `AI voiceover (${text.length} chars)`, ref);

    try {
      const model = Deno.env.get('ELEVENLABS_MODEL') || 'eleven_multilingual_v2';
      const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${body.voice_id}?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: model }),
      });
      if (!r.ok) {
        console.error('ElevenLabs error', r.status, (await r.text()).slice(0, 300));
        throw new AppError('The voice service failed. Your credits were refunded.');
      }
      const bytes = new Uint8Array(await r.arrayBuffer());
      const url = await storeBytes(base44, user.id, bytes, `voiceover-${Date.now()}.mp3`, 'audio/mpeg');
      const duration_ms = Math.round(((bytes.byteLength * 8) / 128000) * 1000); // 128 kbps

      // Created with the user's own client so the user owns the records.
      const license = await base44.entities.LicenseRecord.create({ provider: 'ElevenLabs', license_name: 'ElevenLabs Terms (AI-generated voice)', license_url: 'https://elevenlabs.io/terms-of-use', commercial_use: true, attribution_text: 'AI voice', checked_at: new Date().toISOString() }).catch(() => null);
      const asset = await base44.entities.MediaAsset.create({
        name: `Voiceover - ${text.slice(0, 30)}`,
        type: 'audio',
        source: 'ai',
        original_url: url,
        duration_ms,
        size_mb: bytes.byteLength / 1048576,
        has_audio: true,
        status: 'ready',
        license_id: license?.id,
        tags: ['voiceover', 'ai'],
      });
      await settle(sr, user.id, cost, cost, 'AI voiceover', ref);
      await aiJob(sr, { owner_id: user.id, project_id: body.project_id, type: 'tts', provider: 'elevenlabs', status: 'done', credits_reserved: cost, credits_charged: cost, result_url: url });
      return json({ asset });
    } catch (e) {
      await refund(sr, user.id, cost, 'Voiceover failed - refunded', ref);
      await aiJob(sr, { owner_id: user.id, project_id: body.project_id, type: 'tts', provider: 'elevenlabs', status: 'failed', credits_reserved: cost, error: String(e?.message || e).slice(0, 500) });
      throw e;
    }
  })
);
