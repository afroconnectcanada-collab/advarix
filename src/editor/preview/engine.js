/**
 * Advarix Studio - Preview engine.
 * Draws the timeline at time t onto a <canvas> and keeps <video>/<audio>
 * elements in sync for playback. Target: 30+ fps for 1080p with a few layers.
 *
 * How it works
 *  - One media element per clip (pooled; created on demand, removed when unused).
 *  - While playing, a clock (performance.now) drives time; media elements play
 *    natively and are corrected only if they drift more than DRIFT_S.
 *  - While paused, media elements are seeked to the exact frame.
 *  - Effects use the canvas 2D filter API; chroma key uses pixel processing on a
 *    small offscreen canvas.
 */
import * as T from '../timeline';

const DRIFT_S = 0.2;
const PRELOAD_MS = 1500;

export class PreviewEngine {
  constructor(canvas, { onTime, onEnded } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.timeline = null;
    this.pool = new Map(); // clipId -> { el, src, kind, ready }
    this.images = new Map(); // src -> HTMLImageElement
    this.playing = false;
    this.time = 0;
    this.onTime = onTime;
    this.onEnded = onEnded;
    this._raf = null;
    this._clockStart = 0;
    this._timeStart = 0;
    this._lastEmit = 0;
    this.scratch = document.createElement('canvas'); // chroma key / effects
    this.duck = { ranges: [], factor: 0.25 };
    this.fpsSamples = [];
  }

  setTimeline(tl) {
    this.timeline = tl;
    if (tl) {
      if (this.canvas.width !== tl.canvas.width || this.canvas.height !== tl.canvas.height) {
        // Preview canvas at half resolution for 1080p+ to keep it smooth.
        const scale = Math.max(tl.canvas.width, tl.canvas.height) > 1920 ? 0.33 : 0.5;
        this.canvas.width = Math.round(tl.canvas.width * scale);
        this.canvas.height = Math.round(tl.canvas.height * scale);
      }
      this.duck.ranges = T.voiceRanges(tl);
    }
    if (!this.playing) this.render(this.time, false);
  }

  /* ---------------- media pool ---------------- */

  _media(clip) {
    let m = this.pool.get(clip.id);
    if (m && m.src === clip.src) return m;
    if (m) this._dispose(clip.id);
    const isVideo = clip.kind === 'video';
    const el = document.createElement(isVideo ? 'video' : 'audio');
    el.preload = 'auto';
    el.playsInline = true;
    el.crossOrigin = 'anonymous';
    m = { el, src: clip.src, kind: clip.kind, ready: false, corsRetry: false };
    el.addEventListener('loadeddata', () => {
      m.ready = true;
      if (!this.playing) this.render(this.time, false);
    });
    el.addEventListener('seeked', () => {
      if (!this.playing) this.render(this.time, false);
    });
    el.addEventListener('error', () => {
      // Some storage servers don't send CORS headers: retry without (chroma key won't work then).
      if (!m.corsRetry) {
        m.corsRetry = true;
        el.removeAttribute('crossorigin');
        el.src = clip.src;
      }
    });
    el.src = clip.src;
    this.pool.set(clip.id, m);
    return m;
  }

  _image(src) {
    let img = this.images.get(src);
    if (img) return img;
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => !this.playing && this.render(this.time, false);
    img.onerror = () => {
      if (img.crossOrigin) {
        img.crossOrigin = null;
        img.src = src + '';
      }
    };
    img.src = src;
    this.images.set(src, img);
    return img;
  }

  _dispose(id) {
    const m = this.pool.get(id);
    if (!m) return;
    try {
      m.el.pause();
      m.el.removeAttribute('src');
      m.el.load();
    } catch {
      /* ignore */
    }
    this.pool.delete(id);
  }

  /** Remove media for clips that no longer exist. */
  gc() {
    if (!this.timeline) return;
    const ids = new Set(T.allClips(this.timeline).map(({ clip }) => clip.id));
    for (const id of [...this.pool.keys()]) if (!ids.has(id)) this._dispose(id);
  }

  /* ---------------- playback ---------------- */

