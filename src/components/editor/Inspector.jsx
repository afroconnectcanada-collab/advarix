/** Properties inspector for the selected clip (or the captions track / project). */
import { useState } from 'react';
import { Diamond, RotateCcw, Rewind, Snowflake, Captions as CaptionsIcon } from 'lucide-react';
import { useEditor, useSelectedClip } from '@/editor/store';
import * as T from '@/editor/timeline';
import { FONTS, FILTER_PRESETS, TEXT_ANIMATIONS, TRANSITION_LABELS, CAPTION_STYLES, TEXT_STYLES } from '@/editor/presets';
import { Slider, Toggle, Select } from '@/components/ui';
import { fmtTime } from '@/editor/media';

export default function Inspector({ onFreezeFrame }) {
  const found = useSelectedClip();
  const selection = useEditor((s) => s.selection);
  const timeline = useEditor((s) => s.timeline);
  const [tab, setTab] = useState('basic');

  if (!found) {
    return (
      <div className="h-full overflow-y-auto p-4 text-sm" data-tour="inspector">
        <h3 className="font-semibold mb-2">Project</h3>
        {selection.length > 1 ? (
          <p className="text-muted">{selection.length} clips selected. Drag to move them together, or press Ctrl/Cmd+G to group.</p>
        ) : (
          <p className="text-muted mb-4">Select a clip on the timeline to edit it here.</p>
        )}
        <ProjectSettings timeline={timeline} />
      </div>
    );
  }
  const { clip, track } = found;
  const isVisual = ['video', 'image', 'sticker', 'color', 'text'].includes(clip.kind) && track.type !== 'audio';
  const hasAudio = clip.kind === 'audio' || clip.kind === 'video';
  const tabs = [
    ['basic', 'Basic'],
    ...(isVisual ? [['animate', 'Animate'], ['color', 'Color']] : []),
    ...(hasAudio ? [['audio', 'Audio']] : []),
  ];

  return (
    <div className="h-full flex flex-col" data-tour="inspector">
      <div className="px-4 pt-3 pb-2 border-b border-line">
        <div className="text-xs text-muted capitalize">{clip.kind} clip</div>
        <div className="font-semibold truncate">{clip.kind === 'text' || clip.kind === 'caption' ? clip.text : clip.name}</div>
        <div className="text-[11px] text-muted mt-0.5">
          {fmtTime(clip.start_ms)} → {fmtTime(T.clipEnd(clip))} ({fmtTime(clip.duration_ms)})
        </div>
        {track.locked && <div className="text-[11px] text-amber-400 mt-1">This track is locked.</div>}
      </div>
      <div className="flex gap-1 px-2 pt-2" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`btn-ghost h-7 px-2 text-xs ${tab === id ? 'bg-panel2 text-ink' : 'text-muted'}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
        {tab === 'basic' && <BasicTab clip={clip} track={track} onFreezeFrame={onFreezeFrame} />}
        {tab === 'animate' && <AnimateTab clip={clip} />}
        {tab === 'color' && <ColorTab clip={clip} />}
        {tab === 'audio' && <AudioTab clip={clip} />}
      </div>
    </div>
  );
}

/* ---------- helpers ---------- */
const ed = () => useEditor.getState();
const live = (fn) => ed().apply(fn, { history: false });
const commitStart = () => ed().beginGesture();

/** Slider that records ONE undo step per drag. */
function HSlider({ label, value, onLive, ...rest }) {
  const [dragging, setDragging] = useState(false);
  return (
    <Slider
      label={label}
      value={value}
      onChange={(v) => {
        if (!dragging) {
          commitStart();
          setDragging(true);
        }
        onLive(v);
      }}
      onCommit={() => setDragging(false)}
      {...rest}
    />
  );
}

function KeyframeButton({ clip, prop }) {
  const playhead = useEditor((s) => s.playhead);
  const local = Math.round(playhead - clip.start_ms);
  const inside = local >= 0 && local <= clip.duration_ms;
  const list = clip.keyframes?.[prop] || [];
  const here = list.find((k) => Math.abs(k.t - local) < 34);
  return (
    <button
      className={`btn-icon h-6 w-6 ${here ? 'text-brand' : list.length ? 'text-brand/60' : ''}`}
      disabled={!inside}
      title={here ? 'Remove keyframe here' : 'Add keyframe at playhead'}
      onClick={() => {
        if (here) ed().apply((tl) => T.removeKeyframe(tl, clip.id, prop, here.t));
        else ed().apply((tl) => T.setKeyframe(tl, clip.id, prop, local, T.valueAt(clip, prop, local)));
      }}
    >
      <Diamond size={12} fill={here ? 'currentColor' : 'none'} />
    </button>
  );
}

/** Property slider: edits the keyframe at the playhead if the property is animated, else the static value. */
function PropSlider({ clip, prop, label, min, max, step, format }) {
  const playhead = useEditor((s) => s.playhead);
  const local = Math.round(playhead - clip.start_ms);
  const animated = (clip.keyframes?.[prop] || []).length > 0;
  const value = animated ? T.valueAt(clip, prop, Math.max(0, Math.min(local, clip.duration_ms))) : prop === 'volume' ? clip.volume : clip.transform[prop];
  const setV = (v) =>
    live((tl) => {
      if (animated && local >= 0 && local <= clip.duration_ms) return T.setKeyframe(tl, clip.id, prop, local, v);
      return prop === 'volume' ? T.updateClip(tl, clip.id, { volume: v }) : T.updateClip(tl, clip.id, { transform: { [prop]: v } });
    });
  return (
    <div className="flex items-end gap-1">
      <div className="flex-1">
        <HSlider label={label + (animated ? ' ◆' : '')} value={value} min={min} max={max} step={step} onLive={setV} format={format} />
      </div>
      <KeyframeButton clip={clip} prop={prop} />
    </div>
  );
}

/* ---------- tabs ---------- */

function BasicTab({ clip, track, onFreezeFrame }) {
  const isMedia = clip.kind === 'video' || clip.kind === 'audio';
  return (
    <>
      {(clip.kind === 'text' || clip.kind === 'caption') && <TextEditor clip={clip} track={track} />}
      {clip.kind === 'color' && (
        <label className="flex items-center justify-between">
          <span>Colour</span>
          <input type="color" value={clip.style?.color || '#000000'} onChange={(e) => ed().apply((tl) => T.updateClip(tl, clip.id, { style: { color: e.target.value } }))} />
        </label>
      )}
      {track.type !== 'audio' && clip.kind !== 'caption' && (
        <section className="space-y-3">
          <h4 className="text-xs font-semibold text-muted uppercase tracking-wide">Position & size</h4>
          <PropSlider clip={clip} prop="x" label="Horizontal" min={-0.5} max={1.5} step={0.005} format={(v) => `${Math.round((v - 0.5) * 100)}%`} />
          <PropSlider clip={clip} prop="y" label="Vertical" min={-0.5} max={1.5} step={0.005} format={(v) => `${Math.round((v - 0.5) * 100)}%`} />
          <PropSlider clip={clip} prop="scale" label="Scale" min={0.1} max={4} step={0.01} format={(v) => `${Math.round(v * 100)}%`} />
          <PropSlider clip={clip} prop="rotation" label="Rotation" min={-180} max={180} step={1} format={(v) => `${Math.round(v)}°`} />
          <PropSlider clip={clip} prop="opacity" label="Opacity" min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} />
          {(clip.kind === 'video' || clip.kind === 'image') && (
            <Select
              label="Fit"
              value={clip.fit}
              onChange={(v) => ed().apply((tl) => T.updateClip(tl, clip.id, { fit: v }))}
              options={[
                { value: 'contain', label: 'Fit (show everything)' },
                { value: 'cover', label: 'Fill (crop edges)' },
              ]}
            />
          )}
          <button className="btn-ghost h-7 text-xs" onClick={() => ed().apply((tl) => T.updateClip(tl, clip.id, { transform: T.defaultTransform(), keyframes: T.emptyKeyframes(), crop: { l: 0, t: 0, r: 0, b: 0 } }))}>
            <RotateCcw size={13} /> Reset position
          </button>
        </section>
      )}
      {(clip.kind === 'video' || clip.kind === 'image') && track.type !== 'audio' && (
        <section className="space-y-3">
          <h4 className="text-xs font-semibold text-muted uppercase tracking-wide">Crop</h4>
          {[
            ['l', 'Left'],
            ['r', 'Right'],
            ['t', 'Top'],
            ['b', 'Bottom'],
          ].map(([k, label]) => (
            <HSlider key={k} label={label} value={clip.crop?.[k] || 0} min={0} max={0.45} step={0.005} format={(v) => `${Math.round(v * 100)}%`} onLive={(v) => live((tl) => T.updateClip(tl, clip.id, { crop: { [k]: v } }))} />
          ))}
          <button className="btn-secondary h-8 text-xs w-full" onClick={() => ed().apply((tl) => T.applyPanZoom(tl, clip.id, { from: 1, to: 1.15 }))}>
            Pan & zoom (slow zoom in)
          </button>
        </section>
      )}
      {isMedia && (
        <section className="space-y-3">
          <h4 className="text-xs font-semibold text-muted uppercase tracking-wide">Speed</h4>
          <div className="flex flex-wrap gap-1">
            {[0.25, 0.5, 1, 1.5, 2, 4].map((s) => (
              <button key={s} className={`btn-secondary h-7 px-2 text-xs ${clip.speed === s ? 'ring-2 ring-brand' : ''}`} onClick={() => ed().apply((tl) => T.setSpeed(tl, clip.id, s))}>
                {s}x
              </button>
            ))}
          </div>
          <Toggle label="Reverse" checked={!!clip.reverse} onChange={(v) => ed().apply((tl) => T.updateClip(tl, clip.id, { reverse: v }))} />
          {clip.reverse && <p className="text-[11px] text-muted">Reverse is shown in the preview. The cloud export plays this clip forwards for now.</p>}
          {clip.kind === 'video' && (
            <button className="btn-secondary h-8 text-xs w-full" onClick={onFreezeFrame}>
              <Snowflake size={13} /> Freeze frame at playhead (3s)
            </button>
          )}
        </section>
      )}
      {track.type !== 'audio' && clip.kind !== 'caption' && (
        <section className="space-y-2">
          <h4 className="text-xs font-semibold text-muted uppercase tracking-wide">Transition in</h4>
          <Select
            value={clip.transition_in?.type || ''}
            onChange={(v) => ed().apply((tl) => T.updateClip(tl, clip.id, { transition_in: v ? { type: v, duration_ms: clip.transition_in?.duration_ms || 500 } : null }))}
            options={[{ value: '', label: 'None' }, ...Object.entries(TRANSITION_LABELS).map(([value, label]) => ({ value, label }))]}
          />
          {clip.transition_in && (
            <HSlider label="Duration" value={clip.transition_in.duration_ms} min={100} max={Math.min(3000, clip.duration_ms)} step={50} format={(v) => `${(v / 1000).toFixed(2)}s`} onLive={(v) => live((tl) => T.updateClip(tl, clip.id, { transition_in: { ...clip.transition_in, duration_ms: v } }))} />
          )}
        </section>
      )}
    </>
  );
}

function TextEditor({ clip, track }) {
  const isCaption = clip.kind === 'caption';
  const style = isCaption ? track.style || {} : clip.style || {};
  const setStyle = (patch) =>
    ed().apply((tl) => (isCaption ? T.updateTrack(tl, track.id, { style: { ...style, ...patch } }) : T.updateClip(tl, clip.id, { style: patch })));
  return (
    <section className="space-y-3">
      <label className="block">
        <span className="label">{isCaption ? 'Caption text' : 'Text'}</span>
        <textarea
          className="input h-20 py-2 resize-y"
          value={clip.text}
          onFocus={commitStart}
          onChange={(e) => live((tl) => T.updateClip(tl, clip.id, { text: e.target.value, ...(isCaption ? { words: reflowWords(clip, e.target.value) } : {}) }))}
        />
      </label>
      {isCaption && (
        <>
          <div className="flex items-center gap-2 text-xs text-muted">
            <CaptionsIcon size={14} /> Style applies to the whole captions track.
          </div>
          <div className="grid grid-cols-2 gap-1">
            {CAPTION_STYLES.map((cs) => (
              <button key={cs.id} className={`btn-secondary h-8 text-xs ${style.preset === cs.style.preset && style.font === cs.style.font ? 'ring-2 ring-brand' : ''}`} onClick={() => setStyle(cs.style)}>
                {cs.label}
              </button>
            ))}
          </div>
          <HSlider label="Position" value={style.position ?? 0.8} min={0.1} max={0.92} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onLive={(v) => live((tl) => T.updateTrack(tl, track.id, { style: { ...style, position: v } }))} />
        </>
      )}
      {!isCaption && (
        <div className="grid grid-cols-2 gap-1">
          {TEXT_STYLES.map((ts) => (
            <button key={ts.id} className="btn-secondary h-8 text-xs" onClick={() => ed().apply((tl) => T.updateClip(tl, clip.id, { style: ts.style, ...(ts.transform ? { transform: ts.transform } : {}) }))}>
              {ts.label}
            </button>
          ))}
        </div>
      )}
      <Select label="Font" value={style.font} onChange={(v) => setStyle({ font: v })} options={FONTS.map((f) => ({ value: f, label: f }))} />
      <HSlider label="Size" value={style.size || 64} min={16} max={300} step={1} onLive={(v) => (isCaption ? live((tl) => T.updateTrack(tl, track.id, { style: { ...style, size: v } })) : live((tl) => T.updateClip(tl, clip.id, { style: { size: v } })))} />
      <div className="grid grid-cols-2 gap-3">
        <label className="flex items-center justify-between text-xs">
          Colour <input type="color" value={style.color || '#ffffff'} onChange={(e) => setStyle({ color: e.target.value })} />
        </label>
        {isCaption ? (
          <label className="flex items-center justify-between text-xs">
            Highlight <input type="color" value={style.highlight || '#facc15'} onChange={(e) => setStyle({ highlight: e.target.value })} />
          </label>
        ) : (
          <label className="flex items-center justify-between text-xs">
            Box
            <input type="color" value={rgbToHex(style.bg) || '#000000'} onChange={(e) => setStyle({ bg: e.target.value })} />
          </label>
        )}
      </div>
      {!isCaption && (
        <>
          <div className="flex gap-1">
            {['left', 'center', 'right'].map((a) => (
              <button key={a} className={`btn-secondary h-7 flex-1 text-xs capitalize ${style.align === a ? 'ring-2 ring-brand' : ''}`} onClick={() => setStyle({ align: a })}>
                {a}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Toggle label="Shadow" checked={!!style.shadow} onChange={(v) => setStyle({ shadow: v })} />
          </div>
          <div className="flex gap-2 items-center">
            <Toggle label="Box behind text" checked={!!style.bg} onChange={(v) => setStyle({ bg: v ? 'rgba(0,0,0,0.6)' : null })} />
          </div>
          <HSlider label="Outline" value={style.outline || 0} min={0} max={12} step={1} onLive={(v) => live((tl) => T.updateClip(tl, clip.id, { style: { outline: v } }))} />
          <Select label="Animation in" value={clip.animation_in} onChange={(v) => ed().apply((tl) => T.updateClip(tl, clip.id, { animation_in: v }))} options={TEXT_ANIMATIONS.map((a) => ({ value: a.id, label: a.label }))} />
          <Toggle label="Fade out at end" checked={!!clip.animation_out} onChange={(v) => ed().apply((tl) => T.updateClip(tl, clip.id, { animation_out: v ? 'fade' : null }))} />
        </>
      )}
    </section>
  );
}

function reflowWords(clip, text) {
  // Spread edited words evenly across the caption's duration.
  const words = text.split(/\s+/).filter(Boolean);
  const each = clip.duration_ms / Math.max(1, words.length);
  return words.map((w, i) => ({ w, s: Math.round(i * each), e: Math.round((i + 1) * each) }));
}

function rgbToHex(c) {
  if (!c) return null;
  if (c.startsWith('#')) return c.slice(0, 7);
  const m = c.match(/\d+/g);
  if (!m) return null;
  return '#' + m.slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join('');
}

function AnimateTab({ clip }) {
  const props = ['x', 'y', 'scale', 'rotation', 'opacity'];
  const count = props.reduce((a, p) => a + (clip.keyframes?.[p]?.length || 0), 0);
  return (
    <section className="space-y-3">
      <p className="text-xs text-muted">
        Move the playhead, then press ◆ next to a property to add a keyframe. Change the value at another time to animate between them. {count} keyframe{count === 1 ? '' : 's'} on this clip.
      </p>
      <PropSlider clip={clip} prop="x" label="Horizontal" min={-0.5} max={1.5} step={0.005} format={(v) => `${Math.round((v - 0.5) * 100)}%`} />
      <PropSlider clip={clip} prop="y" label="Vertical" min={-0.5} max={1.5} step={0.005} format={(v) => `${Math.round((v - 0.5) * 100)}%`} />
      <PropSlider clip={clip} prop="scale" label="Scale" min={0.1} max={4} step={0.01} format={(v) => `${Math.round(v * 100)}%`} />
      <PropSlider clip={clip} prop="rotation" label="Rotation" min={-180} max={180} step={1} format={(v) => `${Math.round(v)}°`} />
      <PropSlider clip={clip} prop="opacity" label="Opacity" min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} />
      {count > 0 && (
        <button className="btn-ghost h-7 text-xs text-danger" onClick={() => ed().apply((tl) => props.reduce((a, p) => T.clearKeyframes(a, clip.id, p), tl))}>
          Remove all keyframes
        </button>
      )}
    </section>
  );
}

function ColorTab({ clip }) {
  const c = clip.color || {};
  const set = (k) => (v) => live((tl) => T.updateClip(tl, clip.id, { color: { [k]: v } }));
  return (
    <>
      <section className="space-y-2">
        <h4 className="text-xs font-semibold text-muted uppercase tracking-wide">Looks</h4>
        <div className="grid grid-cols-3 gap-1">
          {FILTER_PRESETS.map((f) => (
            <button
              key={String(f.id)}
              className={`btn-secondary h-8 px-1 text-[11px] ${clip.filter === f.id ? 'ring-2 ring-brand' : ''}`}
              onClick={() => ed().apply((tl) => T.updateClip(tl, clip.id, { filter: f.id, color: { ...T.defaultColor(), ...f.color } }))}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>
      <section className="space-y-3">
        <h4 className="text-xs font-semibold text-muted uppercase tracking-wide">Adjust</h4>
        <HSlider label="Brightness" value={c.brightness || 0} min={-100} max={100} onLive={set('brightness')} />
        <HSlider label="Contrast" value={c.contrast || 0} min={-100} max={100} onLive={set('contrast')} />
        <HSlider label="Saturation" value={c.saturation || 0} min={-100} max={100} onLive={set('saturation')} />
        <HSlider label="Temperature" value={c.temperature || 0} min={-100} max={100} onLive={set('temperature')} />
        <HSlider label="Blur" value={c.blur || 0} min={0} max={20} onLive={set('blur')} />
        <HSlider label="Vignette" value={c.vignette || 0} min={0} max={100} onLive={set('vignette')} />
      </section>
      {(clip.kind === 'video' || clip.kind === 'image') && (
        <section className="space-y-3">
          <h4 className="text-xs font-semibold text-muted uppercase tracking-wide">Green screen</h4>
          <Toggle label="Remove background colour" checked={!!clip.chroma?.enabled} onChange={(v) => ed().apply((tl) => T.updateClip(tl, clip.id, { chroma: { enabled: v } }))} />
          {clip.chroma?.enabled && (
            <>
              <label className="flex items-center justify-between text-xs">
                Key colour <input type="color" value={clip.chroma.color} onChange={(e) => ed().apply((tl) => T.updateClip(tl, clip.id, { chroma: { color: e.target.value } }))} />
              </label>
              <HSlider label="Strength" value={clip.chroma.threshold} min={0.05} max={0.8} step={0.01} onLive={(v) => live((tl) => T.updateClip(tl, clip.id, { chroma: { threshold: v } }))} />
              <p className="text-[11px] text-muted">Tip: put the green-screen clip on an Overlay track above your background.</p>
            </>
          )}
        </section>
      )}
    </>
  );
}

function AudioTab({ clip }) {
  return (
    <section className="space-y-3">
      <PropSlider clip={clip} prop="volume" label="Volume" min={0} max={2} step={0.01} format={(v) => `${Math.round(v * 100)}%`} />
      <HSlider label="Fade in" value={clip.fade_in_ms || 0} min={0} max={Math.min(5000, clip.duration_ms)} step={50} format={(v) => `${(v / 1000).toFixed(1)}s`} onLive={(v) => live((tl) => T.updateClip(tl, clip.id, { fade_in_ms: v }))} />
      <HSlider label="Fade out" value={clip.fade_out_ms || 0} min={0} max={Math.min(5000, clip.duration_ms)} step={50} format={(v) => `${(v / 1000).toFixed(1)}s`} onLive={(v) => live((tl) => T.updateClip(tl, clip.id, { fade_out_ms: v }))} />
      <button className="btn-secondary h-8 text-xs w-full" onClick={() => ed().apply((tl) => T.updateClip(tl, clip.id, { volume: 0 }))}>
        <Rewind size={13} className="rotate-90" /> Mute this clip
      </button>
      <p className="text-[11px] text-muted">Music tracks with “Auto-duck” lower automatically while someone is speaking. Turn it on in the Audio panel.</p>
    </section>
  );
}

function ProjectSettings({ timeline }) {
  return (
    <div className="space-y-3">
      <div className="text-xs text-muted">
        {timeline.canvas.width}×{timeline.canvas.height} · {timeline.canvas.fps} fps · {fmtTime(T.getDuration(timeline))}
      </div>
      <label className="flex items-center justify-between">
        <span>Background colour</span>
        <input type="color" value={timeline.canvas.background || '#000000'} onChange={(e) => ed().apply((tl) => ({ ...tl, canvas: { ...tl.canvas, background: e.target.value } }))} />
      </label>
      <Select
        label="Frame rate"
        value={String(timeline.canvas.fps)}
        onChange={(v) => ed().apply((tl) => ({ ...tl, canvas: { ...tl.canvas, fps: Number(v) } }))}
        options={[24, 25, 30, 60].map((f) => ({ value: String(f), label: `${f} fps` }))}
      />
      <div className="pt-2 text-xs text-muted space-y-1">
        <div>Tips</div>
        <ul className="list-disc pl-4 space-y-1">
          <li>Drag media from the left panel onto the timeline.</li>
          <li>Press S to split at the playhead.</li>
          <li>Press ? to see all shortcuts.</li>
        </ul>
      </div>
    </div>
  );
}
