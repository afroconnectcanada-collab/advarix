/**
 * Advarix Studio - timeline -> Shotstack "Edit" JSON converter.
 * Used by the startRender backend function. Plain JavaScript with no imports,
 * so it runs in Base44 functions (Deno) and in Node unit tests.
 *
 * Shotstack docs: https://shotstack.io/docs/api/
 * IMPORTANT: test every effect in the Shotstack SANDBOX before going live.
 * Anything Shotstack can't do is returned in `warnings` (shown to the user).
 */

const ms = (v) => Math.round(v) / 1000; // ms -> seconds
const r3 = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* Fonts Shotstack has built in. Other fonts fall back to these (can be extended with `fonts`). */
const FONT_MAP = {
  Inter: 'Open Sans',
  'Open Sans': 'Open Sans',
  Montserrat: 'Montserrat ExtraBold',
  'Montserrat ExtraBold': 'Montserrat ExtraBold',
  Roboto: 'Roboto',
  'Work Sans': 'Work Sans',
  'Playfair Display': 'Roboto',
  'Bebas Neue': 'Montserrat ExtraBold',
  'Permanent Marker': 'Permanent Marker',
};

const TRANSITION_MAP = {
  fade: 'fade',
  slideLeft: 'slideLeft',
  slideRight: 'slideRight',
  slideUp: 'slideUp',
  slideDown: 'slideDown',
  zoom: 'zoom',
  wipeLeft: 'wipeLeft',
  wipeRight: 'wipeRight',
  glitch: 'fadeFast',
  dipBlack: 'fade',
  dipWhite: 'fade',
};

/** Output size for a resolution keyword, keeping the project's aspect ratio (even numbers). */
export function outputSize(canvas, resolution) {
  const shortSide = { sd: 480, hd: 720, '1080': 1080, '4k': 2160 }[resolution] || 1080;
  const { width, height } = canvas;
  const even = (v) => Math.max(2, Math.round(v / 2) * 2);
  if (width >= height) return { width: even((width / height) * shortSide), height: shortSide };
  return { width: shortSide, height: even((height / width) * shortSide) };
}

function valueAt(clip, prop, t) {
  const base = prop === 'volume' ? clip.volume ?? 1 : clip.transform?.[prop];
  const k = clip.keyframes?.[prop];
  if (!k || !k.length) return base;
  if (t <= k[0].t) return k[0].v;
  if (t >= k[k.length - 1].t) return k[k.length - 1].v;
  for (let i = 0; i < k.length - 1; i++) {
    if (t >= k[i].t && t <= k[i + 1].t) {
      const x = (t - k[i].t) / Math.max(1, k[i + 1].t - k[i].t);
      return k[i].v + (k[i + 1].v - k[i].v) * x;
    }
  }
  return base;
}

/** Keyframes -> Shotstack tween array, or a single static number. */
function tween(clip, prop, map = (v) => v) {
  const k = clip.keyframes?.[prop] || [];
  if (k.length < 2) return r3(map(valueAt(clip, prop, 0)));
  const out = [];
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i];
    const b = k[i + 1];
    if (b.t <= a.t) continue;
    out.push({
      from: r3(map(a.v)),
      to: r3(map(b.v)),
      start: ms(a.t),
      length: ms(b.t - a.t),
      interpolation: 'bezier',
      easing: b.ease === 'linear' ? 'linear' : b.ease === 'in' ? 'easeIn' : b.ease === 'out' ? 'easeOut' : 'easeInOut',
    });
  }
  return out.length ? out : r3(map(valueAt(clip, prop, 0)));
}

function filterFor(clip) {
  const c = clip.color || {};
  if (clip.filter === 'bw' || c.saturation <= -80) return 'greyscale';
  if (c.blur > 0) return 'blur';
  if (c.brightness >= 20) return 'lighten';
  if (c.brightness <= -20) return 'darken';
  if (c.contrast >= 20) return 'contrast';
  if (c.saturation <= -20) return 'muted';
  if (c.saturation >= 30 || clip.filter === 'vivid') return 'boost';
  return undefined;
}

