/**
 * Timeline: ruler, track headers, clips (drag to move, drag edges to trim),
 * playhead, markers, zoom, snapping and magnetic mode.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Lock, Unlock, Volume2, VolumeX, Eye, EyeOff, Trash2, Scissors, Magnet, Plus, ZoomIn, ZoomOut, Flag, Film, Music, Type, Captions, Layers, Sticker, Undo2, Redo2, Copy, Group,
} from 'lucide-react';
import { useEditor } from '@/editor/store';
import * as T from '@/editor/timeline';
import { fmtTime } from '@/editor/media';

const HEADER_W = 176;
const TRACK_H = { video: 64, overlay: 56, audio: 52, text: 40, sticker: 40, captions: 40 };
const KIND_COLOR = {
  video: 'bg-indigo-500/35 border-indigo-400/70',
  image: 'bg-sky-500/35 border-sky-400/70',
  color: 'bg-slate-500/35 border-slate-400/70',
  audio: 'bg-emerald-500/30 border-emerald-400/70',
  text: 'bg-amber-500/35 border-amber-400/70',
  sticker: 'bg-pink-500/35 border-pink-400/70',
  caption: 'bg-yellow-400/30 border-yellow-300/70',
};
const TRACK_ICON = { video: Film, overlay: Layers, audio: Music, text: Type, sticker: Sticker, captions: Captions };

export default function Timeline() {
  const timeline = useEditor((s) => s.timeline);
  const selection = useEditor((s) => s.selection);
  const pxPerSec = useEditor((s) => s.pxPerSec);
  const snap = useEditor((s) => s.snap);
  const magnetic = useEditor((s) => s.magnetic);
  const ed = useEditor.getState;
  const scrollRef = useRef(null);
  const [addOpen, setAddOpen] = useState(false);

  const duration = T.getDuration(timeline);
  const widthPx = Math.max(((duration + 10000) / 1000) * pxPerSec, 800);
  const msToPx = (ms) => (ms / 1000) * pxPerSec;
  const pxToMs = (px) => (px / pxPerSec) * 1000;

  /* ---------- ruler ---------- */
  const ticks = useMemo(() => {
    const steps = [100, 250, 500, 1000, 2000, 5000, 10000, 30000, 60000];
    const minor = steps.find((s) => msToPx(s) >= 12) || 60000;
    const major = steps.find((s) => s >= minor * 5) || minor * 5;
    const out = [];
    const end = pxToMs(widthPx);
    for (let t = 0; t <= end; t += minor) out.push({ t, major: t % major === 0 });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pxPerSec, widthPx]);

  const seekFromEvent = (e) => {
    const rect = scrollRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left + scrollRef.current.scrollLeft - HEADER_W;
    ed().setPlayhead(Math.max(0, pxToMs(x)));
  };

  const onRulerDown = (e) => {
    seekFromEvent(e);
    const move = (ev) => seekFromEvent(ev);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /* ---------- clip drag / trim ---------- */
  const startDrag = (e, clip, track, mode) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const multi = e.shiftKey || e.metaKey || e.ctrlKey;
    if (multi) ed().select(clip.id, { add: true });
    else if (!selection.includes(clip.id)) ed().select(clip.id);
    if (track.locked) return;
    const startX = e.clientX;
    const origStart = clip.start_ms;
    const origEnd = T.clipEnd(clip);
    let began = false;
    const threshold = (8 / pxPerSec) * 1000;
    const points = T.snapPoints(timeline, { exclude: T.groupMembers(timeline, clip.id), playhead: ed().playhead });

    const move = (ev) => {
      const dx = ev.clientX - startX;
      // ignore tiny movements (so a click just selects)
      if (!began && Math.abs(dx) < 3 && Math.abs(ev.clientY - e.clientY) < 6) return;
      if (!began) {
        ed().beginGesture();
        began = true;
      }
      const dms = pxToMs(dx);
      const sn = (t) => (ed().snap ? T.snapTime(t, points, threshold) : t);
      if (mode === 'move') {
        let ns = Math.max(0, origStart + dms);
        // snap either edge
        const sStart = sn(ns);
        const sEnd = sn(ns + clip.duration_ms) - clip.duration_ms;
        ns = sStart !== ns ? sStart : sEnd !== ns ? sEnd : ns;
        // which track is under the pointer?
        const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-track-id]');
        const targetTrack = el?.getAttribute('data-track-id');
        ed().apply((tl) => {
          const cur = T.findClip(tl, clip.id);
          if (!cur) return tl;
          if (targetTrack && targetTrack !== cur.track.id) {
            const moved = T.moveClip(tl, clip.id, { start_ms: ns, trackId: targetTrack });
            if (moved !== tl) return moved;
          }
          return T.moveClip(tl, clip.id, { start_ms: ns });
        }, { history: false });
      } else if (mode === 'trim-start') {
        ed().apply((tl) => T.trimClip(tl, clip.id, 'start', sn(origStart + dms)), { history: false });
      } else if (mode === 'trim-end') {
        ed().apply((tl) => T.trimClip(tl, clip.id, 'end', sn(origEnd + dms)), { history: false });
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (began && ed().magnetic) {
        const f = T.findClip(ed().timeline, clip.id);
        if (f && f.track.role === 'main') ed().apply((tl) => T.closeGapsOnTrack(tl, f.track.id), { history: false });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /* ---------- zoom with ctrl+wheel ---------- */
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      ed().setZoom(ed().pxPerSec * (e.deltaY < 0 ? 1.15 : 0.87));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ed]);

  const addTrack = (type) => {
    ed().apply((tl) => T.addTrack(tl, type));
    setAddOpen(false);
  };

  return (
    <div className="h-full flex flex-col bg-panel" data-tour="timeline">
      {/* toolbar */}
      <div className="h-10 flex items-center gap-1 px-2 border-b border-line text-sm">
        <button className="btn-icon" title="Undo (Ctrl/Cmd+Z)" aria-label="Undo" onClick={() => ed().undo()}>
          <Undo2 size={16} />
        </button>
        <button className="btn-icon" title="Redo (Ctrl/Cmd+Shift+Z)" aria-label="Redo" onClick={() => ed().redo()}>
          <Redo2 size={16} />
        </button>
        <span className="w-px h-5 bg-line mx-1" />
        <button className="btn-icon" title="Split at playhead (S)" aria-label="Split" onClick={() => ed().splitAtPlayhead()}>
          <Scissors size={16} />
        </button>
        <button className="btn-icon" title="Delete (Del). Shift+Del = ripple delete" aria-label="Delete" disabled={!selection.length} onClick={() => ed().deleteSelected({ ripple: magnetic })}>
          <Trash2 size={16} />
        </button>
        <button className="btn-icon" title="Duplicate (Ctrl/Cmd+D)" aria-label="Duplicate" disabled={!selection.length} onClick={() => ed().duplicateSelected()}>
          <Copy size={16} />
        </button>
        <button className="btn-icon" title="Group selected (Ctrl/Cmd+G)" aria-label="Group" disabled={selection.length < 2} onClick={() => ed().apply((tl) => T.groupClips(tl, selection))}>
          <Group size={16} />
        </button>
        <button className="btn-icon" title="Add marker (M)" aria-label="Add marker" onClick={() => ed().apply((tl) => T.addMarker(tl, ed().playhead))}>
          <Flag size={16} />
        </button>
        <span className="w-px h-5 bg-line mx-1" />
        <button className={`btn-icon ${snap ? 'text-brand' : ''}`} title="Snapping (N)" aria-pressed={snap} onClick={() => ed().toggleSnap()}>
          <Magnet size={16} />
        </button>
        <button className={`btn-ghost h-7 px-2 text-xs ${magnetic ? 'text-brand' : 'text-muted'}`} title="Magnetic main track: clips stay together with no gaps" aria-pressed={magnetic} onClick={() => ed().toggleMagnetic()}>
          Magnetic {magnetic ? 'on' : 'off'}
        </button>
        <div className="relative">
          <button className="btn-ghost h-7 px-2 text-xs" onClick={() => setAddOpen(!addOpen)}>
            <Plus size={14} /> Track
          </button>
          {addOpen && (
            <div className="absolute z-20 bottom-8 left-0 card p-1 w-40 shadow-xl">
              {['video', 'overlay', 'text', 'sticker', 'audio'].map((t) => (
                <button key={t} className="btn-ghost w-full justify-start h-8 capitalize" onClick={() => addTrack(t)}>
                  {t} track
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <PlayheadTime />
          <button className="btn-icon" aria-label="Zoom out" title="Zoom out (-)" onClick={() => ed().setZoom(pxPerSec / 1.4)}>
            <ZoomOut size={16} />
          </button>
          <input type="range" min={5} max={600} value={pxPerSec} onChange={(e) => ed().setZoom(Number(e.target.value))} className="w-24" aria-label="Timeline zoom" />
          <button className="btn-icon" aria-label="Zoom in" title="Zoom in (+)" onClick={() => ed().setZoom(pxPerSec * 1.4)}>
            <ZoomIn size={16} />
          </button>
        </div>
      </div>

      {/* body */}
      <div ref={scrollRef} className="flex-1 overflow-auto relative" onPointerDown={(e) => e.target === e.currentTarget && ed().clearSelection()}>
        <div style={{ width: widthPx + HEADER_W }} className="relative min-h-full">
          {/* ruler */}
          <div className="sticky top-0 z-10 flex h-7 bg-panel border-b border-line">
            <div className="sticky left-0 z-10 bg-panel border-r border-line" style={{ width: HEADER_W, minWidth: HEADER_W }} />
            <div className="relative flex-1 cursor-pointer" onPointerDown={onRulerDown}>
              {ticks.map(({ t, major }) => (
                <div key={t} className="absolute top-0 h-full" style={{ left: msToPx(t) }}>
                  <div className={`w-px ${major ? 'h-3 bg-muted' : 'h-1.5 bg-line'}`} />
                  {major && <span className="absolute top-2.5 left-1 text-[10px] text-muted tabular-nums">{fmtTime(t).replace(/\.\d$/, '')}</span>}
                </div>
              ))}
              {timeline.markers.map((m) => (
                <button
                  key={m.id}
                  className="absolute top-0 -translate-x-1/2"
                  style={{ left: msToPx(m.time_ms) }}
                  title={`${m.label || 'Marker'} - double-click to remove`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    ed().setPlayhead(m.time_ms);
                  }}
                  onDoubleClick={() => ed().apply((tl) => T.removeMarker(tl, m.id))}
                >
                  <Flag size={12} style={{ color: m.color }} fill={m.color} />
                </button>
              ))}
            </div>
          </div>

          {/* tracks */}
          {timeline.tracks.map((track) => (
            <TrackRow key={track.id} track={track} msToPx={msToPx} selection={selection} startDrag={startDrag} />
          ))}

          <Playhead msToPx={msToPx} scrollRef={scrollRef} />
        </div>
      </div>
    </div>
  );
}

function PlayheadTime() {
  const playhead = useEditor((s) => s.playhead);
  const fps = useEditor((s) => s.timeline?.canvas.fps || 30);
  return <span className="text-xs tabular-nums text-muted mr-2">{fmtTime(playhead, { frames: true, fps })}</span>;
}

function Playhead({ msToPx, scrollRef }) {
  const playhead = useEditor((s) => s.playhead);
  const playing = useEditor((s) => s.playing);
  const x = msToPx(playhead) + HEADER_W;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !playing) return;
    const view = el.scrollLeft + el.clientWidth;
    if (x > view - 40 || x < el.scrollLeft + HEADER_W) el.scrollLeft = x - HEADER_W - 40;
  }, [x, playing, scrollRef]);
  return (
    <div className="absolute top-0 bottom-0 pointer-events-none z-20" style={{ left: x }}>
      <div className="w-0.5 h-full bg-brand2" />
      <div className="absolute -top-0 -left-[5px] w-3 h-3 rotate-45 bg-brand2 rounded-sm" />
    </div>
  );
}

function TrackRow({ track, msToPx, selection, startDrag }) {
  const ed = useEditor.getState;
  const h = TRACK_H[track.type] || 48;
  const Icon = TRACK_ICON[track.type] || Film;
  const upd = (patch) => ed().apply((tl) => T.updateTrack(tl, track.id, patch));
  return (
    <div className="flex border-b border-line/70" style={{ height: h }}>
      <div className="sticky left-0 z-10 bg-panel2/95 border-r border-line flex items-center gap-1 px-2 text-xs" style={{ width: HEADER_W, minWidth: HEADER_W }}>
        <Icon size={14} className="text-muted shrink-0" />
        <input
          className="bg-transparent outline-none w-full min-w-0 truncate focus:bg-panel rounded px-1"
          value={track.name}
          onChange={(e) => ed().apply((tl) => T.updateTrack(tl, track.id, { name: e.target.value }), { history: false })}
          aria-label="Track name"
        />
        <button className="btn-icon h-6 w-6" title={track.locked ? 'Unlock track' : 'Lock track'} onClick={() => upd({ locked: !track.locked })}>
          {track.locked ? <Lock size={13} className="text-amber-400" /> : <Unlock size={13} />}
        </button>
        {(track.type === 'audio' || track.type === 'video' || track.type === 'overlay') && (
          <button className="btn-icon h-6 w-6" title={track.muted ? 'Unmute' : 'Mute'} onClick={() => upd({ muted: !track.muted })}>
            {track.muted ? <VolumeX size={13} className="text-danger" /> : <Volume2 size={13} />}
          </button>
        )}
        {track.type !== 'audio' && (
          <button className="btn-icon h-6 w-6" title={track.hidden ? 'Show' : 'Hide'} onClick={() => upd({ hidden: !track.hidden })}>
            {track.hidden ? <EyeOff size={13} className="text-danger" /> : <Eye size={13} />}
          </button>
        )}
        {track.role !== 'main' && (
          <button
            className="btn-icon h-6 w-6"
            title="Delete track"
            onClick={() => {
              if (!track.clips.length || window.confirm(`Delete "${track.name}" and its ${track.clips.length} clip(s)?`)) ed().apply((tl) => T.removeTrack(tl, track.id));
            }}
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
      <div
        className={`relative flex-1 ${track.locked ? 'bg-[repeating-linear-gradient(45deg,transparent,transparent_6px,rgba(255,255,255,0.03)_6px,rgba(255,255,255,0.03)_12px)]' : ''}`}
        data-track-id={track.id}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) ed().clearSelection();
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const data = e.dataTransfer.getData('application/x-advarix');
          if (!data) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ms = ((e.clientX - rect.left) / useEditor.getState().pxPerSec) * 1000;
          window.dispatchEvent(new CustomEvent('advarix:drop', { detail: { payload: JSON.parse(data), trackId: track.id, start_ms: Math.max(0, ms) } }));
        }}
      >
        {track.clips.map((clip) => (
          <ClipView key={clip.id} clip={clip} track={track} h={h} msToPx={msToPx} selected={selection.includes(clip.id)} startDrag={startDrag} />
        ))}
      </div>
    </div>
  );
}

