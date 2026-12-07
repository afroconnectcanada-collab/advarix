/**
 * Advarix Studio - Timeline Engine
 * ---------------------------------
 * Pure functions (no React, no DOM) that create and change the timeline.
 * Every function takes a timeline and returns a NEW timeline (immutable), so
 * undo/redo is just keeping old copies. This file is covered by unit tests in
 * src/editor/__tests__/timeline.test.js.
 *
 * TIME: all times are integers in milliseconds.
 *
 * TIMELINE SHAPE
 * {
 *   version: 1,
 *   canvas: { width, height, fps, background },
 *   tracks: [Track],          // index 0 is shown at the TOP of the timeline and drawn ON TOP in the preview
 *   markers: [{ id, time_ms, label, color }],
 * }
 *
 * TRACK  { id, type, name, locked, muted, hidden, role?, ducking?, style?, clips: [Clip] }
 *   type: 'video' | 'overlay' | 'text' | 'sticker' | 'audio' | 'captions'
 *
 * CLIP (common)
 * {
 *   id, kind: 'video'|'image'|'audio'|'text'|'sticker'|'caption'|'color',
 *   name, asset_id, src,                 // src = URL used for preview (proxy if available)
 *   export_src,                          // full-quality URL used by the renderer
 *   start_ms, duration_ms,               // position on the timeline
 *   in_ms, source_duration_ms,           // media only: where in the source file we start, and source length
 *   speed, reverse,
 *   transform: { x, y, scale, rotation, opacity }, // x/y = centre as a fraction of the canvas (0.5 = middle)
 *   fit: 'contain' | 'cover',
 *   crop: { l, t, r, b },                // fractions 0..1 cut from each side
 *   color: { brightness, contrast, saturation, temperature, blur, vignette }, // -100..100 (blur/vignette 0..100)
 *   filter: null | preset name,
 *   chroma: { enabled, color, threshold },
 *   keyframes: { x:[], y:[], scale:[], rotation:[], opacity:[], volume:[] }, // [{ t, v, ease }] t = ms from clip start
 *   transition_in: null | { type, duration_ms },
 *   volume, fade_in_ms, fade_out_ms,
 *   text, style, animation_in, animation_out, // text/caption/sticker clips
 *   words,                               // caption clips: [{ w, s, e }] ms relative to clip start
 *   group_id,
 * }
 */

export const MIN_CLIP_MS = 100;
export const KEYFRAME_PROPS = ['x', 'y', 'scale', 'rotation', 'opacity', 'volume'];
export const TRACK_TYPES = ['video', 'overlay', 'text', 'sticker', 'audio', 'captions'];
export const VISUAL_TRACK_TYPES = ['video', 'overlay', 'text', 'sticker', 'captions'];

