/** Advarix Studio - presets: aspect ratios, export presets, fonts, filters, caption styles. */

export const ASPECT_RATIOS = [
  { id: '16:9', label: 'Landscape 16:9', hint: 'YouTube, website', w: 16, h: 9 },
  { id: '9:16', label: 'Vertical 9:16', hint: 'TikTok, Reels, Shorts', w: 9, h: 16 },
  { id: '1:1', label: 'Square 1:1', hint: 'Instagram, Facebook feed', w: 1, h: 1 },
  { id: '4:5', label: 'Portrait 4:5', hint: 'Instagram/Facebook feed', w: 4, h: 5 },
  { id: '21:9', label: 'Cinema 21:9', hint: 'Widescreen, trailers', w: 21, h: 9 },
];

export const RESOLUTIONS = [
  { id: 'hd', label: '720p', short: 720 },
  { id: '1080', label: '1080p (Full HD)', short: 1080 },
  { id: '4k', label: '4K', short: 2160 },
];

export const FRAME_RATES = [24, 25, 30, 60];

/** Canvas size for an aspect ratio at a given short-side resolution. */
export function canvasSize(aspectId, short = 1080) {
  const ar = ASPECT_RATIOS.find((a) => a.id === aspectId) || ASPECT_RATIOS[0];
  const even = (v) => Math.round(v / 2) * 2;
  if (ar.w >= ar.h) return { width: even((ar.w / ar.h) * short), height: short };
  return { width: short, height: even((ar.h / ar.w) * short) };
}

export const EXPORT_PRESETS = [
  { id: 'youtube', label: 'YouTube', aspect: '16:9', resolution: '1080', fps: 30, format: 'mp4' },
  { id: 'youtube_4k', label: 'YouTube 4K', aspect: '16:9', resolution: '4k', fps: 30, format: 'mp4' },
  { id: 'tiktok', label: 'TikTok', aspect: '9:16', resolution: '1080', fps: 30, format: 'mp4' },
  { id: 'reels', label: 'Instagram Reels', aspect: '9:16', resolution: '1080', fps: 30, format: 'mp4' },
  { id: 'ig_feed', label: 'Instagram Feed', aspect: '4:5', resolution: '1080', fps: 30, format: 'mp4' },
  { id: 'shorts', label: 'YouTube Shorts', aspect: '9:16', resolution: '1080', fps: 30, format: 'mp4' },
  { id: 'facebook', label: 'Facebook', aspect: '1:1', resolution: '1080', fps: 30, format: 'mp4' },
  { id: 'custom', label: 'Custom', aspect: null, resolution: '1080', fps: 30, format: 'mp4' },
];

export const EXPORT_FORMATS = [
  { id: 'mp4', label: 'MP4 (H.264)', available: true },
  { id: 'gif', label: 'GIF', available: true },
  { id: 'mp3', label: 'MP3 (audio only)', available: true },
  { id: 'mov', label: 'MOV', available: false, note: 'Coming soon' },
  { id: 'h265', label: 'MP4 (H.265)', available: false, note: 'Coming soon' },
];

export const FONTS = ['Inter', 'Montserrat', 'Playfair Display', 'Bebas Neue', 'Roboto', 'Open Sans', 'Permanent Marker', 'Work Sans'];

/** Colour presets ("looks"). Values are added to the clip colour settings. */
export const FILTER_PRESETS = [
  { id: null, label: 'None', color: {} },
  { id: 'vivid', label: 'Vivid', color: { saturation: 35, contrast: 10 } },
  { id: 'warm', label: 'Golden', color: { temperature: 35, saturation: 10 } },
  { id: 'cool', label: 'Arctic', color: { temperature: -35 } },
  { id: 'bw', label: 'Mono', color: { saturation: -100, contrast: 15 } },
  { id: 'fade', label: 'Soft fade', color: { contrast: -25, brightness: 8, saturation: -15 } },
  { id: 'punch', label: 'Punch', color: { contrast: 30, saturation: 20 } },
  { id: 'night', label: 'Night', color: { brightness: -25, temperature: -20, contrast: 10 } },
  { id: 'film', label: 'Film', color: { contrast: 12, saturation: -20, temperature: 12, vignette: 35 } },
  { id: 'dream', label: 'Dream', color: { brightness: 10, blur: 1, saturation: 10 } },
];