function ClipView({ clip, track, h, msToPx, selected, startDrag }) {
  const left = msToPx(clip.start_ms);
  const width = Math.max(4, msToPx(clip.duration_ms));
  const label = clip.kind === 'text' || clip.kind === 'caption' ? clip.text : clip.name;
  const showThumb = (clip.kind === 'video' || clip.kind === 'image') && clip.thumb;
  return (
    <div
      className={`absolute top-1 bottom-1 rounded-md border overflow-hidden select-none ${KIND_COLOR[clip.kind] || 'bg-panel2'} ${selected ? 'ring-2 ring-white/90 z-10' : ''} ${track.locked ? 'opacity-60' : 'cursor-grab active:cursor-grabbing'} ${track.hidden || track.muted ? 'opacity-50' : ''}`}
      style={{ left, width }}
      onPointerDown={(e) => startDrag(e, clip, track, 'move')}
      title={`${label} · ${fmtTime(clip.duration_ms)}${clip.speed !== 1 ? ` · ${clip.speed}x` : ''}`}
    >
      {showThumb && <div className="absolute inset-0 opacity-60 bg-repeat-x bg-contain" style={{ backgroundImage: `url(${clip.thumb})`, backgroundSize: `auto ${h - 8}px` }} />}
      {clip.kind === 'color' && <div className="absolute inset-0 opacity-70" style={{ background: clip.style?.color }} />}
      {(clip.kind === 'audio' || (clip.kind === 'video' && track.type === 'audio')) && clip.waveform?.length > 0 && <Waveform clip={clip} />}
      {clip.transition_in && <div className="absolute left-0 top-0 bottom-0 bg-white/25" style={{ width: msToPx(clip.transition_in.duration_ms) }} title={`Transition: ${clip.transition_in.type}`} />}
      <div className="relative px-1.5 py-0.5 text-[11px] font-medium truncate text-white drop-shadow">
        {clip.group_id && '⛓ '}
        {clip.speed !== 1 && `${clip.speed}x · `}
        {clip.reverse && '⟲ '}
        {label}
      </div>
      {!track.locked && (
        <>
          <div className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/40" onPointerDown={(e) => startDrag(e, clip, track, 'trim-start')} />
          <div className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/40" onPointerDown={(e) => startDrag(e, clip, track, 'trim-end')} />
        </>
      )}
    </div>
  );
}

function Waveform({ clip }) {
  const peaks = clip.waveform;
  const src = clip.source_duration_ms || clip.duration_ms;
  const a = Math.floor((clip.in_ms / src) * peaks.length);
  const b = Math.ceil(((clip.in_ms + clip.duration_ms * (clip.speed || 1)) / src) * peaks.length);
  const slice = peaks.slice(Math.max(0, a), Math.min(peaks.length, b));
  if (!slice.length) return null;
  const d = slice.map((p, i) => `M${i} ${50 - p * 45}V${50 + p * 45}`).join('');
  return (
    <svg className="absolute inset-0 w-full h-full opacity-70" viewBox={`0 0 ${slice.length} 100`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} stroke="white" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
