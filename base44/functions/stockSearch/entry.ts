/**
 * stockSearch - free stock photos and videos from Pexels.
 *   { query, kind: 'photo' | 'video' }   -> { items }
 *   { action: 'import', item: { id, type } } -> { asset }  (re-fetched from Pexels by id, never trusts client URLs)
 * Pexels licence: free for commercial use, attribution appreciated.
 * Secret: PEXELS_API_KEY
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { AppError, env, handle, json, requireUser } from '../../shared/account.js';
import { r2Configured, storeBytes } from '../../shared/storage.js';

const API = 'https://api.pexels.com';

function pickVideoFile(v) {
  const files = (v.video_files || []).filter((f) => f.file_type === 'video/mp4' && f.link);
  files.sort((a, b) => (b.width || 0) - (a.width || 0));
  return files.find((f) => (f.width || 0) <= 1920) || files[files.length - 1];
}

Deno.serve((req) =>
  handle(async () => {
    const base44 = createClientFromRequest(req);
    await requireUser(base44);
    const key = env('PEXELS_API_KEY');
    const body = await req.json();
    const headers = { Authorization: key };

    if (body.action === 'import') {
      const id = String(body.item?.id || '').replace(/\D/g, '');
      const type = body.item?.type === 'video' ? 'video' : 'image';
      if (!id) throw new AppError('Missing item.');

      if (type === 'video') {
        const r = await fetch(`${API}/videos/videos/${id}`, { headers });
        if (!r.ok) throw new AppError('That video is no longer available.');
        const v = await r.json();
        const file = pickVideoFile(v);
        if (!file) throw new AppError('No MP4 version available.');
        const license = await base44.entities.LicenseRecord.create({ provider: 'Pexels', license_name: 'Pexels License', license_url: 'https://www.pexels.com/license/', attribution_text: `Video by ${v.user?.name || 'Pexels'} on Pexels`, commercial_use: true, source_url: v.url, checked_at: new Date().toISOString() });
        const asset = await base44.entities.MediaAsset.create({
          name: `Pexels video ${id}`,
          type: 'video',
          source: 'stock',
          original_url: file.link, // Pexels-hosted file (see README risks)
          thumbnail_url: v.image,
          duration_ms: (v.duration || 0) * 1000,
          width: file.width,
          height: file.height,
          has_audio: false,
          status: 'ready',
          license_id: license.id,
          tags: ['stock', 'pexels'],
        });
        return json({ asset });
      }

      const r = await fetch(`${API}/v1/photos/${id}`, { headers });
      if (!r.ok) throw new AppError('That photo is no longer available.');
      const p = await r.json();
      const src = p.src?.large2x || p.src?.original;
      let url = src;
      // Copy photos into our storage so they never disappear from projects.
      try {
        const img = await fetch(src);
        const bytes = new Uint8Array(await img.arrayBuffer());
        url = await storeBytes(base44, 'stock', bytes, `pexels-${id}.jpg`, img.headers.get('content-type') || 'image/jpeg');
      } catch (e) {
        console.error('copy failed', e);
      }
      const license = await base44.entities.LicenseRecord.create({ provider: 'Pexels', license_name: 'Pexels License', license_url: 'https://www.pexels.com/license/', attribution_text: `Photo by ${p.photographer || 'Pexels'} on Pexels`, commercial_use: true, source_url: p.url, checked_at: new Date().toISOString() });
      const asset = await base44.entities.MediaAsset.create({
        name: p.alt ? p.alt.slice(0, 60) : `Pexels photo ${id}`,
        type: 'image',
        source: 'stock',
        original_url: url,
        thumbnail_url: p.src?.medium || url,
        width: p.width,
        height: p.height,
        has_audio: false,
        status: 'ready',
        license_id: license.id,
        tags: ['stock', 'pexels'],
      });
      return json({ asset, stored: r2Configured() ? 'r2' : 'base44' });
    }

    const query = String(body.query || '').trim().slice(0, 100);
    if (!query) return json({ items: [] });
    if (body.kind === 'video' || body.kind === 'videos') {
      const r = await fetch(`${API}/videos/search?query=${encodeURIComponent(query)}&per_page=30`, { headers });
      if (!r.ok) throw new AppError('Stock search is unavailable right now.');
      const d = await r.json();
      return json({ items: (d.videos || []).map((v) => ({ id: v.id, type: 'video', thumbnail: v.image, author: v.user?.name, alt: '', duration_ms: v.duration * 1000 })) });
    }
    const r = await fetch(`${API}/v1/search?query=${encodeURIComponent(query)}&per_page=30`, { headers });
    if (!r.ok) throw new AppError('Stock search is unavailable right now.');
    const d = await r.json();
    return json({ items: (d.photos || []).map((p) => ({ id: p.id, type: 'image', thumbnail: p.src?.medium, author: p.photographer, alt: p.alt || '' })) });
  })
);
