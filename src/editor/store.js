/**
 * Advarix Studio - editor state (Zustand).
 * The timeline is immutable: every edit goes through `apply(fn)`, which stores
 * the previous timeline for undo.
 */
import { useMemo } from 'react';
import { create } from 'zustand';
import * as T from './timeline';

const HISTORY_LIMIT = 100;

export const useEditor = create((set, get) => ({
  project: null,
  timeline: null,
  past: [],
  future: [],
  selection: [], // clip ids
  selectedTrackId: null,
  playhead: 0,
  playing: false,
  pxPerSec: 80, // timeline zoom
  snap: true,
  magnetic: false,
  clipboard: [],
  dirty: false,
  saveStatus: 'saved', // saved | saving | unsaved | error
  leftTab: 'media',
  toast: null,

  load(project, timeline) {
    set({ project, timeline, past: [], future: [], selection: [], playhead: 0, playing: false, dirty: false, saveStatus: 'saved' });
  },

  /** Apply an edit: fn(timeline) -> timeline. Pass { history: false } for live drag updates. */
  apply(fn, { history = true } = {}) {
    const { timeline, past } = get();
    const next = fn(timeline);
    if (!next || next === timeline) return false;
    set({
      timeline: next,
      past: history ? [...past, timeline].slice(-HISTORY_LIMIT) : past,
      future: history ? [] : get().future,
      dirty: true,
      saveStatus: 'unsaved',
    });
    return true;
  },

  /** Start a drag: save one history entry now, then update without history while dragging. */
  beginGesture() {
    const { timeline, past } = get();
    set({ past: [...past, timeline].slice(-HISTORY_LIMIT), future: [] });
  },

  undo() {
    const { past, timeline, future } = get();
    if (!past.length) return;
    set({ timeline: past[past.length - 1], past: past.slice(0, -1), future: [timeline, ...future], dirty: true, saveStatus: 'unsaved' });
  },
  redo() {
    const { past, timeline, future } = get();
    if (!future.length) return;
    set({ timeline: future[0], future: future.slice(1), past: [...past, timeline], dirty: true, saveStatus: 'unsaved' });
  },

  select(ids, { add = false } = {}) {
    const list = Array.isArray(ids) ? ids : [ids];
    const cur = get().selection;
    if (add) {
      const s = new Set(cur);
      for (const id of list) (s.has(id) ? s.delete(id) : s.add(id));
      set({ selection: [...s] });
    } else set({ selection: list });
  },
  clearSelection: () => set({ selection: [] }),

  setPlayhead(ms) {
    const dur = T.getDuration(get().timeline || { tracks: [] });
    set({ playhead: Math.max(0, Math.min(Math.round(ms), Math.max(dur, 0))) });
  },
  setPlaying: (playing) => set({ playing }),
  setZoom: (pxPerSec) => set({ pxPerSec: Math.max(5, Math.min(600, pxPerSec)) }),
  toggleSnap: () => set({ snap: !get().snap }),
  toggleMagnetic: () => set({ magnetic: !get().magnetic }),
  setLeftTab: (leftTab) => set({ leftTab }),
  setSaveStatus: (saveStatus) => set({ saveStatus, dirty: saveStatus === 'saved' ? false : get().dirty }),
  setProject: (project) => set({ project }),
  setClipboard: (clipboard) => set({ clipboard }),
  showToast(message, kind = 'info') {
    set({ toast: { message, kind, at: Date.now() } });
    setTimeout(() => {
      if (get().toast?.message === message) set({ toast: null });
    }, 4000);
  },

  /* ---------------- convenient edit actions ---------------- */

  selectedClips() {
    const { timeline, selection } = get();
    return selection.map((id) => T.findClip(timeline, id)).filter(Boolean);
  },

  splitAtPlayhead() {
    const { selection, playhead } = get();
    get().apply((tl) => T.splitAt(tl, playhead, selection.length ? selection : null));
  },

  deleteSelected({ ripple = false } = {}) {
    const { selection } = get();
    if (!selection.length) return;
    get().apply((tl) => T.deleteClips(tl, selection, { ripple }));
    set({ selection: [] });
  },

  copySelected() {
    const { timeline, selection } = get();
    const items = T.copyClips(timeline, selection);
    if (items.length) {
      set({ clipboard: items });
      get().showToast(`Copied ${items.length} clip${items.length > 1 ? 's' : ''}`);
    }
  },

  paste() {
    const { clipboard, playhead } = get();
    if (!clipboard.length) return;
    let ids = [];
    get().apply((tl) => {
      const r = T.pasteClips(tl, clipboard, playhead);
      ids = r.ids;
      return r.timeline;
    });
    set({ selection: ids });
  },

  duplicateSelected() {
    const { selection } = get();
    let ids = [];
    get().apply((tl) => {
      const r = T.duplicateClips(tl, selection);
      ids = r.ids;
      return r.timeline;
    });
    if (ids.length) set({ selection: ids });
  },

  updateSelected(patch) {
    const { selection } = get();
    get().apply((tl) => selection.reduce((acc, id) => T.updateClip(acc, id, patch), tl));
  },
}));

/** Convenience: currently selected single clip (or null). */
export function useSelectedClip() {
  const timeline = useEditor((s) => s.timeline);
  const selection = useEditor((s) => s.selection);
  return useMemo(() => {
    if (selection.length !== 1 || !timeline) return null;
    return T.findClip(timeline, selection[0]);
  }, [timeline, selection]);
}
