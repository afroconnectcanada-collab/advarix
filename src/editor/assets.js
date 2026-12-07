/** Turn media assets into timeline clips and choose where they go. */
import * as T from './timeline';

export function assetToClip(asset, start_ms = 0) {
  const kind = asset.type === 'image' ? (asset.source === 'library' && asset.kind === 'sticker' ? 'sticker' : 'image') : asset.type;
  const dur = asset.type === 'image' ? 5000 : Math.max(T.MIN_CLIP_MS, asset.duration_ms || 5000);
  return T.createClip(kind, {
    name: asset.name,
    asset_id: asset.id,
    src: asset.proxy_url || asset.original_url,
    export_src: asset.original_url,
    start_ms,
    duration_ms: dur,
    in_ms: 0,
    source_duration_ms: asset.type === 'image' ? null : asset.duration_ms || null,
    thumb: asset.thumbnail_url || null,
    waveform: asset.waveform || [],
  });
}

/** Best track for a clip: the dropped track if compatible, else the first matching one. */
export function pickTrack(tl, clip, preferredTrackId = null) {
  const pref = preferredTrackId && T.findTrack(tl, preferredTrackId);
  if (pref && !pref.locked && T.kindFitsTrack(clip.kind, pref.type)) return pref.id;
  if (clip.kind === 'audio') {
    const music = tl.tracks.find((t) => t.type === 'audio' && t.role === 'music' && !t.locked);
    if (music) return music.id;
  }
  if (clip.kind === 'video' || clip.kind === 'image' || clip.kind === 'color') {
    const main = tl.tracks.find((t) => t.role === 'main' && !t.locked);
    if (main) return main.id;
  }
  const any = tl.tracks.find((t) => !t.locked && T.kindFitsTrack(clip.kind, t.type));
  return any ? any.id : null;
}

/** Add a clip (creating a track if none fits). Returns { timeline, clipId }. */
export function placeClip(tl, clip, { trackId = null, magnetic = false } = {}) {
  let out = tl;
  let tid = pickTrack(out, clip, trackId);
  if (!tid) {
    out = T.addTrack(out, T.trackTypeForKind(clip.kind));
    tid = pickTrack(out, clip);
  }
  const track = T.findTrack(out, tid);
  out = T.addClip(out, tid, clip, { magnetic: magnetic && track.role === 'main' });
  return { timeline: out, clipId: clip.id };
}
