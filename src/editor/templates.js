/**
 * Built-in starter templates. Each builds a timeline with placeholder text and
 * colour backgrounds that users replace with their own media.
 * Admins can add more templates in the Admin page (saved as Template records).
 */
import * as T from './timeline';
import { canvasSize } from './presets';

const txt = (text, start, dur, style = {}, extra = {}) =>
  T.createClip('text', { name: text.slice(0, 20), text, start_ms: start, duration_ms: dur, style: { font: 'Montserrat', size: 96, weight: 800, color: '#ffffff', shadow: true, align: 'center', ...style }, animation_in: 'pop', ...extra });
const bg = (color, start, dur, extra = {}) => T.createClip('color', { name: 'Background', start_ms: start, duration_ms: dur, style: { color }, ...extra });

function build(aspect, scenes) {
  const size = canvasSize(aspect, 1080);
  let tl = T.createTimeline({ ...size, fps: 30 });
  const main = tl.tracks.find((t) => t.role === 'main').id;
  const text = tl.tracks.find((t) => t.type === 'text').id;
  for (const s of scenes) {
    if (s.bg) tl = T.addClip(tl, main, s.bg);
    for (const x of s.texts || []) {
      // Use the first text track with room; otherwise add a new text track on top.
      let track = tl.tracks.find((t) => t.type === 'text' && !T.overlaps(t, x.start_ms, x.start_ms + x.duration_ms));
      if (!track) {
        tl = T.addTrack(tl, 'text', { index: 0 });
        track = tl.tracks[0];
      }
      tl = T.addClip(tl, track.id, x);
    }
  }
  void text;
  return tl;
}

