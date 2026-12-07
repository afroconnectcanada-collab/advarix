/** Admin: usage stats, plans, credit prices, asset library, templates, failed jobs, credit adjustments. */
import { useEffect, useState } from 'react';
import { Shield, RefreshCw, Upload, Trash2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { DEFAULT_PLANS, DEFAULT_PRICES } from '@/lib/plans';
import { BUILTIN_TEMPLATES } from '@/editor/templates';
import * as T from '@/editor/timeline';
import { uploadFile, probeMedia } from '@/editor/media';
import { Select, Spinner } from '@/components/ui';

const TABS = ['Overview', 'Plans', 'Credit prices', 'Library', 'Templates', 'Jobs', 'Users'];

export default function Admin() {
  const [tab, setTab] = useState('Overview');
  return (
    <div className="max-w-7xl mx-auto p-4 md:p-8">
      <h1 className="text-2xl font-bold flex items-center gap-2 mb-4">
        <Shield size={22} /> Admin
      </h1>
      <div className="flex gap-1 overflow-x-auto mb-5 border-b border-line">
        {TABS.map((t) => (
          <button key={t} className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 ${tab === t ? 'border-brand text-ink' : 'border-transparent text-muted'}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Overview' && <Overview />}
      {tab === 'Plans' && <Plans />}
      {tab === 'Credit prices' && <Prices />}
      {tab === 'Library' && <Library />}
      {tab === 'Templates' && <TemplatesAdmin />}
      {tab === 'Jobs' && <Jobs />}
      {tab === 'Users' && <Users />}
    </div>
  );
}

function Overview() {
  const [s, setS] = useState(null);
  useEffect(() => {
    base44.functions
      .invoke('adminStats', {})
      .then((r) => setS(r.data))
      .catch(() => setS({ error: 'adminStats function not deployed yet' }));
  }, []);
  if (!s) return <Spinner />;
  if (s.error) return <div className="card p-4 text-danger text-sm">{s.error}</div>;
  const cards = [
    ['Users', s.users],
    ['Paying', s.paying],
    ['Projects', s.projects],
    ['Exports (30 days)', s.renders_30d],
    ['Failed exports (30 days)', s.failed_30d],
    ['AI jobs (30 days)', s.ai_30d],
    ['Credits used (30 days)', s.credits_used_30d],
    ['Est. provider cost (30 days)', s.est_cost_usd_30d != null ? `$${s.est_cost_usd_30d.toFixed(2)}` : '-'],
  ];
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {cards.map(([k, v]) => (
        <div key={k} className="card p-4">
          <div className="text-xs text-muted">{k}</div>
          <div className="text-2xl font-bold mt-1">{v ?? '-'}</div>
        </div>
      ))}
    </div>
  );
}

/** Generic editable table for small admin entities. */
function EntityTable({ entity, columns, defaults, keyField }) {
  const [rows, setRows] = useState(null);
  const [saving, setSaving] = useState('');
  const load = () => base44.entities[entity].list('-created_date', 200).then(setRows);
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const seed = async () => {
    for (const d of defaults) {
      const exists = rows.find((r) => r[keyField] === d[keyField]);
      const { extra, ...data } = d;
      void extra;
      if (!exists) await base44.entities[entity].create(data);
    }
    load();
  };
  const save = async (row) => {
    setSaving(row.id);
    const data = Object.fromEntries(columns.map((c) => [c.key, row[c.key]]));
    await base44.entities[entity].update(row.id, data);
    setSaving('');
  };
  const set = (id, key, value) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  if (!rows) return <Spinner />;
  return (
    <div>
      <button className="btn-secondary mb-3" onClick={seed}>
        <RefreshCw size={14} /> Add missing defaults
      </button>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-muted border-b border-line">
              {columns.map((c) => (
                <th key={c.key} className="p-2 font-medium">
                  {c.label}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line/60">
                {columns.map((c) => (
                  <td key={c.key} className="p-2">
                    {c.type === 'bool' ? (
                      <input type="checkbox" checked={!!r[c.key]} onChange={(e) => set(r.id, c.key, e.target.checked)} />
                    ) : c.type === 'list' ? (
                      <input className="input h-8 min-w-[140px]" value={(r[c.key] || []).join(', ')} onChange={(e) => set(r.id, c.key, e.target.value.split(',').map((x) => x.trim()).filter(Boolean))} />
                    ) : c.readOnly ? (
                      <span className="font-mono">{r[c.key]}</span>
                    ) : (
                      <input className="input h-8 min-w-[80px]" type={c.type === 'number' ? 'number' : 'text'} value={r[c.key] ?? ''} onChange={(e) => set(r.id, c.key, c.type === 'number' ? Number(e.target.value) : e.target.value)} />
                    )}
                  </td>
                ))}
                <td className="p-2">
                  <button className="btn-primary h-8" onClick={() => save(r)} disabled={saving === r.id}>
                    {saving === r.id ? <Spinner /> : 'Save'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const Plans = () => (
  <EntityTable
    entity="PlanConfig"
    keyField="plan"
    defaults={DEFAULT_PLANS}
    columns={[
      { key: 'plan', label: 'Plan', readOnly: true },
      { key: 'label', label: 'Label' },
      { key: 'price_cents', label: 'Price (cents)', type: 'number' },
      { key: 'stripe_price_id', label: 'Stripe price ID' },
      { key: 'max_resolution', label: 'Max res (hd/1080/4k)' },
      { key: 'watermark', label: 'Watermark', type: 'bool' },
      { key: 'monthly_credits', label: 'Credits/mo', type: 'number' },
      { key: 'storage_gb', label: 'Storage GB', type: 'number' },
      { key: 'max_upload_mb', label: 'Max upload MB', type: 'number' },
      { key: 'allow_formats', label: 'Formats', type: 'list' },
    ]}
  />
);

const Prices = () => (
  <div>
    <p className="text-sm text-muted mb-3">Credits charged per action. Keep the credit price above the provider cost so every action makes a margin.</p>
    <EntityTable
      entity="CreditPrice"
      keyField="action"
      defaults={DEFAULT_PRICES}
      columns={[
        { key: 'action', label: 'Action', readOnly: true },
        { key: 'credits', label: 'Credits', type: 'number' },
        { key: 'provider_cost_usd', label: 'Provider cost $', type: 'number' },
        { key: 'note', label: 'Note' },
      ]}
    />
  </div>
);

function Library() {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ kind: 'music', pack: 'Starter', license_name: '', license_url: '', attribution_text: '', commercial_use: true, is_pro: false, mood: '', genre: '' });
  const [busy, setBusy] = useState(false);
  const load = () => base44.entities.LibraryAsset.list('-created_date', 300).then(setRows);
  useEffect(() => {
    load();
  }, []);
  const add = async (files) => {
    if (!files?.length) return;
    if (!form.license_name) return alert('Enter the licence name first (for example "Pixabay Content License"). Every asset needs a licence record.');
    setBusy(true);
    for (const f of files) {
      const url = await uploadFile(f);
      const type = f.type.startsWith('audio') ? 'audio' : f.type.startsWith('video') ? 'video' : 'image';
      let duration_ms = null;
      if (type !== 'image') duration_ms = (await probeMedia(url, type).catch(() => ({}))).duration_ms || null;
      await base44.entities.LibraryAsset.create({ ...form, name: f.name.replace(/\.[^.]+$/, ''), url, preview_url: url, duration_ms, is_published: true });
    }
    setBusy(false);
    load();
  };
  const del = async (r) => {
    if (!window.confirm(`Remove ${r.name}?`)) return;
    await base44.entities.LibraryAsset.delete(r.id);
    load();
  };
  return (
    <div>
      <div className="card p-4 mb-4 grid md:grid-cols-4 gap-3 items-end">
        <Select label="Kind" value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} options={['music', 'sfx', 'sticker', 'overlay', 'font'].map((k) => ({ value: k, label: k }))} />
        <label>
          <span className="label">Pack</span>
          <input className="input" value={form.pack} onChange={(e) => setForm({ ...form, pack: e.target.value })} />
        </label>
        <label>
          <span className="label">Mood / genre</span>
          <input className="input" value={form.mood} onChange={(e) => setForm({ ...form, mood: e.target.value })} placeholder="upbeat" />
        </label>
        <label>
          <span className="label">Licence name *</span>
          <input className="input" value={form.license_name} onChange={(e) => setForm({ ...form, license_name: e.target.value })} />
        </label>
        <label>
          <span className="label">Licence URL</span>
          <input className="input" value={form.license_url} onChange={(e) => setForm({ ...form, license_url: e.target.value })} />
        </label>
        <label>
          <span className="label">Attribution text</span>
          <input className="input" value={form.attribution_text} onChange={(e) => setForm({ ...form, attribution_text: e.target.value })} />
        </label>
        <label className="flex gap-2 items-center text-sm">
          <input type="checkbox" checked={form.is_pro} onChange={(e) => setForm({ ...form, is_pro: e.target.checked })} /> Pro only
        </label>
        <label className="btn-primary cursor-pointer">
          {busy ? <Spinner /> : <Upload size={15} />} Upload files
          <input type="file" multiple hidden onChange={(e) => add(e.target.files)} />
        </label>
      </div>
      <div className="card divide-y divide-line">
        {rows.map((r) => (
          <div key={r.id} className="p-2 flex items-center gap-3 text-sm">
            <span className="chip">{r.kind}</span>
            <span className="flex-1 truncate">{r.name}</span>
            <span className="text-muted hidden md:inline">{r.pack}</span>
            <span className="text-muted hidden md:inline truncate max-w-[200px]">{r.license_name}</span>
            {r.is_pro && <span className="chip text-yellow-400">Pro</span>}
            <button className="btn-icon text-danger" onClick={() => del(r)} aria-label="Delete">
              <Trash2 size={15} />
            </button>
          </div>
        ))}
        {rows.length === 0 && <div className="p-4 text-sm text-muted">No library assets yet. Upload royalty-free music, sound effects and stickers you have the licence for.</div>}
      </div>
    </div>
  );
}

function TemplatesAdmin() {
  const [rows, setRows] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [meta, setMeta] = useState({ name: '', category: 'promo', description: '', is_pro: false });
  const load = () => base44.entities.Template.list('-created_date', 200).then(setRows);
  useEffect(() => {
    load();
  }, []);
  const fromProject = async () => {
    const p = await base44.entities.Project.get(projectId.trim()).catch(() => null);
    if (!p) return alert('Project not found. Copy the ID from the editor URL (/editor/<id>).');
    await base44.entities.Template.create({ ...meta, name: meta.name || p.name, aspect_ratio: p.aspect_ratio, timeline_json: p.timeline_json, is_published: true });
    setProjectId('');
    load();
  };
  const seedBuiltins = async () => {
    for (const t of BUILTIN_TEMPLATES) {
      if (rows.find((r) => r.name === t.name)) continue;
      await base44.entities.Template.create({ name: t.name, category: t.category, aspect_ratio: t.aspect, description: t.description, timeline_json: T.serialize(t.build(t.aspect)), is_published: false });
    }
    load();
  };
  const toggle = async (r, key) => {
    await base44.entities.Template.update(r.id, { [key]: !r[key] });
    load();
  };
  return (
    <div>
      <div className="card p-4 mb-4 grid md:grid-cols-5 gap-3 items-end">
        <label className="md:col-span-2">
          <span className="label">Make a template from a project ID</span>
          <input className="input" value={projectId} onChange={(e) => setProjectId(e.target.value)} placeholder="Project ID" />
        </label>
        <label>
          <span className="label">Name</span>
          <input className="input" value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} />
        </label>
        <Select label="Category" value={meta.category} onChange={(v) => setMeta({ ...meta, category: v })} options={['intro', 'promo', 'product_ad', 'social', 'slideshow', 'announcement', 'event', 'other'].map((c) => ({ value: c, label: c }))} />
        <button className="btn-primary" onClick={fromProject} disabled={!projectId}>
          Create template
        </button>
      </div>
      <button className="btn-secondary mb-3" onClick={seedBuiltins}>
        Copy built-in templates (hidden) for editing
      </button>
      <div className="card divide-y divide-line">
        {rows.map((r) => (
          <div key={r.id} className="p-2 flex items-center gap-3 text-sm">
            <span className="flex-1">{r.name}</span>
            <span className="chip">{r.category}</span>
            <span className="chip">{r.aspect_ratio}</span>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={!!r.is_published} onChange={() => toggle(r, 'is_published')} /> Published
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={!!r.is_pro} onChange={() => toggle(r, 'is_pro')} /> Pro
            </label>
            <button className="btn-icon text-danger" aria-label="Delete" onClick={async () => window.confirm('Delete template?') && (await base44.entities.Template.delete(r.id), load())}>
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Jobs() {
  const [jobs, setJobs] = useState(null);
  const [ai, setAi] = useState([]);
  useEffect(() => {
    base44.entities.RenderJob.filter({ status: 'failed' }, '-created_date', 50).then(setJobs).catch(() => setJobs([]));
    base44.entities.AIJob.filter({ status: 'failed' }, '-created_date', 50).then(setAi).catch(() => {});
  }, []);
  if (!jobs) return <Spinner />;
  return (
    <div className="space-y-4">
      <h3 className="font-semibold">Failed exports</h3>
      <div className="card divide-y divide-line text-sm">
        {jobs.map((j) => (
          <div key={j.id} className="p-2">
            <span className="text-muted">{new Date(j.created_date).toLocaleString()}</span> · project {j.project_id} · {j.resolution} · <span className="text-danger">{j.error}</span>
          </div>
        ))}
        {jobs.length === 0 && <div className="p-3 text-muted">None 🎉</div>}
      </div>
      <h3 className="font-semibold">Failed AI jobs</h3>
      <div className="card divide-y divide-line text-sm">
        {ai.map((j) => (
          <div key={j.id} className="p-2">
            <span className="text-muted">{new Date(j.created_date).toLocaleString()}</span> · {j.type} · {j.provider} · <span className="text-danger">{j.error}</span>
          </div>
        ))}
        {ai.length === 0 && <div className="p-3 text-muted">None</div>}
      </div>
    </div>
  );
}

function Users() {
  const [userId, setUserId] = useState('');
  const [amount, setAmount] = useState(50);
  const [note, setNote] = useState('Support credit');
  const [msg, setMsg] = useState('');
  const go = async () => {
    const r = await base44.functions.invoke('adminAdjustCredits', { user_id: userId.trim(), amount: Number(amount), note }).catch((e) => ({ data: { error: e.message } }));
    setMsg(r.data?.error || `Done. New balance: ${r.data?.balance}`);
  };
  return (
    <div className="card p-4 max-w-xl space-y-3">
      <h3 className="font-semibold">Adjust a user's credits</h3>
      <p className="text-sm text-muted">Find the user ID in Base44 → Data → User. Use a negative number to remove credits.</p>
      <input className="input" placeholder="User ID" value={userId} onChange={(e) => setUserId(e.target.value)} />
      <div className="flex gap-2">
        <input className="input w-32" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <button className="btn-primary" onClick={go} disabled={!userId}>
        Apply
      </button>
      {msg && <div className="text-sm">{msg}</div>}
    </div>
  );
}