export const TRANSITION_LABELS = {
  fade: 'Fade',
  slideLeft: 'Slide left',
  slideRight: 'Slide right',
  slideUp: 'Slide up',
  slideDown: 'Slide down',
  zoom: 'Zoom',
  wipeLeft: 'Wipe left',
  wipeRight: 'Wipe right',
  glitch: 'Glitch',
  dipBlack: 'Dip to black',
  dipWhite: 'Dip to white',
};

export const TEXT_ANIMATIONS = [
  { id: null, label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'slide', label: 'Slide up' },
  { id: 'pop', label: 'Pop' },
  { id: 'typewriter', label: 'Typewriter' },
];

export const TEXT_STYLES = [
  { id: 'title', label: 'Big title', style: { font: 'Montserrat', size: 110, weight: 800, color: '#ffffff', shadow: true } },
  { id: 'subtitle', label: 'Subtitle', style: { font: 'Inter', size: 56, weight: 500, color: '#ffffff', shadow: true } },
  { id: 'lower', label: 'Lower third', style: { font: 'Inter', size: 48, weight: 700, color: '#ffffff', bg: 'rgba(124,92,255,0.9)' }, transform: { y: 0.82 } },
  { id: 'cta', label: 'Call to action', style: { font: 'Montserrat', size: 64, weight: 800, color: '#111111', bg: 'rgba(250,204,21,1)' }, transform: { y: 0.75 } },
  { id: 'elegant', label: 'Elegant', style: { font: 'Playfair Display', size: 90, weight: 700, color: '#f5f0e6', shadow: true } },
  { id: 'poster', label: 'Poster', style: { font: 'Bebas Neue', size: 140, weight: 400, color: '#ffffff', outline: 4, outline_color: '#000000' } },
];

export const CAPTION_STYLES = [
  { id: 'highlight', label: 'Highlight word', style: { preset: 'highlight', font: 'Montserrat', size: 64, color: '#ffffff', highlight: '#facc15', bg: 'rgba(0,0,0,0.55)' } },
  { id: 'bold', label: 'Bold box', style: { preset: 'bold', font: 'Montserrat', size: 60, color: '#111111', highlight: '#111111', bg: 'rgba(255,255,255,0.95)' } },
  { id: 'minimal', label: 'Minimal', style: { preset: 'minimal', font: 'Inter', size: 48, color: '#ffffff', highlight: '#ffffff', bg: null } },
  { id: 'neon', label: 'Neon', style: { preset: 'highlight', font: 'Bebas Neue', size: 84, color: '#ffffff', highlight: '#22d3ee', bg: null } },
];

export const CAPTION_LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'fr', label: 'French' },
  { id: 'es', label: 'Spanish' },
  { id: 'pt', label: 'Portuguese' },
  { id: 'de', label: 'German' },
  { id: 'it', label: 'Italian' },
  { id: 'hi', label: 'Hindi' },
  { id: 'zh', label: 'Chinese' },
  { id: 'ar', label: 'Arabic' },
];

export const SHORTCUTS = [
  ['Space', 'Play / pause'],
  ['S', 'Split at playhead'],
  ['Delete / Backspace', 'Delete selected'],
  ['Shift + Delete', 'Ripple delete (close the gap)'],
  ['Ctrl/Cmd + Z', 'Undo'],
  ['Ctrl/Cmd + Shift + Z', 'Redo'],
  ['Ctrl/Cmd + C / V', 'Copy / paste'],
  ['Ctrl/Cmd + D', 'Duplicate'],
  ['Ctrl/Cmd + G', 'Group (Shift to ungroup)'],
  ['M', 'Add marker'],
  ['← / →', 'Move 1 frame (Shift = 1 second)'],
  ['Home / End', 'Go to start / end'],
  ['+ / -', 'Zoom timeline'],
  ['N', 'Snapping on/off'],
  ['?', 'Show shortcuts'],
];