export const BUILTIN_TEMPLATES = [
  {
    id: 'bt_intro',
    name: 'Bold intro',
    category: 'intro',
    aspect: '16:9',
    description: '5-second channel intro with your name.',
    build: (a = '16:9') => build(a, [{ bg: bg('#7c5cff', 0, 5000, { transition_in: { type: 'zoom', duration_ms: 600 } }), texts: [txt('YOUR CHANNEL', 300, 4500, { size: 130 })] }]),
  },
  {
    id: 'bt_sale',
    name: 'Flash sale',
    category: 'promo',
    aspect: '9:16',
    description: 'Vertical promo: offer, product, call to action.',
    build: (a = '9:16') =>
      build(a, [
        { bg: bg('#111827', 0, 3000), texts: [txt('FLASH SALE', 200, 2700, { size: 140, color: '#facc15' })] },
        { bg: bg('#ff5c8a', 3000, 3000, { transition_in: { type: 'slideLeft', duration_ms: 400 } }), texts: [txt('30% OFF\nEVERYTHING', 3200, 2700, { size: 120 })] },
        { bg: bg('#111827', 6000, 3000, { transition_in: { type: 'fade', duration_ms: 400 } }), texts: [txt('Shop now →', 6200, 2700, { size: 90, color: '#111111', bg: 'rgba(250,204,21,1)' })] },
      ]),
  },
  {
    id: 'bt_product',
    name: 'Product ad',
    category: 'product_ad',
    aspect: '1:1',
    description: 'Hook, 3 benefits, price and button. Drop your product clips on the main track.',
    build: (a = '1:1') =>
      build(a, [
        { bg: bg('#0f172a', 0, 2500), texts: [txt('Tired of ___?', 200, 2200, { size: 100 })] },
        { bg: bg('#1e293b', 2500, 2500, { transition_in: { type: 'wipeLeft', duration_ms: 400 } }), texts: [txt('✓ Benefit one', 2600, 2300, { size: 80 })] },
        { bg: bg('#1e293b', 5000, 2500, { transition_in: { type: 'wipeLeft', duration_ms: 400 } }), texts: [txt('✓ Benefit two', 5100, 2300, { size: 80 })] },
        { bg: bg('#1e293b', 7500, 2500, { transition_in: { type: 'wipeLeft', duration_ms: 400 } }), texts: [txt('✓ Benefit three', 7600, 2300, { size: 80 })] },
        { bg: bg('#7c5cff', 10000, 3000, { transition_in: { type: 'zoom', duration_ms: 500 } }), texts: [txt('Only $29.99\nBuy today', 10100, 2800, { size: 96 })] },
      ]),
  },
  {
    id: 'bt_social',
    name: 'Quote post',
    category: 'social',
    aspect: '4:5',
    description: 'Simple animated quote for feeds.',
    build: (a = '4:5') => build(a, [{ bg: bg('#f5f0e6', 0, 6000), texts: [txt('“Your best quote goes here.”', 300, 5500, { font: 'Playfair Display', color: '#1f2937', size: 88, shadow: false }, { animation_in: 'typewriter' })] }]),
  },
  {
    id: 'bt_slideshow',
    name: 'Photo slideshow',
    category: 'slideshow',
    aspect: '16:9',
    description: '5 slides with slow zoom. Replace the colours with your photos.',
    build: (a = '16:9') => {
      const colors = ['#334155', '#475569', '#64748b', '#475569', '#334155'];
      let tl = build(
        a,
        colors.map((c, i) => ({ bg: bg(c, i * 3000, 3000, { transition_in: i ? { type: 'fade', duration_ms: 500 } : null }), texts: [txt(`Photo ${i + 1}`, i * 3000 + 200, 2600, { size: 70, weight: 600 })] }))
      );
      for (const { clip } of T.allClips(tl)) if (clip.kind === 'color') tl = T.applyPanZoom(tl, clip.id, { from: 1, to: 1.12 });
      return tl;
    },
  },
  {
    id: 'bt_announce',
    name: 'Big announcement',
    category: 'announcement',
    aspect: '9:16',
    description: 'Teaser, reveal, date.',
    build: (a = '9:16') =>
      build(a, [
        { bg: bg('#000000', 0, 2000), texts: [txt('Something big is coming…', 200, 1800, { size: 72, weight: 600 })] },
        { bg: bg('#7c5cff', 2000, 3000, { transition_in: { type: 'dipWhite', duration_ms: 500 } }), texts: [txt('NEW LAUNCH', 2200, 2800, { size: 140 })] },
        { bg: bg('#000000', 5000, 2500, { transition_in: { type: 'fade', duration_ms: 300 } }), texts: [txt('June 1 · 7 PM', 5200, 2300, { size: 90, color: '#facc15' })] },
      ]),
  },
  {
    id: 'bt_event',
    name: 'Event promo',
    category: 'event',
    aspect: '1:1',
    description: 'Event name, date, location and tickets.',
    build: (a = '1:1') =>
      build(a, [
        { bg: bg('#1d1b4b', 0, 3000), texts: [txt('EVENT NAME', 200, 2800, { size: 120, color: '#22d3ee' })] },
        { bg: bg('#1d1b4b', 3000, 3000), texts: [txt('Sat, Aug 12\nToronto', 3100, 2900, { size: 90 })] },
        { bg: bg('#22d3ee', 6000, 2500, { transition_in: { type: 'zoom', duration_ms: 400 } }), texts: [txt('Get tickets', 6100, 2400, { size: 100, color: '#111111', shadow: false })] },
      ]),
  },
  {
    id: 'bt_testimonial',
    name: 'Customer review',
    category: 'promo',
    aspect: '9:16',
    description: 'Real customer quote + rating (use genuine reviews only).',
    build: (a = '9:16') =>
      build(a, [
        { bg: bg('#0b1020', 0, 6000), texts: [txt('★★★★★', 200, 5800, { size: 110, color: '#facc15' }, { transform: { y: 0.3 } }), txt('“Real customer review here.”\n- Customer name', 600, 5300, { size: 64, weight: 600 }, { transform: { y: 0.55 } })] },
      ]),
  },
  {
    id: 'bt_howto',
    name: 'How-to in 3 steps',
    category: 'social',
    aspect: '9:16',
    description: 'Step titles over your clips.',
    build: (a = '9:16') =>
      build(
        a,
        ['How to ___', 'Step 1', 'Step 2', 'Step 3'].map((t, i) => ({ bg: bg(i ? '#1f2937' : '#7c5cff', i * 3000, 3000, { transition_in: i ? { type: 'slideUp', duration_ms: 350 } : null }), texts: [txt(t, i * 3000 + 150, 2800, { size: i ? 90 : 110 }, { transform: { y: i ? 0.15 : 0.5 } })] }))
      ),
  },
  {
    id: 'bt_countdown',
    name: 'Countdown',
    category: 'intro',
    aspect: '16:9',
    description: '3-2-1 countdown.',
    build: (a = '16:9') => build(a, ['3', '2', '1', 'GO!'].map((t, i) => ({ bg: bg(['#ef4444', '#f59e0b', '#22c55e', '#7c5cff'][i], i * 1000, 1000), texts: [txt(t, i * 1000, 1000, { size: 300 })] }))),
  },
];
