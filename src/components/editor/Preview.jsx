/** Preview player: canvas, transport controls, safe zones, drag-to-position. */
import { useEffect, useRef, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Maximize, Smartphone } from 'lucide-react';
import { useEditor } from '@/editor/store';
import { PreviewEngine } from '@/editor/preview/engine';
import * as T from '@/editor/timeline';
import { fmtTime } from '@/editor/media';

export default function Preview({ engineRef }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const timeline = useEditor((s) => s.timeline);
  const playing = useEditor((s) => s.playing);
  const playhead = useEditor((s) => s.playhead);
  const selection = useEditor((s) => s.selection);
  const [safe, setSafe] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const ed = useEditor.getState;

  // Create engine once
  useEffect(() => {
    const engine = new PreviewEngine(canvasRef.current, {
      onTime: (t) => ed().setPlayhead(t),
      onEnded: () => ed().setPlaying(false),
    });
    engineRef.current = engine;
    return () => engine.destroy();
  }, [engineRef, ed]);

  // Timeline changes -> re-render
  useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    e.setTimeline(timeline);
    e.gc();
  }, [timeline, engineRef]);

  // Play / pause
  useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    if (playing) e.play();
    else e.pause();
  }, [playing, engineRef]);

  // User moved the playhead -> seek
  useEffect(() => {
    const e = engineRef.current;
    if (e && Math.abs(e.time - playhead) > 60) e.seek(playhead);
  }, [playhead, engineRef]);

  // Fit the canvas to the available space while keeping aspect ratio
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const { width, height } = el.getBoundingClientRect();
      const ar = timeline.canvas.width / timeline.canvas.height;
      let w = width - 16;
      let h = w / ar;
      if (h > height - 16) {
        h = height - 16;
        w = h * ar;
      }
      setBox({ w: Math.max(0, w), h: Math.max(0, h) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [timeline.canvas.width, timeline.canvas.height]);

  // Drag the selected visual clip on the canvas to position it
  const onCanvasDown = (e) => {
    if (selection.length !== 1) return;
    const f = T.findClip(ed().timeline, selection[0]);
    if (!f || f.track.locked || f.track.type === 'audio' || f.track.type === 'captions') return;
    const rect = canvasRef.current.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    const ox = f.clip.transform.x;
    const oy = f.clip.transform.y;
    let began = false;
    const move = (ev) => {
      if (!began) {
        ed().beginGesture();
        began = true;
      }
      let nx = ox + (ev.clientX - sx) / rect.width;
      let ny = oy + (ev.clientY - sy) / rect.height;
      // snap to centre lines
      if (Math.abs(nx - 0.5) < 0.015) nx = 0.5;
      if (Math.abs(ny - 0.5) < 0.015) ny = 0.5;
      ed().apply((tl) => T.updateClip(tl, f.clip.id, { transform: { x: Math.round(nx * 1000) / 1000, y: Math.round(ny * 1000) / 1000 } }), { history: false });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const duration = T.getDuration(timeline);
  const vertical = timeline.canvas.height > timeline.canvas.width;
  const step = 1000 / (timeline.canvas.fps || 30);

  return (
    <div className="h-full flex flex-col bg-bg" data-tour="preview">
      <div ref={wrapRef} className="flex-1 min-h-0 flex items-center justify-center relative">
        <div className="relative shadow-2xl" style={{ width: box.w, height: box.h }}>
          <canvas ref={canvasRef} className="w-full h-full bg-black" onPointerDown={onCanvasDown} aria-label="Video preview" />
          {safe && vertical && (
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute left-0 right-0 top-0 h-[12%] bg-red-500/15 border-b border-dashed border-red-400" />
              <div className="absolute left-0 right-0 bottom-0 h-[20%] bg-red-500/15 border-t border-dashed border-red-400" />
              <div className="absolute right-0 top-[35%] bottom-[20%] w-[15%] bg-red-500/15 border-l border-dashed border-red-400" />
              <span className="absolute top-1 left-1 text-[10px] text-red-200">App buttons cover the red areas</span>
            </div>
          )}
          {safe && !vertical && <div className="absolute inset-[5%] border border-dashed border-red-400 pointer-events-none" />}
        </div>
      </div>
      <div className="h-11 flex items-center gap-1 px-3 border-t border-line bg-panel">
        <button className="btn-icon" aria-label="Back one frame" title="Back 1 frame (←)" onClick={() => ed().setPlayhead(playhead - step)}>
          <SkipBack size={16} />
        </button>
        <button className="btn-primary h-8 w-10 px-0" aria-label={playing ? 'Pause' : 'Play'} title="Play / pause (Space)" onClick={() => ed().setPlaying(!playing)}>
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button className="btn-icon" aria-label="Forward one frame" title="Forward 1 frame (→)" onClick={() => ed().setPlayhead(playhead + step)}>
          <SkipForward size={16} />
        </button>
        <span className="text-xs tabular-nums ml-2">
          {fmtTime(playhead)} <span className="text-muted">/ {fmtTime(duration)}</span>
        </span>
        <div className="ml-auto flex items-center gap-1">
          <button className={`btn-icon ${safe ? 'text-brand' : ''}`} title="Safe zones (social app buttons)" aria-pressed={safe} onClick={() => setSafe(!safe)}>
            <Smartphone size={16} />
          </button>
          <button className="btn-icon" title="Full screen" aria-label="Full screen" onClick={() => wrapRef.current?.requestFullscreen?.()}>
            <Maximize size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
