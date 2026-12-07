/**
 * Advarix Studio - browser media helpers:
 * file probing, thumbnails, waveforms, silence detection, audio extraction (WAV)
 * and uploads (Base44 storage, or Cloudflare R2/S3 for large files).
 */
import { base44 } from '@/api/base44Client';

/** Files bigger than this go to R2/S3 (if configured) instead of Base44 storage. */
export const BASE44_UPLOAD_LIMIT_MB = 45;

export function mediaTypeOf(file) {
  const t = file.type || '';
  if (t.startsWith('video/')) return 'video';
  if (t.startsWith('audio/')) return 'audio';
  if (t.startsWith('image/')) return 'image';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (['mp4', 'mov', 'webm', 'm4v', 'mkv'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'].includes(ext)) return 'audio';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return 'image';
  return null;
}

/** Read duration / size from a file or URL. */
export function probeMedia(src, type) {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  return new Promise((resolve) => {
    if (type === 'image') {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight, duration_ms: 5000 });
      img.onerror = () => resolve({ width: 0, height: 0, duration_ms: 5000 });
      img.src = url;
      return;
    }
    const el = document.createElement(type === 'audio' ? 'audio' : 'video');
    el.preload = 'metadata';
    el.muted = true;
    el.onloadedmetadata = () => {
      const duration_ms = Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : 0;
      resolve({ width: el.videoWidth || 0, height: el.videoHeight || 0, duration_ms });
    };
    el.onerror = () => resolve({ width: 0, height: 0, duration_ms: 0 });
    el.src = url;
  });
}

/** JPEG thumbnail Blob (320px wide) from a video/image file. */
export function makeThumbnail(file, type, at = 0.5) {
  const url = URL.createObjectURL(file);
  return new Promise((resolve) => {
    const draw = (source, w, h) => {
      const scale = 320 / Math.max(1, w);
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = Math.max(1, Math.round(h * scale));
      c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
      c.toBlob((b) => resolve(b), 'image/jpeg', 0.75);
    };
    if (type === 'image') {
      const img = new Image();
      img.onload = () => draw(img, img.naturalWidth, img.naturalHeight);
      img.onerror = () => resolve(null);
      img.src = url;
      return;
    }
    if (type !== 'video') return resolve(null);
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'auto';
    v.src = url;
    v.onloadeddata = () => {
      v.currentTime = Math.min(at, (v.duration || 1) / 2);
    };
    v.onseeked = () => draw(v, v.videoWidth, v.videoHeight);
    v.onerror = () => resolve(null);
  });
}

/** Decode the audio of a file/URL into an AudioBuffer (null if it has no audio). */
export async function decodeAudio(src) {
  try {
    const buf = typeof src === 'string' ? await (await fetch(src)).arrayBuffer() : await src.arrayBuffer();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const audio = await ctx.decodeAudioData(buf);
    ctx.close();
    return audio;
  } catch {
    return null;
  }
}

/** ~400 peak values (0..1) for drawing a waveform. */
export function waveformPeaks(audioBuffer, points = 400) {
  if (!audioBuffer) return [];
  const data = audioBuffer.getChannelData(0);
  const block = Math.max(1, Math.floor(data.length / points));
  const peaks = [];
  let max = 0;
  for (let i = 0; i < points; i++) {
    let p = 0;
    for (let j = i * block; j < Math.min(data.length, (i + 1) * block); j += 16) p = Math.max(p, Math.abs(data[j]));
    peaks.push(p);
    max = Math.max(max, p);
  }
  return peaks.map((p) => Math.round((p / (max || 1)) * 100) / 100);
}

/**
 * Find silent ranges (ms, source time). Runs entirely in the browser - no credits.
 * threshold_db: quieter than this counts as silence. min_ms: shortest silence to report.
 */
export function detectSilences(audioBuffer, { threshold_db = -38, min_ms = 600 } = {}) {
  if (!audioBuffer) return [];
  const data = audioBuffer.getChannelData(0);
  const rate = audioBuffer.sampleRate;
  const win = Math.floor(rate * 0.02); // 20ms windows
  const threshold = Math.pow(10, threshold_db / 20);
  const out = [];
  let silentStart = null;
  for (let i = 0; i < data.length; i += win) {
    let sum = 0;
    const end = Math.min(data.length, i + win);
    for (let j = i; j < end; j++) sum += data[j] * data[j];
    const rms = Math.sqrt(sum / Math.max(1, end - i));
    const t = (i / rate) * 1000;
    if (rms < threshold) {
      if (silentStart === null) silentStart = t;
    } else if (silentStart !== null) {
      if (t - silentStart >= min_ms) out.push({ s: Math.round(silentStart), e: Math.round(t) });
      silentStart = null;
    }
  }
  const total = (data.length / rate) * 1000;
  if (silentStart !== null && total - silentStart >= min_ms) out.push({ s: Math.round(silentStart), e: Math.round(total) });
  return out;
}