  play() {
    if (this.playing || !this.timeline) return;
    const dur = T.getDuration(this.timeline);
    if (this.time >= dur - 30) this.time = 0;
    this.playing = true;
    this._clockStart = performance.now();
    this._timeStart = this.time;
    const loop = (now) => {
      if (!this.playing) return;
      const t = this._timeStart + (now - this._clockStart);
      const end = T.getDuration(this.timeline);
      if (t >= end) {
        this.time = end;
        this.pause();
        this.render(end, false);
        this.onEnded?.();
        this.onTime?.(end);
        return;
      }
      this.time = t;
      const t0 = performance.now();
      this.render(t, true);
      this._sample(performance.now() - t0);
      if (now - this._lastEmit > 50) {
        this._lastEmit = now;
        this.onTime?.(t);
      }
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  pause() {
    this.playing = false;
    cancelAnimationFrame(this._raf);
    for (const m of this.pool.values()) m.el.pause();
  }

  seek(t) {
    this.time = Math.max(0, t);
    if (this.playing) {
      this._clockStart = performance.now();
      this._timeStart = this.time;
    } else this.render(this.time, false);
  }

  _sample(ms) {
    this.fpsSamples.push(ms);
    if (this.fpsSamples.length > 60) this.fpsSamples.shift();
  }

  /** Average render cost (ms per frame) - for the debug overlay / logging. */
  get renderCost() {
    const s = this.fpsSamples;
    return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0;
  }

  /* ---------------- rendering ---------------- */

  render(t, playing) {
    const tl = this.timeline;
    const { ctx, canvas } = this;
    if (!tl) return;
    const W = canvas.width;
    const H = canvas.height;
    const k = W / tl.canvas.width; // preview scale
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.filter = 'none';
    ctx.fillStyle = tl.canvas.background || '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    const active = T.getActiveClips(tl, t);
    const activeIds = new Set(active.map((a) => a.clip.id));

    // Sync audio/video elements (including hidden tracks' audio stays muted).
    for (const { track, clip } of T.allClips(tl)) {
      if (clip.kind !== 'video' && clip.kind !== 'audio') continue;
      const isActive = activeIds.has(clip.id);
      const upcoming = !isActive && clip.start_ms > t && clip.start_ms - t < PRELOAD_MS;
      if (!isActive && !upcoming) {
        const m = this.pool.get(clip.id);
        if (m && !m.el.paused) m.el.pause();
        continue;
      }
      const m = this._media(clip);
      if (upcoming) {
        const target = T.sourceTime(clip, 0) / 1000;
        if (Math.abs(m.el.currentTime - target) > 0.05 && m.el.paused) m.el.currentTime = target;
        continue;
      }
      this._syncMedia(m, track, clip, t, playing);
    }

    // Draw visual layers bottom -> top.
    for (const { track, clip, local_ms } of active) {
      if (track.hidden || track.type === 'audio') continue;
      ctx.save();
      try {
        this._drawClip(track, clip, local_ms, k);
      } catch (e) {
        // Never let one bad clip stop the preview.
        console.warn('Preview draw error', e);
      }
      ctx.restore();
    }
  }

  _syncMedia(m, track, clip, t, playing) {
    const el = m.el;
    const local = t - clip.start_ms;
    const target = T.sourceTime(clip, local) / 1000;
    const ducked = track.ducking && T.isDuckedAt(this.duck.ranges, t);
    const vol = T.volumeAt(clip, local) * (ducked ? this.duck.factor : 1);
    el.muted = track.muted || (track.hidden && track.type !== 'audio') || (track.type === 'audio' ? false : false);
    el.volume = Math.max(0, Math.min(1, vol));
    if (playing && !clip.reverse) {
      const rate = clip.speed || 1;
      if (el.playbackRate !== rate) el.playbackRate = Math.max(0.0625, Math.min(16, rate));
      if (el.paused) {
        el.currentTime = target;
        el.play().catch(() => {});
      } else if (Math.abs(el.currentTime - target) > DRIFT_S * rate) {
        el.currentTime = target;
      }
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - target) > 1 / 60) el.currentTime = target;
    }
  }

