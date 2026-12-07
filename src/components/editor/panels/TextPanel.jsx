/** Text styles, emoji stickers, shapes and library stickers/overlays. */
import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useEditor } from '@/editor/store';
import * as T from '@/editor/timeline';
import { TEXT_STYLES } from '@/editor/presets';
import { placeClip } from '@/editor/assets';

const EMOJI = ['🔥', '⭐', '❤️', '👉', '✅', '🎉', '💯', '😍', '😂', '👀', '🛒', '💸', '⚡', '📍', '🎁', '🚀'];
const SHAPES = ['#000000', '#ffffff', '#7c5cff', '#ff5c8a', '#facc15', '#22c55e', '#0ea5e9', '#111827'];

function add(clip) {
  const st = useEditor.getState();
  let id = null;
  st.apply((tl) => {
    // text: find a text track free at this time, or add one
    if (clip.kind === 'text') {
      let track = tl.tracks.find((t) => t.type === 'text' && !t.locked && !T.overlaps(t, clip.start_ms, clip.start_ms + clip.duration_ms));
      let out = tl;
      if (!track) {
        out = T.addTrack(out, 'text', { index: 0 });
        track = out.tracks[0];
      }
      id = clip.id;
      return T.addClip(out, track.id, clip);
    }
    const r = placeClip(tl, clip);
    id = r.clipId;
    return r.timeline;
  });
  if (id) st.select(id);
}

export default function TextPanel() {
  const playhead = useEditor((s) => s.playhead);
  const [library, setLibrary] = useState([]);
  useEffect(() => {
    base44.entities.LibraryAsset.filter({ is_published: true }, 'name', 200)
      .then((x) => setLibrary(x.filter((a) => a.kind === 'sticker' || a.kind === 'overlay')))
      .catch(() => setLibrary([]));
  }, []);
  return (
    <div className="h-full overflow-y-auto p-3 space-y-5">
      <section>
        <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">Text</h4>
        <div className="grid grid-cols-2 gap-2">
          {TEXT_STYLES.map((ts) => (
            <button
              key={ts.id}
              className="card h-16 flex items-center justify-center hover:border-brand px-2"
              onClick={() => add(T.createClip('text', { name: ts.label, text: ts.id === 'cta' ? 'Shop now' : ts.label, start_ms: playhead, duration_ms: 3000, style: { ...ts.style }, transform: ts.transform, animation_in: 'fade' }))}
            >
              <span style={{ fontFamily: ts.style.font, fontWeight: ts.style.weight, color: ts.style.bg ? ts.style.color : undefined, background: ts.style.bg || undefined }} className="text-sm px-1 rounded truncate">
                {ts.label}
              </span>
            </button>
          ))}
        </div>
      </section>
      <section>
        <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">Emoji stickers</h4>
        <div className="grid grid-cols-6 gap-1">
          {EMOJI.map((e) => (
            <button
              key={e}
              className="btn-ghost h-10 text-xl"
              onClick={() => add(T.createClip('text', { name: e, text: e, start_ms: playhead, duration_ms: 2500, style: { font: 'Inter', size: 180, weight: 400, color: '#ffffff', shadow: false }, transform: { x: 0.8, y: 0.2 }, animation_in: 'pop' }))}
              aria-label={`Add ${e}`}
            >
              {e}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">Colour backgrounds</h4>
        <div className="grid grid-cols-8 gap-1">
          {SHAPES.map((c) => (
            <button key={c} className="h-8 rounded border border-line" style={{ background: c }} aria-label={`Add ${c} background`} onClick={() => add(T.createClip('color', { name: 'Colour', start_ms: playhead, duration_ms: 3000, style: { color: c } }))} />
          ))}
        </div>
      </section>
      {library.length > 0 && (
        <section>
          <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">Stickers & overlays</h4>
          <div className="grid grid-cols-3 gap-2">
            {library.map((a) => (
              <button
                key={a.id}
                className="card p-1 hover:border-brand"
                title={`${a.name} · ${a.license_name || ''}`}
                onClick={() =>
                  add(T.createClip(a.kind === 'sticker' ? 'sticker' : 'image', { name: a.name, src: a.url, export_src: a.url, start_ms: playhead, duration_ms: 3000, thumb: a.preview_url || a.url, ...(a.kind === 'overlay' ? { fit: 'cover' } : {}) }))
                }
              >
                <img src={a.preview_url || a.url} alt={a.name} className="w-full aspect-square object-contain" loading="lazy" />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