/**
 * Mono 16 kHz WAV of (part of) an AudioBuffer - small enough to send for
 * captions (about 1.9 MB per minute).
 */
export function audioBufferToWav(audioBuffer, { start_ms = 0, end_ms = null, sampleRate = 16000 } = {}) {
  const srcRate = audioBuffer.sampleRate;
  const startS = Math.floor((start_ms / 1000) * srcRate);
  const endS = Math.min(audioBuffer.length, end_ms ? Math.floor((end_ms / 1000) * srcRate) : audioBuffer.length);
  const ratio = srcRate / sampleRate;
  const outLen = Math.max(0, Math.floor((endS - startS) / ratio));
  const chans = audioBuffer.numberOfChannels;
  const pcm = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const idx = startS + Math.floor(i * ratio);
    let v = 0;
    for (let c = 0; c < chans; c++) v += audioBuffer.getChannelData(c)[idx] || 0;
    v /= chans;
    pcm[i] = Math.max(-1, Math.min(1, v)) * 0x7fff;
  }
  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);
  const w = (o, s) => [...s].forEach((ch, i) => view.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF');
  view.setUint32(4, 36 + pcm.length * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  w(36, 'data');
  view.setUint32(40, pcm.length * 2, true);
  new Int16Array(buffer, 44).set(pcm);
  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Upload a file. Small files go to Base44 storage. Large files go to R2/S3 via
 * a signed upload link from the `getUploadUrl` function (if configured).
 * onProgress(0..1) is called for R2 uploads.
 */
export async function uploadFile(file, { onProgress } = {}) {
  const sizeMb = file.size / (1024 * 1024);
  if (sizeMb > BASE44_UPLOAD_LIMIT_MB) {
    let signed = null;
    try {
      const res = await base44.functions.invoke('getUploadUrl', { filename: file.name, content_type: file.type || 'application/octet-stream', size_mb: sizeMb });
      signed = res?.data;
    } catch (e) {
      signed = null;
    }
    if (signed?.upload_url) {
      await putWithProgress(signed.upload_url, file, onProgress);
      return signed.public_url;
    }
    if (signed?.error) throw new Error(signed.error);
  }
  onProgress?.(0.1);
  const { file_url } = await base44.integrations.Core.UploadFile({ file });
  onProgress?.(1);
  return file_url;
}

function putWithProgress(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Upload failed - check your connection'));
    xhr.send(file);
  });
}

/** Import a local file as a MediaAsset (upload + probe + thumbnail + waveform). */
export async function importFile(file, { folder_id = null, source = 'upload', onProgress } = {}) {
  const type = mediaTypeOf(file);
  if (!type) throw new Error(`${file.name}: unsupported file type`);
  const [meta, thumb, audio] = await Promise.all([
    probeMedia(file, type),
    makeThumbnail(file, type),
    type === 'image' ? Promise.resolve(null) : file.size < 300 * 1024 * 1024 ? decodeAudio(file) : Promise.resolve(null),
  ]);
  const url = await uploadFile(file, { onProgress });
  let thumbnail_url = null;
  if (thumb) {
    try {
      thumbnail_url = (await base44.integrations.Core.UploadFile({ file: new File([thumb], 'thumb.jpg', { type: 'image/jpeg' }) })).file_url;
    } catch {
      thumbnail_url = null;
    }
  }
  return base44.entities.MediaAsset.create({
    name: file.name,
    type,
    source,
    folder_id,
    original_url: url,
    proxy_url: null,
    thumbnail_url: thumbnail_url || (type === 'image' ? url : null),
    waveform: audio ? waveformPeaks(audio) : [],
    duration_ms: meta.duration_ms,
    width: meta.width,
    height: meta.height,
    size_mb: Math.round((file.size / (1024 * 1024)) * 10) / 10,
    has_audio: type !== 'image' && !!audio,
    status: 'ready',
    tags: [],
  });
}

/** Format ms as m:ss.f */
export function fmtTime(ms, { frames = false, fps = 30 } = {}) {
  const neg = ms < 0;
  const a = Math.abs(ms);
  const m = Math.floor(a / 60000);
  const s = Math.floor((a % 60000) / 1000);
  const rest = frames ? `:${String(Math.floor(((a % 1000) / 1000) * fps)).padStart(2, '0')}` : `.${Math.floor((a % 1000) / 100)}`;
  return `${neg ? '-' : ''}${m}:${String(s).padStart(2, '0')}${rest}`;
}