  _drawClip(track, clip, local, k) {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const tr = T.transformAt(clip, local);
    let alpha = tr.opacity ?? 1;
    let dx = 0;
    let dy = 0;
    let extraScale = 1;
    let wipe = null;
    let dip = null;

    // Transition in
    const p = T.transitionProgress(clip, local);
    if (p < 1 && clip.transition_in) {
      const e = 1 - Math.pow(1 - p, 3);
      switch (clip.transition_in.type) {
        case 'fade':
          alpha *= p;
          break;
        case 'slideLeft':
          dx = (1 - e) * W;
          break;
        case 'slideRight':
          dx = -(1 - e) * W;
          break;
        case 'slideUp':
          dy = (1 - e) * H;
          break;
        case 'slideDown':
          dy = -(1 - e) * H;
          break;
        case 'zoom':
          extraScale = 0.6 + 0.4 * e;
          alpha *= p;
          break;
        case 'wipeLeft':
          wipe = { from: 'right', p: e };
          break;
        case 'wipeRight':
          wipe = { from: 'left', p: e };
          break;
        case 'glitch':
          dx = (Math.random() - 0.5) * 40 * (1 - p);
          alpha *= p < 0.5 ? (Math.random() > 0.3 ? 1 : 0.3) : 1;
          break;
        case 'dipBlack':
        case 'dipWhite':
          dip = { color: clip.transition_in.type === 'dipBlack' ? '#000' : '#fff', a: 1 - p };
          break;
        default:
          alpha *= p;
      }
    }

    // Text animations
    if ((clip.kind === 'text' || clip.kind === 'caption') && clip.animation_in) {
      const ap = Math.min(1, local / 400);
      if (clip.animation_in === 'fade') alpha *= ap;
      if (clip.animation_in === 'slide') dy += (1 - ap) * H * 0.08;
      if (clip.animation_in === 'pop') extraScale *= 0.7 + 0.3 * (1 - Math.pow(1 - ap, 3)) + (ap < 1 ? 0.06 * Math.sin(ap * Math.PI) : 0);
    }
    if ((clip.kind === 'text' || clip.kind === 'caption') && clip.animation_out) {
      const left = clip.duration_ms - local;
      if (left < 300) alpha *= left / 300;
    }

    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    const cx = tr.x * W + dx;
    const cy = tr.y * H + dy;
    ctx.translate(cx, cy);
    ctx.rotate(((tr.rotation || 0) * Math.PI) / 180);
    const s = (tr.scale ?? 1) * extraScale;
    ctx.scale(s, s);

    if (wipe) {
      ctx.beginPath();
      const visW = W * wipe.p;
      if (wipe.from === 'left') ctx.rect(-W / 2, -H, visW, H * 2);
      else ctx.rect(W / 2 - visW, -H, visW, H * 2);
      ctx.clip();
    }

    ctx.filter = cssFilter(clip.color, k);

    if (clip.kind === 'video' || clip.kind === 'image' || clip.kind === 'sticker') {
      const source = clip.kind === 'video' ? this.pool.get(clip.id)?.el : this._image(clip.src);
      const sw = clip.kind === 'video' ? source?.videoWidth : source?.naturalWidth;
      const sh = clip.kind === 'video' ? source?.videoHeight : source?.naturalHeight;
      if (source && sw && sh) {
        const crop = clip.crop || {};
        const sx = sw * (crop.l || 0);
        const sy = sh * (crop.t || 0);
        const cw = sw * (1 - (crop.l || 0) - (crop.r || 0));
        const ch = sh * (1 - (crop.t || 0) - (crop.b || 0));
        const fit = clip.kind === 'sticker' ? 'contain-small' : clip.fit;
        const { w, h } = fitSize(cw, ch, W, H, fit);
        if (clip.chroma?.enabled) this._drawChroma(source, sx, sy, cw, ch, w, h, clip.chroma);
        else ctx.drawImage(source, sx, sy, cw, ch, -w / 2, -h / 2, w, h);
        ctx.filter = 'none';
        this._colorOverlays(clip.color, w, h);
      }
    } else if (clip.kind === 'color') {
      ctx.fillStyle = clip.style?.color || '#000';
      ctx.fillRect(-W / 2, -H / 2, W, H);
    } else if (clip.kind === 'text') {
      ctx.filter = 'none';
      drawText(ctx, clip.text, clip.style, k, W, clip.animation_in === 'typewriter' ? Math.min(1, local / Math.max(400, clip.text.length * 60)) : 1);
    } else if (clip.kind === 'caption') {
      ctx.filter = 'none';
      // Captions ignore the clip position: use the track style position.
      ctx.setTransform(1, 0, 0, 1, W / 2, (track.style?.position ?? 0.8) * H);
      drawCaption(ctx, clip, local, track.style || {}, k, W);
    }

    if (dip) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = dip.a;
      ctx.fillStyle = dip.color;
      ctx.fillRect(0, 0, W, H);
    }
  }

  _colorOverlays(color, w, h) {
    if (!color) return;
    const { ctx } = this;
    if (color.temperature) {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = Math.min(0.5, Math.abs(color.temperature) / 200);
      ctx.fillStyle = color.temperature > 0 ? '#ff9a3c' : '#3c8cff';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
    if (color.vignette) {
      ctx.save();
      const g = ctx.createRadialGradient(0, 0, Math.min(w, h) * 0.3, 0, 0, Math.max(w, h) * 0.7);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, color.vignette / 100)})`);
      ctx.fillStyle = g;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }

  _drawChroma(source, sx, sy, cw, ch, w, h, chroma) {
    const sc = this.scratch;
    const maxW = 640;
    const scale = Math.min(1, maxW / w);
    sc.width = Math.max(1, Math.round(w * scale));
    sc.height = Math.max(1, Math.round(h * scale));
    const sctx = sc.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(source, sx, sy, cw, ch, 0, 0, sc.width, sc.height);
    try {
      const img = sctx.getImageData(0, 0, sc.width, sc.height);
      const [kr, kg, kb] = hexToRgb(chroma.color || '#00ff00');
      const th = (chroma.threshold ?? 0.35) * 255 * 1.7;
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const dist = Math.sqrt((d[i] - kr) ** 2 + (d[i + 1] - kg) ** 2 + (d[i + 2] - kb) ** 2);
        if (dist < th) d[i + 3] = 0;
        else if (dist < th * 1.25) d[i + 3] = Math.round(((dist - th) / (th * 0.25)) * 255);
      }
      sctx.putImageData(img, 0, 0);
    } catch {
      // Canvas is "tainted" (no CORS) - show without keying.
    }
    this.ctx.drawImage(sc, -w / 2, -h / 2, w, h);
  }

  /** Current frame as a PNG/JPEG Blob (for thumbnails / freeze frame). */
  snapshot(type = 'image/jpeg') {
    return new Promise((resolve) => {
      try {
        this.canvas.toBlob((b) => resolve(b), type, 0.9);
      } catch {
        resolve(null);
      }
    });
  }

  destroy() {
    this.pause();
    for (const id of [...this.pool.keys()]) this._dispose(id);
    this.images.clear();
  }
}

/* ---------------- drawing helpers ---------------- */

function cssFilter(c, k) {
  if (!c) return 'none';
  const parts = [];
  if (c.brightness) parts.push(`brightness(${1 + c.brightness / 100})`);
  if (c.contrast) parts.push(`contrast(${1 + c.contrast / 100})`);
  if (c.saturation) parts.push(`saturate(${Math.max(0, 1 + c.saturation / 100)})`);
  if (c.blur) parts.push(`blur(${(c.blur * 0.4 * k * 2).toFixed(1)}px)`);
  return parts.length ? parts.join(' ') : 'none';
}

function fitSize(sw, sh, W, H, fit) {
  const ar = sw / sh;
  if (fit === 'contain-small') {
    const w = Math.min(W * 0.35, sw);
    return { w, h: w / ar };
  }
  const cover = fit === 'cover';
  let w = W;
  let h = W / ar;
  if ((cover && h < H) || (!cover && h > H)) {
    h = H;
    w = H * ar;
  }
  return { w, h };
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function wrapLines(ctx, text, maxWidth) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    const words = para.split(' ');
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && line) {
        out.push(line);
        line = w;
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

function drawText(ctx, text, style = {}, k, W, reveal = 1) {
  const size = (style.size || 64) * k;
  ctx.font = `${style.weight || 700} ${size}px "${style.font || 'Inter'}", sans-serif`;
  ctx.textAlign = style.align || 'center';
  ctx.textBaseline = 'middle';
  const shown = reveal < 1 ? String(text).slice(0, Math.floor(String(text).length * reveal)) : text;
  const lines = wrapLines(ctx, shown, W * 0.88);
  const lh = size * 1.2;
  const totalH = lines.length * lh;
  const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), 1);
  const xFor = () => (ctx.textAlign === 'left' ? -maxW / 2 : ctx.textAlign === 'right' ? maxW / 2 : 0);
  if (style.bg) {
    const pad = size * 0.35;
    ctx.fillStyle = style.bg;
    roundRect(ctx, -maxW / 2 - pad, -totalH / 2 - pad * 0.6, maxW + pad * 2, totalH + pad * 1.2, size * 0.25);
    ctx.fill();
  }
  if (style.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = size * 0.15;
    ctx.shadowOffsetY = size * 0.05;
  }
  lines.forEach((l, i) => {
    const y = -totalH / 2 + lh * i + lh / 2;
    if (style.outline) {
      ctx.lineWidth = style.outline * k * 2;
      ctx.strokeStyle = style.outline_color || '#000';
      ctx.lineJoin = 'round';
      ctx.strokeText(l, xFor(), y);
    }
    ctx.fillStyle = style.color || '#fff';
    ctx.fillText(l, xFor(), y);
  });
  ctx.shadowColor = 'transparent';
}

function drawCaption(ctx, clip, local, style, k, W) {
  const size = (style.size || 60) * k;
  ctx.font = `800 ${size}px "${style.font || 'Montserrat'}", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const words = clip.words?.length ? clip.words : String(clip.text || '').split(' ').map((w) => ({ w, s: 0, e: 0 }));
  const space = ctx.measureText(' ').width;
  // Lay out words into lines
  const maxW = W * 0.86;
  const lines = [[]];
  let lw = 0;
  for (const w of words) {
    const ww = ctx.measureText(w.w).width;
    if (lw + ww > maxW && lines[lines.length - 1].length) {
      lines.push([]);
      lw = 0;
    }
    lines[lines.length - 1].push({ ...w, width: ww });
    lw += ww + space;
  }
  const lh = size * 1.25;
  const totalH = lines.length * lh;
  if (style.bg) {
    const widest = Math.max(...lines.map((l) => l.reduce((a, w) => a + w.width + space, -space)));
    const pad = size * 0.3;
    ctx.fillStyle = style.bg;
    roundRect(ctx, -widest / 2 - pad, -totalH / 2 - pad * 0.5, widest + pad * 2, totalH + pad, size * 0.25);
    ctx.fill();
  }
  lines.forEach((line, li) => {
    const lineW = line.reduce((a, w) => a + w.width + space, -space);
    let x = -lineW / 2;
    const y = -totalH / 2 + li * lh + lh / 2;
    for (const w of line) {
      const on = style.preset !== 'minimal' && clip.words?.length && local >= w.s && local < w.e;
      if (!style.bg) {
        ctx.lineWidth = size * 0.12;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineJoin = 'round';
        ctx.strokeText(w.w, x, y);
      }
      ctx.fillStyle = on ? style.highlight || '#facc15' : style.color || '#fff';
      if (on && style.preset === 'highlight') {
        ctx.save();
        ctx.translate(x + w.width / 2, y);
        ctx.scale(1.08, 1.08);
        ctx.fillText(w.w, -w.width / 2, 0);
        ctx.restore();
      } else ctx.fillText(w.w, x, y);
      x += w.width + space;
    }
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
