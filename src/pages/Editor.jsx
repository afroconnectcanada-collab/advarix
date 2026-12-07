/** The editor: 4-panel layout, autosave, shortcuts, drag & drop, tour. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Download, FolderOpen, Type, Music, Sparkles, Wand2, Keyboard, History, Sun, Moon, Cloud, CloudOff, Loader2, FileDown, PanelRight,
} from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useEditor } from '@/editor/store';
import * as T from '@/editor/timeline';
import { loadProject, saveProject, snapshotVersion, exportProjectFile } from '@/lib/projects';
import { assetToClip, placeClip } from '@/editor/assets';
import { uploadFile } from '@/editor/media';
import { SHORTCUTS } from '@/editor/presets';
import { useTheme } from '@/hooks/useTheme';
import { Modal, Spinner, Toast, Logo } from '@/components/ui';
import Timeline from '@/components/editor/Timeline';
import Preview from '@/components/editor/Preview';
import Inspector from '@/components/editor/Inspector';
import ExportDialog from '@/components/editor/ExportDialog';
import VersionsDialog from '@/components/editor/VersionsDialog';
import Tour from '@/components/editor/Tour';
import MediaPanel from '@/components/editor/panels/MediaPanel';
import TextPanel from '@/components/editor/panels/TextPanel';
import AudioPanel from '@/components/editor/panels/AudioPanel';
import EffectsPanel from '@/components/editor/panels/EffectsPanel';
import AIPanel from '@/components/editor/panels/AIPanel';

const TABS = [
  { id: 'media', label: 'Media', icon: FolderOpen, el: MediaPanel },
  { id: 'text', label: 'Text', icon: Type, el: TextPanel },
  { id: 'audio', label: 'Audio', icon: Music, el: AudioPanel },
  { id: 'effects', label: 'Effects', icon: Wand2, el: EffectsPanel },
  { id: 'ai', label: 'AI', icon: Sparkles, el: AIPanel },
];

const LAYOUT_KEY = 'advarix_layout';
function readLayout() {
  try {
    return { left: 300, right: 300, bottom: 300, ...JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}') };
  } catch {
    return { left: 300, right: 300, bottom: 300 };
  }
}

export default function Editor() {
  const { projectId } = useParams();
  const project = useEditor((s) => s.project);
  const timeline = useEditor((s) => s.timeline);
  const saveStatus = useEditor((s) => s.saveStatus);
  const leftTab = useEditor((s) => s.leftTab);
  const toast = useEditor((s) => s.toast);
  const [error, setError] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [tour, setTour] = useState(false);
  const [layout, setLayout] = useState(readLayout);
  const [mobileInspector, setMobileInspector] = useState(false);
  const [theme, , toggleTheme] = useTheme();
  const engineRef = useRef(null);
  const ed = useEditor.getState;

  /* ---------- load ---------- */
  useEffect(() => {
    let alive = true;
    loadProject(projectId)
      .then(async ({ project: p, timeline: tl }) => {
        if (!alive) return;
        ed().load(p, tl);
        try {
          const me = await base44.auth.me();
          const prof = (await base44.entities.UserProfile.filter({ user_id: me.id }, '-created_date', 1))[0];
          if (!prof?.onboarding_done) setTour(true);
        } catch {
          /* ignore */
        }
      })
      .catch(() => alive && setError('This project could not be opened. It may have been deleted.'));
    return () => {
      alive = false;
      ed().load(null, null);
    };
  }, [projectId, ed]);

  /* ---------- autosave ---------- */
  const saving = useRef(false);
  const save = useCallback(async () => {
    const st = ed();
    if (!st.project || !st.timeline || saving.current || !st.dirty) return;
    saving.current = true;
    st.setSaveStatus('saving');
    const tl = st.timeline;
    try {
      await saveProject(st.project.id, tl);
      // only mark saved if nothing changed while saving
      if (ed().timeline === tl) ed().setSaveStatus('saved');
      else ed().setSaveStatus('unsaved');
    } catch {
      ed().setSaveStatus('error');
    }
    saving.current = false;
  }, [ed]);

  useEffect(() => {
    if (!timeline || saveStatus !== 'unsaved') return;
    const t = setTimeout(save, 1500);
    return () => clearTimeout(t);
  }, [timeline, saveStatus, save]);

  useEffect(() => {
    const i = setInterval(save, 10000);
    const v = setInterval(() => {
      const st = ed();
      if (st.project && st.timeline) snapshotVersion(st.project.id, st.timeline, 'autosave').catch(() => {});
    }, 10 * 60 * 1000);
    const beforeUnload = (e) => {
      if (ed().dirty) {
        save();
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      clearInterval(i);
      clearInterval(v);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [save, ed]);

  /* ---------- drop from media panel ---------- */
  useEffect(() => {
    const onDrop = (e) => {
      const { payload, trackId, start_ms } = e.detail;
      if (payload.type !== 'asset') return;
      const clip = assetToClip(payload.asset, start_ms);
      let id = null;
      ed().apply((tl) => {
        const r = placeClip(tl, clip, { trackId, magnetic: ed().magnetic });
        id = r.clipId;
        return r.timeline;
      });
      if (id) ed().select(id);
    };
    window.addEventListener('advarix:drop', onDrop);
    return () => window.removeEventListener('advarix:drop', onDrop);
  }, [ed]);

  /* ---------- keyboard shortcuts ---------- */
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return;
      const st = ed();
      if (!st.timeline) return;
      const mod = e.metaKey || e.ctrlKey;
      const fps = st.timeline.canvas.fps || 30;
      const k = e.key;
      if (k === ' ') {
        e.preventDefault();
        st.setPlaying(!st.playing);
      } else if (mod && k.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? st.redo() : st.undo();
      } else if (mod && k.toLowerCase() === 'y') {
        e.preventDefault();
        st.redo();
      } else if (mod && k.toLowerCase() === 'c') st.copySelected();
      else if (mod && k.toLowerCase() === 'v') st.paste();
      else if (mod && k.toLowerCase() === 'd') {
        e.preventDefault();
        st.duplicateSelected();
      } else if (mod && k.toLowerCase() === 'g') {
        e.preventDefault();
        st.apply((tl) => (e.shiftKey ? T.ungroupClips(tl, st.selection) : T.groupClips(tl, st.selection)));
      } else if (mod && k.toLowerCase() === 's') {
        e.preventDefault();
        save();
      } else if (mod && k.toLowerCase() === 'a') {
        e.preventDefault();
        st.select(T.allClips(st.timeline).map(({ clip }) => clip.id));
      } else if (k === 'Delete' || k === 'Backspace') {
        e.preventDefault();
        st.deleteSelected({ ripple: e.shiftKey || st.magnetic });
      } else if (k === 's' || k === 'S') st.splitAtPlayhead();
      else if (k === 'm' || k === 'M') st.apply((tl) => T.addMarker(tl, st.playhead));
      else if (k === 'n' || k === 'N') st.toggleSnap();
      else if (k === 'ArrowLeft') {
        e.preventDefault();
        st.setPlayhead(st.playhead - (e.shiftKey ? 1000 : 1000 / fps));
      } else if (k === 'ArrowRight') {
        e.preventDefault();
        st.setPlayhead(st.playhead + (e.shiftKey ? 1000 : 1000 / fps));
      } else if (k === 'Home') st.setPlayhead(0);
      else if (k === 'End') st.setPlayhead(T.getDuration(st.timeline));
      else if (k === '+' || k === '=') st.setZoom(st.pxPerSec * 1.25);
      else if (k === '-' || k === '_') st.setZoom(st.pxPerSec / 1.25);
      else if (k === '?') setKeysOpen(true);
      else if (k === 'Escape') st.clearSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ed, save]);

  /* ---------- resizable panels ---------- */
  const startResize = (which) => (e) => {
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, ...layout };
    const move = (ev) => {
      setLayout((l) => {
        const n = { ...l };
        if (which === 'left') n.left = Math.min(520, Math.max(220, start.left + ev.clientX - start.x));
        if (which === 'right') n.right = Math.min(520, Math.max(240, start.right - (ev.clientX - start.x)));
        if (which === 'bottom') n.bottom = Math.min(window.innerHeight - 260, Math.max(160, start.bottom - (ev.clientY - start.y)));
        return n;
      });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setLayout((l) => {
        try {
          localStorage.setItem(LAYOUT_KEY, JSON.stringify(l));
        } catch {
          /* ignore */
        }
        return l;
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /* ---------- freeze frame ---------- */
  const freezeFrame = async () => {
    const st = ed();
    const f = st.selection.length === 1 ? T.findClip(st.timeline, st.selection[0]) : null;
    if (!f || f.clip.kind !== 'video') return;
    const el = engineRef.current?.pool.get(f.clip.id)?.el;
    if (!el?.videoWidth) return st.showToast('Move the playhead over the clip first.', 'error');
    try {
      const c = document.createElement('canvas');
      c.width = el.videoWidth;
      c.height = el.videoHeight;
      c.getContext('2d').drawImage(el, 0, 0);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
      if (!blob) throw new Error();
      const url = await uploadFile(new File([blob], 'freeze.jpg', { type: 'image/jpeg' }));
      const t = st.playhead;
      st.apply((tl) => {
        let out = T.splitClip(tl, f.clip.id, t).timeline;
        const img = T.createClip('image', { name: 'Freeze frame', src: url, export_src: url, thumb: url, start_ms: t, duration_ms: 3000, fit: f.clip.fit, transform: f.clip.transform, color: f.clip.color });
        out = T.addClip(out, f.track.id, img, { magnetic: true });
        return out;
      });
      st.showToast('Freeze frame added', 'success');
    } catch {
      st.showToast('Could not capture this frame (the file server blocks it).', 'error');
    }
  };

  const finishTour = async () => {
    setTour(false);
    try {
      const me = await base44.auth.me();
      const prof = (await base44.entities.UserProfile.filter({ user_id: me.id }, '-created_date', 1))[0];
      if (prof) await base44.entities.UserProfile.update(prof.id, { onboarding_done: true });
      else await base44.entities.UserProfile.create({ user_id: me.id, onboarding_done: true });
    } catch {
      /* ignore */
    }
  };

  const beforeExport = async () => {
    await save();
    const st = ed();
    if (st.project && st.timeline) await snapshotVersion(st.project.id, st.timeline, 'pre_export').catch(() => {});
    // re-save if save was skipped because it was already running
    if (ed().dirty) await saveProject(st.project.id, ed().timeline);
  };

  if (error)
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p>{error}</p>
        <Link to="/dashboard" className="btn-primary">
          Back to projects
        </Link>
      </div>
    );
  if (!project || !timeline)
    return (
      <div className="h-full flex items-center justify-center">
        <Spinner size={28} />
      </div>
    );

  const Panel = TABS.find((t) => t.id === leftTab)?.el || MediaPanel;

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* top bar */}
      <header className="h-12 shrink-0 flex items-center gap-2 px-2 md:px-3 border-b border-line bg-panel">
        <Link to="/dashboard" className="btn-icon" aria-label="Back to projects" title="Back to projects">
          <ArrowLeft size={18} />
        </Link>
        <Logo className="h-6 hidden lg:inline-flex" />
        <input
          className="bg-transparent font-medium outline-none focus:bg-panel2 rounded px-2 py-1 min-w-0 w-40 md:w-64"
          value={project.name}
          aria-label="Project name"
          onChange={(e) => ed().setProject({ ...project, name: e.target.value })}
          onBlur={(e) => base44.entities.Project.update(project.id, { name: e.target.value || 'Untitled video' })}
        />
        <span className="chip hidden sm:inline-flex">{project.aspect_ratio}</span>
        <SaveBadge status={saveStatus} onRetry={save} />
        <div className="ml-auto flex items-center gap-1">
          <button className="btn-icon hidden sm:inline-flex" title="Version history" aria-label="Version history" onClick={() => setVersionsOpen(true)}>
            <History size={17} />
          </button>
          <button className="btn-icon hidden sm:inline-flex" title="Download project file (backup)" aria-label="Download project file" onClick={() => exportProjectFile(project, timeline)}>
            <FileDown size={17} />
          </button>
          <button className="btn-icon hidden sm:inline-flex" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" onClick={() => setKeysOpen(true)}>
            <Keyboard size={17} />
          </button>
          <button className="btn-icon" title="Light / dark" aria-label="Toggle theme" onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button className="btn-icon md:hidden" aria-label="Properties" onClick={() => setMobileInspector(!mobileInspector)}>
            <PanelRight size={17} />
          </button>
          <button className="btn-primary h-8" data-tour="export" onClick={() => setExportOpen(true)}>
            <Download size={15} /> <span className="hidden sm:inline">Export</span>
          </button>
        </div>
      </header>

      {/* desktop: 4 panels */}
      <div className="flex-1 min-h-0 hidden md:flex flex-col">
        <div className="flex-1 min-h-0 flex">
          <TabRail />
          <aside className="bg-panel border-r border-line min-w-0 shrink-0" style={{ width: layout.left }} data-tour="left">
            <Panel />
          </aside>
          <div className="w-1 cursor-col-resize hover:bg-brand/50 shrink-0" onPointerDown={startResize('left')} role="separator" aria-label="Resize left panel" />
          <section className="flex-1 min-w-0">
            <Preview engineRef={engineRef} />
          </section>
          <div className="w-1 cursor-col-resize hover:bg-brand/50 shrink-0" onPointerDown={startResize('right')} role="separator" aria-label="Resize right panel" />
          <aside className="bg-panel border-l border-line shrink-0 min-w-0" style={{ width: layout.right }}>
            <Inspector onFreezeFrame={freezeFrame} />
          </aside>
        </div>
        <div className="h-1 cursor-row-resize hover:bg-brand/50 shrink-0 bg-line/50" onPointerDown={startResize('bottom')} role="separator" aria-label="Resize timeline" />
        <div className="shrink-0 border-t border-line" style={{ height: layout.bottom }}>
          <Timeline />
        </div>
      </div>

      {/* mobile: simplified stacked layout */}
      <div className="flex-1 min-h-0 flex flex-col md:hidden">
        <div className="h-[34vh] shrink-0">
          <Preview engineRef={engineRef} />
        </div>
        <div className="h-[30vh] shrink-0 border-t border-line">
          <Timeline />
        </div>
        <div className="flex border-t border-line bg-panel">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`flex-1 py-2 flex flex-col items-center text-[10px] ${leftTab === t.id && !mobileInspector ? 'text-brand' : 'text-muted'}`}
              onClick={() => {
                setMobileInspector(false);
                ed().setLeftTab(t.id);
              }}
            >
              <t.icon size={16} /> {t.label}
            </button>
          ))}
        </div>
        <div className="flex-1 min-h-0 bg-panel overflow-hidden">{mobileInspector ? <Inspector onFreezeFrame={freezeFrame} /> : <Panel />}</div>
      </div>

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} onBeforeExport={beforeExport} />
      <VersionsDialog open={versionsOpen} onClose={() => setVersionsOpen(false)} />
      <Modal open={keysOpen} onClose={() => setKeysOpen(false)} title="Keyboard shortcuts">
        <table className="w-full text-sm">
          <tbody>
            {SHORTCUTS.map(([k, v]) => (
              <tr key={k} className="border-b border-line/60">
                <td className="py-1.5 pr-4">
                  <kbd className="chip font-mono">{k}</kbd>
                </td>
                <td className="py-1.5 text-muted">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Modal>
      {tour && <Tour onDone={finishTour} />}
      <Toast toast={toast} />
    </div>
  );
}

function TabRail() {
  const leftTab = useEditor((s) => s.leftTab);
  const setLeftTab = useEditor((s) => s.setLeftTab);
  return (
    <nav className="w-16 shrink-0 bg-panel border-r border-line flex flex-col items-center py-2 gap-1" aria-label="Editor tools">
      {TABS.map((t) => (
        <button
          key={t.id}
          className={`w-14 py-2 rounded-lg flex flex-col items-center gap-1 text-[10px] ${leftTab === t.id ? 'bg-panel2 text-ink' : 'text-muted hover:text-ink'}`}
          onClick={() => setLeftTab(t.id)}
          aria-pressed={leftTab === t.id}
          title={t.label}
        >
          <t.icon size={18} className={leftTab === t.id ? 'text-brand' : ''} />
          {t.label}
        </button>
      ))}
    </nav>
  );
}

function SaveBadge({ status, onRetry }) {
  if (status === 'saving')
    return (
      <span className="text-xs text-muted flex items-center gap-1">
        <Loader2 size={13} className="animate-spin" /> Saving…
      </span>
    );
  if (status === 'error')
    return (
      <button className="text-xs text-danger flex items-center gap-1" onClick={onRetry}>
        <CloudOff size={13} /> Not saved - retry
      </button>
    );
  if (status === 'unsaved') return <span className="text-xs text-muted">Edited</span>;
  return (
    <span className="text-xs text-muted flex items-center gap-1">
      <Cloud size={13} /> Saved
    </span>
  );
}