let _counter = 0;
/** Unique id (good enough for client-side ids). */
export function uid(prefix = 'id') {
  _counter = (_counter + 1) % 1e6;
  return `${prefix}_${Date.now().toString(36)}${_counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const clone = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v) => Math.round(v);

/* ------------------------------------------------------------------ */
/* Creation                                                            */
/* ------------------------------------------------------------------ */

export function defaultTransform() {
  return { x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 };
}
export function defaultColor() {
  return { brightness: 0, contrast: 0, saturation: 0, temperature: 0, blur: 0, vignette: 0 };
}
export function emptyKeyframes() {
  return { x: [], y: [], scale: [], rotation: [], opacity: [], volume: [] };
}

export function createTrack(type, name, extra = {}) {
  if (!TRACK_TYPES.includes(type)) throw new Error(`Unknown track type: ${type}`);
  return { id: uid('trk'), type, name: name || defaultTrackName(type), locked: false, muted: false, hidden: false, clips: [], ...extra };
}

function defaultTrackName(type) {
  return { video: 'Video', overlay: 'Overlay', text: 'Text', sticker: 'Stickers', audio: 'Audio', captions: 'Captions' }[type];
}

/** New empty timeline with a sensible default set of tracks. */
export function createTimeline({ width = 1920, height = 1080, fps = 30, background = '#000000' } = {}) {
  return {
    version: 1,
    canvas: { width, height, fps, background },
    tracks: [
      createTrack('text', 'Text 1'),
      createTrack('overlay', 'Overlay 1'),
      createTrack('video', 'Main video', { role: 'main' }),
      createTrack('audio', 'Voiceover', { role: 'voice' }),
      createTrack('audio', 'Music', { role: 'music', ducking: true }),
    ],
    markers: [],
  };
}

/** Build a clip with all defaults filled in. */
export function createClip(kind, props = {}) {
  const base = {
    id: uid('clp'),
    kind,
    name: props.name || kind,
    asset_id: null,
    src: null,
    export_src: null,
    start_ms: 0,
    duration_ms: 5000,
    in_ms: 0,
    source_duration_ms: null,
    speed: 1,
    reverse: false,
    transform: defaultTransform(),
    fit: 'contain',
    crop: { l: 0, t: 0, r: 0, b: 0 },
    color: defaultColor(),
    filter: null,
    chroma: { enabled: false, color: '#00ff00', threshold: 0.35 },
    keyframes: emptyKeyframes(),
    transition_in: null,
    volume: 1,
    fade_in_ms: 0,
    fade_out_ms: 0,
    group_id: null,
  };
  if (kind === 'text' || kind === 'caption') {
    base.text = 'Your text';
    base.style = { font: 'Inter', size: 72, weight: 700, color: '#ffffff', bg: null, align: 'center', outline: 0, outline_color: '#000000', shadow: true };
    base.animation_in = null;
    base.animation_out = null;
  }
  if (kind === 'caption') base.words = [];
  if (kind === 'color') base.style = { color: '#111111' };
  const clip = { ...base, ...clone(props) };
  clip.transform = { ...defaultTransform(), ...(props.transform || {}) };
  clip.color = { ...defaultColor(), ...(props.color || {}) };
  clip.keyframes = { ...emptyKeyframes(), ...(props.keyframes || {}) };
  clip.start_ms = round(clip.start_ms);
  clip.duration_ms = Math.max(MIN_CLIP_MS, round(clip.duration_ms));
  return clip;
}

/** Which track type a clip kind belongs on. */
export function trackTypeForKind(kind) {
  return { video: 'video', image: 'video', color: 'video', audio: 'audio', text: 'text', sticker: 'sticker', caption: 'captions' }[kind];
}

/** Can a clip of this kind go on this track? */
export function kindFitsTrack(kind, trackType) {
  if (trackType === 'video' || trackType === 'overlay') return ['video', 'image', 'color'].includes(kind);
  if (trackType === 'audio') return kind === 'audio' || kind === 'video';
  if (trackType === 'text') return kind === 'text';
  if (trackType === 'sticker') return kind === 'sticker' || kind === 'image';
  if (trackType === 'captions') return kind === 'caption';
  return false;
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export const clipEnd = (c) => c.start_ms + c.duration_ms;

/** Total length of the timeline (end of the last clip). */
export function getDuration(tl) {
  let end = 0;
  for (const t of tl.tracks) for (const c of t.clips) end = Math.max(end, clipEnd(c));
  return end;
}

export function findTrack(tl, trackId) {
  return tl.tracks.find((t) => t.id === trackId) || null;
}

/** Find a clip anywhere: returns { track, clip, trackIndex, clipIndex } or null. */
export function findClip(tl, clipId) {
  for (let ti = 0; ti < tl.tracks.length; ti++) {
    const track = tl.tracks[ti];
    const ci = track.clips.findIndex((c) => c.id === clipId);
    if (ci >= 0) return { track, clip: track.clips[ci], trackIndex: ti, clipIndex: ci };
  }
  return null;
}

export function allClips(tl) {
  return tl.tracks.flatMap((t) => t.clips.map((c) => ({ track: t, clip: c })));
}

/** True if [start, end) overlaps any clip on the track (ignoring ids in `ignore`). */
export function overlaps(track, start, end, ignore = []) {
  return track.clips.some((c) => !ignore.includes(c.id) && start < clipEnd(c) && end > c.start_ms);
}

/**
 * First start time >= `wanted` where a clip of `duration` fits on the track
 * without overlapping (ignoring ids in `ignore`).
 */
export function firstFreeStart(track, wanted, duration, ignore = []) {
  let start = Math.max(0, round(wanted));
  const others = track.clips.filter((c) => !ignore.includes(c.id)).sort((a, b) => a.start_ms - b.start_ms);
  for (const c of others) {
    if (start < clipEnd(c) && start + duration > c.start_ms) start = clipEnd(c);
  }
  return start;
}

/**
 * Clips visible/audible at time t, in DRAW order (bottom track first, so the
 * top track is drawn last = on top). Each item includes local time and source time.
 */
export function getActiveClips(tl, t) {
  const out = [];
  for (let ti = tl.tracks.length - 1; ti >= 0; ti--) {
    const track = tl.tracks[ti];
    for (const clip of track.clips) {
      if (t >= clip.start_ms && t < clipEnd(clip)) {
        out.push({ track, clip, local_ms: t - clip.start_ms, source_ms: sourceTime(clip, t - clip.start_ms) });
      }
    }
  }
  return out;
}

/** Position in the source media file for a given time inside the clip. */
export function sourceTime(clip, local_ms) {
  const span = clip.duration_ms * (clip.speed || 1);
  const offset = clamp(local_ms * (clip.speed || 1), 0, span);
  return clip.reverse ? clip.in_ms + span - offset : clip.in_ms + offset;
}

/* ------------------------------------------------------------------ */
/* Internal helper to change one track/clip immutably                  */
/* ------------------------------------------------------------------ */

function mapTracks(tl, fn) {
  return { ...tl, tracks: tl.tracks.map(fn) };
}
function sortClips(clips) {
  return [...clips].sort((a, b) => a.start_ms - b.start_ms);
}
function replaceClip(tl, clipId, updater) {
  return mapTracks(tl, (t) => {
    if (!t.clips.some((c) => c.id === clipId)) return t;
    return { ...t, clips: sortClips(t.clips.map((c) => (c.id === clipId ? updater(c) : c))) };
  });
}

/* ------------------------------------------------------------------ */
/* Tracks                                                              */
/* ------------------------------------------------------------------ */

/** Add a track. `index` = position (0 = top). Defaults: visual tracks go on top, audio at the bottom. */
export function addTrack(tl, type, { name, index, ...extra } = {}) {
  const track = createTrack(type, name || `${defaultTrackName(type)} ${tl.tracks.filter((t) => t.type === type).length + 1}`, extra);
  const tracks = [...tl.tracks];
  const at = index ?? (type === 'audio' ? tracks.length : 0);
  tracks.splice(clamp(at, 0, tracks.length), 0, track);
  return { ...tl, tracks };
}

export function removeTrack(tl, trackId) {
  return { ...tl, tracks: tl.tracks.filter((t) => t.id !== trackId) };
}

export function updateTrack(tl, trackId, patch) {
  return mapTracks(tl, (t) => (t.id === trackId ? { ...t, ...patch } : t));
}

export function moveTrack(tl, trackId, newIndex) {
  const tracks = [...tl.tracks];
  const i = tracks.findIndex((t) => t.id === trackId);
  if (i < 0) return tl;
  const [t] = tracks.splice(i, 1);
  tracks.splice(clamp(newIndex, 0, tracks.length), 0, t);
  return { ...tl, tracks };
}

/* ------------------------------------------------------------------ */
/* Clips                                                               */
/* ------------------------------------------------------------------ */

/**
 * Add a clip to a track. If the wanted position overlaps another clip, the clip
 * is placed at the first free spot after it. With `magnetic: true` the clip is
 * inserted and everything after it moves right (no overlaps, no gaps).
 */
export function addClip(tl, trackId, clip, { magnetic = false } = {}) {
  const track = findTrack(tl, trackId);
  if (!track) throw new Error('Track not found');
  if (track.locked) return tl;
  const c = { ...clip };
  if (magnetic) {
    // Insert at the edge of the clip under the wanted time, then push later clips.
    const under = track.clips.find((x) => c.start_ms > x.start_ms && c.start_ms < clipEnd(x));
    if (under) c.start_ms = clipEnd(under);
    const shifted = track.clips.map((x) => (x.start_ms >= c.start_ms ? { ...x, start_ms: x.start_ms + c.duration_ms } : x));
    const next = { ...track, clips: sortClips([...shifted, c]) };
    return mapTracks(tl, (t) => (t.id === trackId ? closeGaps(next) : t));
  }
  c.start_ms = firstFreeStart(track, c.start_ms, c.duration_ms);
  return mapTracks(tl, (t) => (t.id === trackId ? { ...t, clips: sortClips([...t.clips, c]) } : t));
}

/** Update any clip properties (no overlap checks - use moveClip/trimClip for timing). */
export function updateClip(tl, clipId, patch) {
  return replaceClip(tl, clipId, (c) => {
    const next = { ...c, ...patch };
    if (patch.transform) next.transform = { ...c.transform, ...patch.transform };
    if (patch.color) next.color = { ...c.color, ...patch.color };
    if (patch.style) next.style = { ...(c.style || {}), ...patch.style };
    if (patch.crop) next.crop = { ...c.crop, ...patch.crop };
    if (patch.chroma) next.chroma = { ...c.chroma, ...patch.chroma };
    return next;
  });
}

/**
 * Move clips (and their groups) by changing start time and optionally track.
 * Returns the timeline unchanged if the move would cause an overlap or the
 * target track is locked / the wrong type.
 */
export function moveClip(tl, clipId, { start_ms, trackId } = {}) {
  const found = findClip(tl, clipId);
  if (!found || found.track.locked) return tl;
  const delta = round((start_ms ?? found.clip.start_ms) - found.clip.start_ms);
  const ids = groupMembers(tl, clipId);
  // Moving to another track only supported for a single (ungrouped) clip.
  if (trackId && trackId !== found.track.id) {
    if (ids.length > 1) return tl;
    const target = findTrack(tl, trackId);
    if (!target || target.locked || !kindFitsTrack(found.clip.kind, target.type)) return tl;
    const start = Math.max(0, found.clip.start_ms + delta);
    if (overlaps(target, start, start + found.clip.duration_ms)) return tl;
    const moved = { ...found.clip, start_ms: start };
    return mapTracks(tl, (t) => {
      if (t.id === found.track.id) return { ...t, clips: t.clips.filter((c) => c.id !== clipId) };
      if (t.id === trackId) return { ...t, clips: sortClips([...t.clips, moved]) };
      return t;
    });
  }
  return moveClips(tl, ids, delta);
}

/** Move several clips by the same delta (keeps them on their tracks). */
export function moveClips(tl, ids, delta) {
  if (!delta) return tl;
  // Clamp so nothing goes below 0.
  let d = delta;
  for (const { clip } of allClips(tl)) if (ids.includes(clip.id)) d = Math.max(d, -clip.start_ms);
  // Check overlaps against non-moving clips.
  for (const t of tl.tracks) {
    const moving = t.clips.filter((c) => ids.includes(c.id));
    if (!moving.length) continue;
    if (t.locked) return tl;
    for (const c of moving) if (overlaps(t, c.start_ms + d, clipEnd(c) + d, ids)) return tl;
  }
  return mapTracks(tl, (t) =>
    t.clips.some((c) => ids.includes(c.id))
      ? { ...t, clips: sortClips(t.clips.map((c) => (ids.includes(c.id) ? { ...c, start_ms: c.start_ms + d } : c))) }
      : t
  );
}

/**
 * Trim a clip edge to `time_ms` (timeline time).
 * - Media clips can't go past the start/end of their source file.
 * - Clips can't overlap neighbours and can't be shorter than MIN_CLIP_MS.
 */
export function trimClip(tl, clipId, edge, time_ms) {
  const found = findClip(tl, clipId);
  if (!found || found.track.locked) return tl;
  const { clip, track } = found;
  const speed = clip.speed || 1;
  const isMedia = clip.kind === 'video' || clip.kind === 'audio';
  const neighbours = track.clips.filter((c) => c.id !== clipId);
  const prevEnd = Math.max(0, ...neighbours.filter((c) => clipEnd(c) <= clip.start_ms).map(clipEnd));
  const nextStart = Math.min(Infinity, ...neighbours.filter((c) => c.start_ms >= clipEnd(clip)).map((c) => c.start_ms));

  if (edge === 'start') {
    let newStart = round(time_ms);
    newStart = Math.max(newStart, prevEnd);
    newStart = Math.min(newStart, clipEnd(clip) - MIN_CLIP_MS);
    if (isMedia && !clip.reverse) {
      // can't reveal before the beginning of the source
      const earliest = clip.start_ms - clip.in_ms / speed;
      newStart = Math.max(newStart, Math.ceil(earliest));
    }
    if (isMedia && clip.reverse && clip.source_duration_ms) {
      // reversed: extending the start reveals later source frames
      const room = (clip.source_duration_ms - clip.in_ms - clip.duration_ms * speed) / speed;
      newStart = Math.max(newStart, Math.ceil(clip.start_ms - room));
    }
    const delta = newStart - clip.start_ms;
    return replaceClip(tl, clipId, (c) => ({
      ...c,
      start_ms: newStart,
      duration_ms: c.duration_ms - delta,
      in_ms: isMedia && !c.reverse ? Math.max(0, round(c.in_ms + delta * speed)) : c.in_ms,
      keyframes: shiftKeyframes(c.keyframes, -delta),
    }));
  }
  // end edge
  let newEnd = round(time_ms);
  newEnd = Math.min(newEnd, nextStart);
  newEnd = Math.max(newEnd, clip.start_ms + MIN_CLIP_MS);
  if (isMedia && !clip.reverse && clip.source_duration_ms) {
    const maxDur = (clip.source_duration_ms - clip.in_ms) / speed;
    newEnd = Math.min(newEnd, clip.start_ms + Math.floor(maxDur));
  }
  if (isMedia && clip.reverse) {
    // reversed: the end of the clip shows the earliest source frames (in_ms)
    newEnd = Math.min(newEnd, clipEnd(clip) + Math.floor(clip.in_ms / speed));
  }
  return replaceClip(tl, clipId, (c) => {
    const newDur = newEnd - c.start_ms;
    const inShift = isMedia && c.reverse ? round((c.duration_ms - newDur) * speed) : 0;
    return { ...c, duration_ms: newDur, in_ms: Math.max(0, c.in_ms + inShift) };
  });
}

/** Split one clip at timeline time `t`. Returns { timeline, newClipId }. */
export function splitClip(tl, clipId, t) {
  const found = findClip(tl, clipId);
  if (!found || found.track.locked) return { timeline: tl, newClipId: null };
  const { clip } = found;
  const local = round(t - clip.start_ms);
  if (local < MIN_CLIP_MS || clip.duration_ms - local < MIN_CLIP_MS) return { timeline: tl, newClipId: null };
  const speed = clip.speed || 1;
  const left = {
    ...clip,
    duration_ms: local,
    keyframes: splitKeyframes(clip, local).left,
    fade_out_ms: 0,
    words: clip.words ? clip.words.filter((w) => w.s < local).map((w) => ({ ...w, e: Math.min(w.e, local) })) : clip.words,
  };
  const right = {
    ...clone(clip),
    id: uid('clp'),
    start_ms: clip.start_ms + local,
    duration_ms: clip.duration_ms - local,
    in_ms: clip.kind === 'video' || clip.kind === 'audio' ? (clip.reverse ? clip.in_ms : clip.in_ms + round(local * speed)) : clip.in_ms,
    keyframes: splitKeyframes(clip, local).right,
    transition_in: null,
    fade_in_ms: 0,
    words: clip.words ? clip.words.filter((w) => w.e > local).map((w) => ({ ...w, s: Math.max(0, w.s - local), e: w.e - local })) : clip.words,
  };
  if (clip.reverse) left.in_ms = clip.in_ms + round((clip.duration_ms - local) * speed);
  if (clip.kind === 'caption' && clip.words?.length) {
    left.text = left.words.map((w) => w.w).join(' ');
    right.text = right.words.map((w) => w.w).join(' ');
  }
  const tl2 = mapTracks(tl, (tr) =>
    tr.id === found.track.id ? { ...tr, clips: sortClips([...tr.clips.filter((c) => c.id !== clipId), left, right]) } : tr
  );
  return { timeline: tl2, newClipId: right.id };
}

/** Split every unlocked clip under the playhead (or only `onlyIds` if given). */
export function splitAt(tl, t, onlyIds = null) {
  let out = tl;
  for (const { clip, track } of allClips(tl)) {
    if (track.locked) continue;
    if (onlyIds && onlyIds.length && !onlyIds.includes(clip.id)) continue;
    if (t > clip.start_ms && t < clipEnd(clip)) out = splitClip(out, clip.id, t).timeline;
  }
  return out;
}

/** Delete clips. With ripple=true, later clips on the same track slide left to close the gap. */
export function deleteClips(tl, ids, { ripple = false } = {}) {
  return mapTracks(tl, (t) => {
    if (t.locked) return t;
    const removed = t.clips.filter((c) => ids.includes(c.id));
    if (!removed.length) return t;
    let clips = t.clips.filter((c) => !ids.includes(c.id));
    if (ripple) {
      // Shift each remaining clip left by the total duration removed before it.
      clips = clips.map((c) => {
        const shift = removed.filter((r) => clipEnd(r) <= c.start_ms).reduce((s, r) => s + r.duration_ms, 0);
        return shift ? { ...c, start_ms: c.start_ms - shift } : c;
      });
    }
    return { ...t, clips: sortClips(clips) };
  });
}

/** Remove all gaps on a track so clips sit back-to-back from 0 (magnetic mode). */
export function closeGaps(track) {
  let cursor = 0;
  const clips = sortClips(track.clips).map((c) => {
    const n = { ...c, start_ms: cursor };
    cursor += c.duration_ms;
    return n;
  });
  return { ...track, clips };
}

export function closeGapsOnTrack(tl, trackId) {
  return mapTracks(tl, (t) => (t.id === trackId && !t.locked ? closeGaps(t) : t));
}

/**
 * Change playback speed (0.1x - 16x). The source range stays the same, so the
 * clip gets shorter/longer on the timeline. Later clips are pushed if needed.
 */
export function setSpeed(tl, clipId, speed) {
  const found = findClip(tl, clipId);
  if (!found || found.track.locked) return tl;
  const s = clamp(Number(speed) || 1, 0.1, 16);
  const { clip, track } = found;
  const sourceSpan = clip.duration_ms * (clip.speed || 1);
  const newDur = Math.max(MIN_CLIP_MS, round(sourceSpan / s));
  const grow = newDur - clip.duration_ms;
  return mapTracks(tl, (t) => {
    if (t.id !== track.id) return t;
    const clips = t.clips.map((c) => {
      if (c.id === clipId) return { ...c, speed: s, duration_ms: newDur, keyframes: scaleKeyframes(c.keyframes, newDur / c.duration_ms) };
      if (grow > 0 && c.start_ms >= clipEnd(clip)) return { ...c, start_ms: c.start_ms + grow };
      return c;
    });
    return { ...t, clips: sortClips(clips) };
  });
}

/** Copy clips for the clipboard (deep copies with relative timing). */
export function copyClips(tl, ids) {
  const items = allClips(tl).filter(({ clip }) => ids.includes(clip.id));
  if (!items.length) return [];
  const minStart = Math.min(...items.map(({ clip }) => clip.start_ms));
  return items.map(({ clip, track }) => ({ trackId: track.id, trackType: track.type, offset_ms: clip.start_ms - minStart, clip: clone(clip) }));
}

/** Paste clipboard items at time `at_ms`. Returns { timeline, ids }. */
export function pasteClips(tl, items, at_ms) {
  let out = tl;
  const ids = [];
  const groupMap = {};
  for (const it of items) {
    let track = findTrack(out, it.trackId);
    if (!track || track.locked) track = out.tracks.find((t) => t.type === it.trackType && !t.locked);
    if (!track) continue;
    const gid = it.clip.group_id ? (groupMap[it.clip.group_id] ||= uid('grp')) : null;
    const c = { ...clone(it.clip), id: uid('clp'), start_ms: round(at_ms + it.offset_ms), group_id: gid };
    out = addClip(out, track.id, c);
    ids.push(c.id);
  }
  return { timeline: out, ids };
}

export function duplicateClips(tl, ids) {
  const items = copyClips(tl, ids);
  if (!items.length) return { timeline: tl, ids: [] };
  const end = Math.max(...allClips(tl).filter(({ clip }) => ids.includes(clip.id)).map(({ clip }) => clipEnd(clip)));
  return pasteClips(tl, items, end);
}

/* ------------------------------------------------------------------ */
/* Groups                                                              */
/* ------------------------------------------------------------------ */

export function groupClips(tl, ids) {
  if (ids.length < 2) return tl;
  const gid = uid('grp');
  return mapTracks(tl, (t) => ({ ...t, clips: t.clips.map((c) => (ids.includes(c.id) ? { ...c, group_id: gid } : c)) }));
}

export function ungroupClips(tl, ids) {
  const gids = new Set(allClips(tl).filter(({ clip }) => ids.includes(clip.id) && clip.group_id).map(({ clip }) => clip.group_id));
  return mapTracks(tl, (t) => ({ ...t, clips: t.clips.map((c) => (gids.has(c.group_id) ? { ...c, group_id: null } : c)) }));
}

/** Ids of all clips in the same group as clipId (or just [clipId]). */
export function groupMembers(tl, clipId) {
  const f = findClip(tl, clipId);
  if (!f || !f.clip.group_id) return [clipId];
  return allClips(tl).filter(({ clip }) => clip.group_id === f.clip.group_id).map(({ clip }) => clip.id);
}

/* ------------------------------------------------------------------ */
/* Markers & snapping                                                  */
/* ------------------------------------------------------------------ */

export function addMarker(tl, time_ms, label = '', color = '#facc15') {
  return { ...tl, markers: [...tl.markers, { id: uid('mrk'), time_ms: round(time_ms), label, color }].sort((a, b) => a.time_ms - b.time_ms) };
}
export function removeMarker(tl, id) {
  return { ...tl, markers: tl.markers.filter((m) => m.id !== id) };
}

/** All times worth snapping to: 0, clip edges, markers, playhead. */
export function snapPoints(tl, { exclude = [], playhead = null } = {}) {
  const pts = new Set([0]);
  for (const { clip } of allClips(tl)) {
    if (exclude.includes(clip.id)) continue;
    pts.add(clip.start_ms);
    pts.add(clipEnd(clip));
  }
  for (const m of tl.markers) pts.add(m.time_ms);
  if (playhead != null) pts.add(round(playhead));
  return [...pts].sort((a, b) => a - b);
}

/** Snap `t` to the nearest point within `threshold` ms. */
export function snapTime(t, points, threshold) {
  let best = t;
  let bestDist = threshold + 1;
  for (const p of points) {
    const d = Math.abs(p - t);
    if (d <= threshold && d < bestDist) {
      best = p;
      bestDist = d;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Keyframes                                                           */
/* ------------------------------------------------------------------ */

const EASES = {
  linear: (x) => x,
  in: (x) => x * x,
  out: (x) => 1 - (1 - x) * (1 - x),
  inOut: (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2),
};

/** Set (add or replace) a keyframe at local time t (ms from clip start). */
export function setKeyframe(tl, clipId, prop, t, value, ease = 'inOut') {
  if (!KEYFRAME_PROPS.includes(prop)) throw new Error(`Cannot keyframe ${prop}`);
  return replaceClip(tl, clipId, (c) => {
    const list = (c.keyframes[prop] || []).filter((k) => k.t !== round(t));
    list.push({ t: round(clamp(t, 0, c.duration_ms)), v: value, ease });
    list.sort((a, b) => a.t - b.t);
    return { ...c, keyframes: { ...c.keyframes, [prop]: list } };
  });
}

export function removeKeyframe(tl, clipId, prop, t) {
  return replaceClip(tl, clipId, (c) => ({ ...c, keyframes: { ...c.keyframes, [prop]: (c.keyframes[prop] || []).filter((k) => k.t !== round(t)) } }));
}

export function clearKeyframes(tl, clipId, prop) {
  return replaceClip(tl, clipId, (c) => ({ ...c, keyframes: { ...c.keyframes, [prop]: [] } }));
}

/**
 * Value of an animatable property at local time t.
 * No keyframes -> the static value (transform.x etc. or clip.volume).
 */
export function valueAt(clip, prop, t) {
  const base = prop === 'volume' ? clip.volume ?? 1 : clip.transform?.[prop];
  const kfs = clip.keyframes?.[prop];
  if (!kfs || !kfs.length) return base;
  if (t <= kfs[0].t) return kfs[0].v;
  const last = kfs[kfs.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (t >= a.t && t <= b.t) {
      const x = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
      const e = (EASES[b.ease] || EASES.linear)(x);
      return a.v + (b.v - a.v) * e;
    }
  }
  return base;
}

/** Full animated transform at local time t. */
export function transformAt(clip, t) {
  return {
    x: valueAt(clip, 'x', t),
    y: valueAt(clip, 'y', t),
    scale: valueAt(clip, 'scale', t),
    rotation: valueAt(clip, 'rotation', t),
    opacity: valueAt(clip, 'opacity', t),
  };
}

/** Volume at local time t including fades and keyframes (0..2). */
export function volumeAt(clip, t) {
  let v = valueAt(clip, 'volume', t);
  if (clip.fade_in_ms > 0 && t < clip.fade_in_ms) v *= t / clip.fade_in_ms;
  const fromEnd = clip.duration_ms - t;
  if (clip.fade_out_ms > 0 && fromEnd < clip.fade_out_ms) v *= Math.max(0, fromEnd) / clip.fade_out_ms;
  return clamp(v, 0, 2);
}

function shiftKeyframes(kf, delta) {
  const out = {};
  for (const p of Object.keys(kf || {})) out[p] = (kf[p] || []).map((k) => ({ ...k, t: k.t + delta })).filter((k) => k.t >= 0);
  return out;
}
function scaleKeyframes(kf, factor) {
  const out = {};
  for (const p of Object.keys(kf || {})) out[p] = (kf[p] || []).map((k) => ({ ...k, t: round(k.t * factor) }));
  return out;
}
function splitKeyframes(clip, local) {
  const left = {};
  const right = {};
  for (const p of Object.keys(clip.keyframes || {})) {
    const list = clip.keyframes[p] || [];
    if (!list.length) {
      left[p] = [];
      right[p] = [];
      continue;
    }
    const v = valueAt(clip, p, local);
    left[p] = [...list.filter((k) => k.t < local), { t: local, v, ease: 'linear' }];
    right[p] = [{ t: 0, v, ease: 'linear' }, ...list.filter((k) => k.t > local).map((k) => ({ ...k, t: k.t - local }))];
  }
  return { left, right };
}

/** Quick pan & zoom ("Ken Burns") preset: slow zoom from `from` to `to` scale. */
export function applyPanZoom(tl, clipId, { from = 1, to = 1.15 } = {}) {
  const f = findClip(tl, clipId);
  if (!f) return tl;
  let out = clearKeyframes(tl, clipId, 'scale');
  out = setKeyframe(out, clipId, 'scale', 0, from, 'linear');
  out = setKeyframe(out, clipId, 'scale', f.clip.duration_ms, to, 'linear');
  return out;
}

/* ------------------------------------------------------------------ */
/* Transitions & text animation progress                               */
/* ------------------------------------------------------------------ */

export const TRANSITIONS = ['fade', 'slideLeft', 'slideRight', 'slideUp', 'slideDown', 'zoom', 'wipeLeft', 'wipeRight', 'glitch', 'dipBlack', 'dipWhite'];

/** 0..1 progress of the clip's in-transition at local time t (1 = finished / none). */
export function transitionProgress(clip, t) {
  const tr = clip.transition_in;
  if (!tr || !tr.duration_ms) return 1;
  return clamp(t / tr.duration_ms, 0, 1);
}

/* ------------------------------------------------------------------ */
/* Captions                                                            */
/* ------------------------------------------------------------------ */

/**
 * Turn transcript words [{ w, s, e }] (absolute ms) into caption clips of up to
 * `maxWords` words / `maxMs` length, and put them on a captions track.
 */
export function buildCaptionClips(words, { maxWords = 6, maxMs = 3000, offset_ms = 0 } = {}) {
  const clips = [];
  let cur = [];
  const flush = () => {
    if (!cur.length) return;
    const start = cur[0].s;
    const end = Math.max(cur[cur.length - 1].e, start + MIN_CLIP_MS);
    clips.push(
      createClip('caption', {
        name: 'Caption',
        start_ms: round(start + offset_ms),
        duration_ms: round(end - start),
        text: cur.map((w) => w.w).join(' '),
        words: cur.map((w) => ({ w: w.w, s: round(w.s - start), e: round(w.e - start) })),
      })
    );
    cur = [];
  };
  for (const w of words) {
    if (cur.length && (cur.length >= maxWords || w.e - cur[0].s > maxMs || /[.!?]$/.test(cur[cur.length - 1].w))) flush();
    cur.push(w);
  }
  flush();
  // Make sure captions never overlap.
  for (let i = 1; i < clips.length; i++) {
    const prev = clips[i - 1];
    if (clipEnd(prev) > clips[i].start_ms) prev.duration_ms = Math.max(MIN_CLIP_MS, clips[i].start_ms - prev.start_ms);
  }
  return clips;
}

/** Replace the clips on a captions track (creating the track if needed). Returns { timeline, trackId }. */
export function setCaptions(tl, clips, { language = 'en', style } = {}) {
  let track = tl.tracks.find((t) => t.type === 'captions' && t.language === language);
  let out = tl;
  if (!track) {
    out = addTrack(out, 'captions', {
      name: `Captions (${language.toUpperCase()})`,
      index: 0,
      language,
      style: style || { preset: 'highlight', font: 'Montserrat', size: 64, color: '#ffffff', highlight: '#facc15', bg: 'rgba(0,0,0,0.55)', position: 0.8 },
    });
    track = out.tracks[0];
  }
  const id = track.id;
  out = mapTracks(out, (t) => (t.id === id ? { ...t, clips: sortClips(clips) } : t));
  return { timeline: out, trackId: id };
}

/** SRT text from a captions track. */
export function toSRT(track) {
  const fmt = (ms) => {
    const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
    const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
    const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
    const x = String(Math.floor(ms % 1000)).padStart(3, '0');
    return `${h}:${m}:${s},${x}`;
  };
  return sortClips(track.clips)
    .map((c, i) => `${i + 1}\n${fmt(c.start_ms)} --> ${fmt(clipEnd(c))}\n${c.text}\n`)
    .join('\n');
}

/* ------------------------------------------------------------------ */
/* Silence removal helper                                              */
/* ------------------------------------------------------------------ */

/**
 * Remove silent ranges from a media clip. `silences` are [{ s, e }] in SOURCE
 * time (ms). The clip is split into the spoken parts which are then placed
 * back-to-back; clips after it on the same track move left.
 */
export function removeSilences(tl, clipId, silences, { padding_ms = 80 } = {}) {
  const found = findClip(tl, clipId);
  if (!found || found.track.locked) return tl;
  const { clip, track } = found;
  const speed = clip.speed || 1;
  const srcStart = clip.in_ms;
  const srcEnd = clip.in_ms + clip.duration_ms * speed;
  // Keep ranges = source range minus silences (shrunk by padding so words aren't clipped).
  const cuts = silences
    .map((r) => ({ s: Math.max(srcStart, r.s + padding_ms), e: Math.min(srcEnd, r.e - padding_ms) }))
    .filter((r) => r.e - r.s >= 150)
    .sort((a, b) => a.s - b.s);
  if (!cuts.length) return tl;
  const keeps = [];
  let cursor = srcStart;
  for (const c of cuts) {
    if (c.s > cursor) keeps.push({ s: cursor, e: c.s });
    cursor = Math.max(cursor, c.e);
  }
  if (srcEnd > cursor) keeps.push({ s: cursor, e: srcEnd });
  const pieces = [];
  let t = clip.start_ms;
  for (const k of keeps) {
    const dur = round((k.e - k.s) / speed);
    if (dur < MIN_CLIP_MS) continue;
    pieces.push({ ...clone(clip), id: pieces.length ? uid('clp') : clip.id, start_ms: t, duration_ms: dur, in_ms: round(k.s), keyframes: emptyKeyframes(), transition_in: pieces.length ? null : clip.transition_in });
    t += dur;
  }
  const removed = clip.duration_ms - (t - clip.start_ms);
  return mapTracks(tl, (tr) => {
    if (tr.id !== track.id) return tr;
    const others = tr.clips.filter((c) => c.id !== clipId).map((c) => (c.start_ms >= clipEnd(clip) ? { ...c, start_ms: c.start_ms - removed } : c));
    return { ...tr, clips: sortClips([...others, ...pieces]) };
  });
}

/* ------------------------------------------------------------------ */
/* Audio ducking (shared by preview and export)                        */
/* ------------------------------------------------------------------ */

/** Time ranges [{s,e}] (timeline ms) where voice/dialogue is playing. */
export function voiceRanges(tl) {
  const ranges = [];
  for (const t of tl.tracks) {
    if (t.muted) continue;
    const isVoice = t.type === 'audio' && t.role === 'voice';
    const isMainVideo = t.type === 'video' && t.role === 'main';
    if (!isVoice && !isMainVideo) continue;
    for (const c of t.clips) {
      if (c.kind === 'image' || c.kind === 'color' || (c.volume ?? 1) === 0) continue;
      ranges.push({ s: c.start_ms, e: clipEnd(c) });
    }
  }
  ranges.sort((a, b) => a.s - b.s);
  const merged = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r.s <= last.e) last.e = Math.max(last.e, r.e);
    else merged.push({ ...r });
  }
  return merged;
}

export function isDuckedAt(ranges, t) {
  return ranges.some((r) => t >= r.s && t < r.e);
}

/* ------------------------------------------------------------------ */
/* Serialization                                                       */
/* ------------------------------------------------------------------ */

export function serialize(tl) {
  return JSON.stringify(tl);
}

/** Parse + fill in any missing fields (safe for older saved projects). */
export function deserialize(json) {
  const raw = typeof json === 'string' ? JSON.parse(json) : json;
  const tl = { version: 1, canvas: { width: 1920, height: 1080, fps: 30, background: '#000000' }, tracks: [], markers: [], ...raw };
  tl.canvas = { width: 1920, height: 1080, fps: 30, background: '#000000', ...(raw.canvas || {}) };
  tl.tracks = (raw.tracks || []).map((t) => ({ locked: false, muted: false, hidden: false, ...t, clips: (t.clips || []).map((c) => createClip(c.kind, c)) }));
  tl.markers = raw.markers || [];
  return tl;
}

/** Basic sanity checks. Returns a list of problems (empty = OK). */
export function validate(tl) {
  const problems = [];
  for (const t of tl.tracks) {
    const clips = sortClips(t.clips);
    for (let i = 0; i < clips.length; i++) {
      const c = clips[i];
      if (c.duration_ms < MIN_CLIP_MS) problems.push(`Clip ${c.id} is too short`);
      if (c.start_ms < 0) problems.push(`Clip ${c.id} starts before 0`);
      if (i > 0 && c.start_ms < clipEnd(clips[i - 1])) problems.push(`Clips ${clips[i - 1].id} and ${c.id} overlap on ${t.name}`);
      if (!kindFitsTrack(c.kind, t.type)) problems.push(`Clip ${c.id} (${c.kind}) is on a ${t.type} track`);
    }
  }
  return problems;
}