/** Common visual clip properties. */
function visualProps(clip, warnings) {
  const t = clip.transform || {};
  const out = {
    start: ms(clip.start_ms),
    length: ms(clip.duration_ms),
    fit: clip.fit === 'cover' ? 'cover' : 'contain',
    position: 'center',
    offset: {
      x: tween(clip, 'x', (v) => v - 0.5),
      y: tween(clip, 'y', (v) => 0.5 - v),
    },
    scale: tween(clip, 'scale'),
    opacity: tween(clip, 'opacity'),
  };
  const rot = tween(clip, 'rotation');
  if (Array.isArray(rot) || rot) out.transform = { rotate: { angle: rot } };
  if (clip.transition_in?.type) out.transition = { in: TRANSITION_MAP[clip.transition_in.type] || 'fade' };
  const crop = clip.crop || {};
  if (crop.l || crop.r || crop.t || crop.b) out.crop = { left: crop.l || 0, right: crop.r || 0, top: crop.t || 0, bottom: crop.b || 0 };
  const f = filterFor(clip);
  if (f) out.filter = f;
  if (clip.color?.temperature) warnings.add('Colour temperature is shown in the preview only and is not exported yet.');
  if (clip.color?.vignette) warnings.add('Vignette is shown in the preview only and is not exported yet.');
  return out;
}

function textAsset(clip, canvas, trackStyle) {
  const st = { ...(trackStyle || {}), ...(clip.style || {}) };
  const size = Math.round(st.size || 64);
  const asset = {
    type: 'text',
    text: clip.text || '',
    font: { family: FONT_MAP[st.font] || 'Open Sans', color: st.color || '#ffffff', size, weight: st.weight || 700, lineHeight: 1.2 },
    alignment: { horizontal: st.align || 'center', vertical: 'center' },
    width: Math.round(canvas.width * 0.9),
    height: Math.round(size * 1.6 * Math.max(1, Math.ceil(((clip.text || '').length * size * 0.55) / (canvas.width * 0.9)))),
  };
  if (st.bg) asset.background = { color: toHex(st.bg), opacity: 0.6, padding: Math.round(size * 0.3), borderRadius: Math.round(size * 0.2) };
  if (st.outline) asset.stroke = { color: st.outline_color || '#000000', width: st.outline };
  return asset;
}

function toHex(c) {
  if (!c) return '#000000';
  if (c.startsWith('#')) return c.slice(0, 7);
  const m = c.match(/\d+(\.\d+)?/g);
  if (!m) return '#000000';
  return '#' + m.slice(0, 3).map((n) => clamp(Math.round(+n), 0, 255).toString(16).padStart(2, '0')).join('');
}

/** Split a music clip around voice ranges so it plays quieter under speech (ducking). */
function duckSegments(clip, ranges, duckTo) {
  const start = clip.start_ms;
  const end = clip.start_ms + clip.duration_ms;
  const cuts = new Set([start, end]);
  for (const r of ranges) {
    if (r.e <= start || r.s >= end) continue;
    cuts.add(Math.max(start, r.s));
    cuts.add(Math.min(end, r.e));
  }
  const pts = [...cuts].sort((a, b) => a - b);
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const s = pts[i];
    const e = pts[i + 1];
    if (e - s < 50) continue;
    const mid = (s + e) / 2;
    const ducked = ranges.some((r) => mid >= r.s && mid < r.e);
    segs.push({ s, e, factor: ducked ? duckTo : 1 });
  }
  return segs;
}

function voiceRanges(tl) {
  const out = [];
  for (const t of tl.tracks) {
    if (t.muted) continue;
    if (!((t.type === 'audio' && t.role === 'voice') || (t.type === 'video' && t.role === 'main'))) continue;
    for (const c of t.clips) if (c.kind !== 'image' && c.kind !== 'color' && (c.volume ?? 1) > 0) out.push({ s: c.start_ms, e: c.start_ms + c.duration_ms });
  }
  return out.sort((a, b) => a.s - b.s);
}

/**
 * Convert a timeline to a Shotstack edit.
 * @param {object} tl        Advarix timeline (see src/editor/timeline.js)
 * @param {object} opts      { format, resolution, fps, watermark, callbackUrl, duckTo }
 * @returns {{ edit: object, warnings: string[], duration_ms: number }}
 */
