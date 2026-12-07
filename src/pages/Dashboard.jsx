/** Projects dashboard: list, search, create (aspect ratio / fps), duplicate, archive, import. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search, MoreVertical, Copy, Trash2, Upload, Film, LayoutTemplate, Archive } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { createProject, importProjectFile } from '@/lib/projects';
import { ASPECT_RATIOS, FRAME_RATES, RESOLUTIONS } from '@/editor/presets';
import { BUILTIN_TEMPLATES } from '@/editor/templates';
import { fmtTime } from '@/editor/media';
import { Modal, Select, Spinner, Empty, Field } from '@/components/ui';

export default function Dashboard() {
  const nav = useNavigate();
  const [projects, setProjects] = useState(null);
  const [q, setQ] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [menu, setMenu] = useState(null);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);

  const load = async () => {
    try {
      const me = await base44.auth.me();
      const list = await base44.entities.Project.filter({ created_by_id: me.id }, '-updated_date', 200);
      setProjects(list.filter((p) => p.status !== 'deleted'));
    } catch {
      setProjects([]);
      setErr('Could not load your projects. Refresh to try again.');
    }
  };
  useEffect(() => {
    load();
  }, []);

  const shown = useMemo(
    () => (projects || []).filter((p) => (showArchived ? p.status === 'archived' : p.status !== 'archived')).filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase())),
    [projects, q, showArchived]
  );

  const duplicate = async (p) => {
    setMenu(null);
    const full = await base44.entities.Project.get(p.id);
    const { id, created_date, updated_date, created_by_id, created_by, ...rest } = full;
    void id, created_date, updated_date, created_by_id, created_by;
    await base44.entities.Project.create({ ...rest, name: `${p.name} (copy)` });
    load();
  };
  const setStatus = async (p, status) => {
    setMenu(null);
    if (status === 'deleted' && !window.confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
    await base44.entities.Project.update(p.id, { status });
    load();
  };
  const onImport = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const p = await importProjectFile(f);
      nav(`/editor/${p.id}`);
    } catch (ex) {
      setErr(ex.message || 'Import failed');
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-8">
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="text-2xl font-bold mr-auto">Your projects</h1>
        <div className="relative">
          <Search size={15} className="absolute left-3 top-2.5 text-muted" />
          <input className="input pl-9 w-56" placeholder="Search projects" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search projects" />
        </div>
        <button className="btn-secondary" onClick={() => setShowArchived(!showArchived)}>
          <Archive size={15} /> {showArchived ? 'Active' : 'Archived'}
        </button>
        <button className="btn-secondary" onClick={() => fileRef.current?.click()} title="Open a .advarix.json backup file">
          <Upload size={15} /> Import
        </button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={onImport} />
        <button className="btn-primary" onClick={() => setShowNew(true)}>
          <Plus size={16} /> New project
        </button>
      </div>
      {err && <div className="card p-3 mb-4 text-sm text-danger">{err}</div>}

      {!showArchived && (
        <section className="mb-8">
          <div className="flex items-center mb-3">
            <h2 className="font-semibold">Quick start from a template</h2>
            <Link to="/templates" className="ml-auto text-sm text-brand">
              See all
            </Link>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {BUILTIN_TEMPLATES.slice(0, 6).map((t) => (
              <TemplateQuick key={t.id} t={t} />
            ))}
          </div>
        </section>
      )}

      {projects === null ? (
        <div className="py-20 flex justify-center">
          <Spinner size={28} />
        </div>
      ) : shown.length === 0 ? (
        <Empty icon={Film} title={showArchived ? 'No archived projects' : 'No projects yet'} action={!showArchived && <button className="btn-primary" onClick={() => setShowNew(true)}><Plus size={16} /> Create your first video</button>}>
          {!showArchived && 'Start a blank project or pick a template above.'}
        </Empty>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {shown.map((p) => (
            <div key={p.id} className="card overflow-hidden group relative">
              <Link to={`/editor/${p.id}`} className="block">
                <div className="aspect-video bg-panel2 flex items-center justify-center overflow-hidden">
                  {p.thumbnail_url ? <img src={p.thumbnail_url} alt="" className="w-full h-full object-cover" /> : <Film className="text-muted" />}
                </div>
                <div className="p-3">
                  <div className="font-medium truncate">{p.name}</div>
                  <div className="text-xs text-muted flex gap-2 mt-0.5">
                    <span>{p.aspect_ratio}</span>
                    <span>{fmtTime(p.duration_ms || 0)}</span>
                    <span className="ml-auto">{new Date(p.updated_date).toLocaleDateString()}</span>
                  </div>
                </div>
              </Link>
              <button className="btn-icon absolute top-2 right-2 bg-black/50 text-white opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label="Project menu" onClick={() => setMenu(menu === p.id ? null : p.id)}>
                <MoreVertical size={16} />
              </button>
              {menu === p.id && (
                <div className="absolute top-11 right-2 z-10 card p-1 shadow-xl text-sm w-40">
                  <button className="btn-ghost w-full justify-start" onClick={() => duplicate(p)}>
                    <Copy size={14} /> Duplicate
                  </button>
                  <button className="btn-ghost w-full justify-start" onClick={() => setStatus(p, p.status === 'archived' ? 'active' : 'archived')}>
                    <Archive size={14} /> {p.status === 'archived' ? 'Restore' : 'Archive'}
                  </button>
                  <button className="btn-ghost w-full justify-start text-danger" onClick={() => setStatus(p, 'deleted')}>
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <NewProjectDialog open={showNew} onClose={() => setShowNew(false)} />
    </div>
  );
}

function TemplateQuick({ t }) {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      const p = await createProject({ name: t.name, aspect_ratio: t.aspect, timeline: t.build(t.aspect), template_id: t.id });
      nav(`/editor/${p.id}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button onClick={start} disabled={busy} className="card shrink-0 w-44 p-3 text-left hover:border-brand transition">
      <div className="h-20 rounded-lg bg-gradient-to-br from-brand/70 to-brand2/70 flex items-center justify-center mb-2">{busy ? <Spinner /> : <LayoutTemplate className="text-white" />}</div>
      <div className="text-sm font-medium truncate">{t.name}</div>
      <div className="text-xs text-muted">{t.aspect}</div>
    </button>
  );
}

export function NewProjectDialog({ open, onClose }) {
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [aspect, setAspect] = useState('16:9');
  const [res, setRes] = useState('1080');
  const [fps, setFps] = useState(30);
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try {
      const short = RESOLUTIONS.find((r) => r.id === res)?.short || 1080;
      const p = await createProject({ name: name || 'Untitled video', aspect_ratio: aspect, short, fps });
      nav(`/editor/${p.id}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New project"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={create} disabled={busy}>
            {busy ? <Spinner /> : <Plus size={16} />} Create
          </button>
        </>
      }
    >
      <Field label="Name">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Untitled video" autoFocus />
      </Field>
      <div className="label mt-4">Aspect ratio</div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {ASPECT_RATIOS.map((a) => (
          <button key={a.id} onClick={() => setAspect(a.id)} className={`card p-3 text-left ${aspect === a.id ? 'border-brand ring-1 ring-brand' : ''}`}>
            <div className="flex items-center gap-2">
              <span className="border-2 border-current rounded-sm text-muted" style={{ width: (a.w / Math.max(a.w, a.h)) * 22, height: (a.h / Math.max(a.w, a.h)) * 22 }} />
              <span className="text-sm font-medium">{a.id}</span>
            </div>
            <div className="text-[11px] text-muted mt-1">{a.hint}</div>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 mt-4">
        <Select label="Resolution" value={res} onChange={setRes} options={RESOLUTIONS.map((r) => ({ value: r.id, label: r.label }))} />
        <Select label="Frame rate" value={String(fps)} onChange={(v) => setFps(Number(v))} options={FRAME_RATES.map((f) => ({ value: String(f), label: `${f} fps` }))} />
      </div>
      <p className="text-xs text-muted mt-3">You can export at a different resolution later. 4K export needs a Pro plan.</p>
    </Modal>
  );
}