export function timelineToShotstack(tl, opts = {}) {
  const { format = 'mp4', resolution = '1080', fps, watermark = false, callbackUrl, duckTo = 0.25 } = opts;
  const warnings = new Set();
  const canvas = tl.canvas || { width: 1920, height: 1080, fps: 30 };
  const tracks = [];
  const ranges = voiceRanges(tl);
  let duration = 0;

  // Watermark goes on the top-most track.
  if (watermark) {
    const end = Math.max(1000, ...tl.tracks.flatMap((t) => t.clips.map((c) => c.start_ms + c.duration_ms)));
    tracks.push({
      clips: [
        {
          asset: { type: 'text', text: 'Made with Advarix Studio', font: { family: 'Open Sans', color: '#ffffff', size: Math.round(canvas.height * 0.025), weight: 600 }, alignment: { horizontal: 'right', vertical: 'bottom' }, width: Math.round(canvas.width * 0.5), height: Math.round(canvas.height * 0.06) },
          start: 0,
          length: ms(end),
          position: 'bottomRight',
          offset: { x: -0.02, y: 0.02 },
          opacity: 0.7,
        },
      ],
    });
  }

  for (const track of tl.tracks) {
    if (track.hidden && track.type !== 'audio') continue;
    const clips = [];
    for (const clip of track.clips) {
      duration = Math.max(duration, clip.start_ms + clip.duration_ms);
      const src = clip.export_src || clip.src;
      if (clip.reverse) warnings.add('Reversed clips play forwards in the export (reverse is not supported by the render service yet).');
      if (clip.chroma?.enabled && clip.kind !== 'video' && clip.kind !== 'image') continue;

      if (clip.kind === 'video') {
        const asset = { type: 'video', src, trim: ms(clip.in_ms || 0), volume: track.muted ? 0 : r3(clamp(valueAt(clip, 'volume', 0), 0, 1)) };
        if ((clip.speed || 1) !== 1) asset.speed = r3(clip.speed);
        if (clip.fade_in_ms && clip.fade_out_ms) asset.volumeEffect = 'fadeInFadeOut';
        else if (clip.fade_in_ms) asset.volumeEffect = 'fadeIn';
        else if (clip.fade_out_ms) asset.volumeEffect = 'fadeOut';
        const c = { asset, ...visualProps(clip, warnings) };
        if (clip.chroma?.enabled) c.asset.chromaKey = { color: clip.chroma.color, threshold: Math.round((clip.chroma.threshold ?? 0.35) * 250), halo: 100 };
        clips.push(c);
      } else if (clip.kind === 'image' || clip.kind === 'sticker') {
        clips.push({ asset: { type: 'image', src }, ...visualProps(clip, warnings) });
      } else if (clip.kind === 'color') {
        clips.push({
          asset: { type: 'shape', shape: 'rectangle', rectangle: { width: canvas.width, height: canvas.height }, fill: { color: toHex(clip.style?.color || '#000000'), opacity: 1 } },
          ...visualProps(clip, warnings),
        });
      } else if (clip.kind === 'text' || clip.kind === 'caption') {
        const c = { asset: textAsset(clip, canvas, track.type === 'captions' ? track.style : null), ...visualProps(clip, warnings) };
        if (track.type === 'captions') {
          c.offset = { x: 0, y: r3(0.5 - (track.style?.position ?? 0.8)) };
          c.scale = 1;
          if (track.style?.preset === 'highlight') warnings.add('Word-by-word caption highlighting is shown in the preview; the export shows the full caption line.');
        }
        if (clip.animation_in) c.transition = { ...(c.transition || {}), in: clip.animation_in === 'slide' ? 'slideUp' : clip.animation_in === 'pop' ? 'zoom' : 'fade' };
        if (clip.animation_out) c.transition = { ...(c.transition || {}), out: 'fade' };
        clips.push(c);
      } else if (clip.kind === 'audio') {
        const base = track.muted ? 0 : clamp(valueAt(clip, 'volume', 0), 0, 1);
        const segs = track.ducking ? duckSegments(clip, ranges, duckTo) : [{ s: clip.start_ms, e: clip.start_ms + clip.duration_ms, factor: 1 }];
        segs.forEach((sg, i) => {
          const asset = { type: 'audio', src, trim: ms((clip.in_ms || 0) + (sg.s - clip.start_ms) * (clip.speed || 1)), volume: r3(base * sg.factor) };
          if (i === 0 && clip.fade_in_ms) asset.effect = 'fadeIn';
          if (i === segs.length - 1 && clip.fade_out_ms) asset.effect = asset.effect ? 'fadeInFadeOut' : 'fadeOut';
          if ((clip.speed || 1) !== 1) asset.speed = r3(clip.speed);
          clips.push({ asset, start: ms(sg.s), length: ms(sg.e - sg.s) });
        });
      }
    }
    if (clips.length) tracks.push({ clips });
  }

  const output = { format };
  if (format === 'mp3') {
    // audio only
  } else if (format === 'gif') {
    output.size = outputSize(canvas, 'sd');
    output.fps = 12;
    if (duration > 15000) warnings.add('GIFs longer than 15 seconds can be very large.');
  } else {
    output.size = outputSize(canvas, resolution);
    output.fps = fps || canvas.fps || 30;
    output.quality = 'high';
  }

  const edit = { timeline: { background: canvas.background || '#000000', tracks }, output };
  if (callbackUrl) edit.callback = callbackUrl;
  return { edit, warnings: [...warnings], duration_ms: duration };
}
