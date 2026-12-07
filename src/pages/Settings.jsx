/** Account settings: plan & credits, billing portal, brand kit, theme, data export/deletion. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, CreditCard, Palette, Trash2, Plus, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { uploadFile } from '@/editor/media';
import { FONTS } from '@/editor/presets';
import { Select, Spinner, Field } from '@/components/ui';

export default function Settings() {
  const { user, account, refreshAccount, logout } = useAuth();
  const [theme, setTheme] = useTheme();
  const ledger = account?.ledger || [];
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('checkout') === 'success') {
      setMsg('Thanks! Your plan will update in a few seconds.');
      setTimeout(refreshAccount, 4000);
    }
  }, [refreshAccount]);

  const billing = async (action, extra = {}) => {
    setBusy(action);
    try {
      const res = await base44.functions.invoke('billing', { action, return_url: window.location.origin + '/settings', ...extra });
      if (res.data?.url) window.location.href = res.data.url;
      else setMsg(res.data?.error || 'Not available.');
    } catch {
      setMsg('Billing is not set up yet.');
    }
    setBusy('');
  };

  const deleteAccountData = async () => {
    if (!window.confirm('Delete ALL your projects, media and brand kits? This cannot be undone.')) return;
    if (window.prompt('Type DELETE to confirm') !== 'DELETE') return;
    setBusy('delete');
    try {
      await base44.functions.invoke('deleteMyData', {});
      setMsg('Your data was deleted. To close the login itself, contact support.');
    } catch {
      setMsg('Deletion failed. Please contact support.');
    }
    setBusy('');
  };

  const planLabel = { free: 'Free', pro_monthly: 'Pro Monthly', pro_annual: 'Pro Annual', lifetime: 'Lifetime' }[account?.plan || 'free'];

  return (
    <div className="max-w-4xl mx-auto p-4 md:p-8 space-y-6">
      <h1 className="text-2xl font-bold">Settings</h1>
      {msg && <div className="card p-3 text-sm">{msg}</div>}

      <section className="card p-5">
        <h2 className="font-semibold flex items-center gap-2 mb-3">
          <CreditCard size={17} /> Plan & billing
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="text-lg font-bold">{planLabel}</div>
            <div className="text-sm text-muted">
              <Sparkles size={13} className="inline text-brand" /> {account?.credits ?? 0} AI credits left
            </div>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            {account?.plan === 'free' || !account?.plan ? (
              <Link to="/pricing" className="btn-primary">
                Upgrade
              </Link>
            ) : (
              <button className="btn-secondary" onClick={() => billing('portal')} disabled={busy === 'portal'}>
                {busy === 'portal' ? <Spinner /> : 'Manage subscription'}
              </button>
            )}
            <button className="btn-secondary" onClick={() => billing('topup', { pack: 'credits_100' })} disabled={busy === 'topup'}>
              {busy === 'topup' ? <Spinner /> : 'Buy 100 credits'}
            </button>
          </div>
        </div>
        {ledger.length > 0 && (
          <details className="mt-4">
            <summary className="text-sm text-muted cursor-pointer">Credit history</summary>
            <table className="w-full text-sm mt-2">
              <tbody>
                {ledger.map((l) => (
                  <tr key={l.id} className="border-b border-line/60">
                    <td className="py-1 text-muted">{new Date(l.created_date).toLocaleDateString()}</td>
                    <td className="py-1 capitalize">{l.type}</td>
                    <td className="py-1 text-muted">{l.note}</td>
                    <td className={`py-1 text-right ${l.amount < 0 ? 'text-danger' : 'text-ok'}`}>{l.amount > 0 ? `+${l.amount}` : l.amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </section>

      <section className="card p-5">
        <h2 className="font-semibold mb-3">Appearance</h2>
        <Select label="Theme" value={theme} onChange={setTheme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} className="max-w-xs" />
      </section>

      <BrandKitSection />

      <section className="card p-5">
        <h2 className="font-semibold mb-1">Your data</h2>
        <p className="text-sm text-muted mb-3">Signed in as {user?.email}. You can delete all your projects, media and brand kits at any time.</p>
        <div className="flex gap-2 flex-wrap">
          <button className="btn-danger" onClick={deleteAccountData} disabled={busy === 'delete'}>
            {busy === 'delete' ? <Spinner /> : <Trash2 size={15} />} Delete my data
          </button>
          <button className="btn-secondary" onClick={logout}>
            Log out
          </button>
        </div>
      </section>
    </div>
  );
}

function BrandKitSection() {
  const [kit, setKit] = useState(null);
  const [saving, setSaving] = useState(false);
  const [newColor, setNewColor] = useState('#7c5cff');

  useEffect(() => {
    (async () => {
      const me = await base44.auth.me();
      const list = await base44.entities.BrandKit.filter({ created_by_id: me.id }, '-created_date', 1).catch(() => []);
      setKit(list[0] || { name: 'My brand', colors: ['#7c5cff', '#ff5c8a', '#111827'], heading_font: 'Montserrat', body_font: 'Inter', default_cta: '' });
    })();
  }, []);

  const upload = async (field, file) => {
    if (!file) return;
    setSaving(true);
    try {
      const url = await uploadFile(file);
      setKit((k) => ({ ...k, [field]: url }));
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    setSaving(true);
    const { id, created_date, updated_date, created_by_id, created_by, ...data } = kit;
    void created_date, updated_date, created_by_id, created_by;
    const saved = id ? await base44.entities.BrandKit.update(id, data) : await base44.entities.BrandKit.create(data);
    setKit({ ...kit, ...saved });
    setSaving(false);
  };

  if (!kit)
    return (
      <section className="card p-5">
        <Spinner />
      </section>
    );

  return (
    <section className="card p-5">
      <h2 className="font-semibold flex items-center gap-2 mb-1">
        <Palette size={17} /> Brand kit
      </h2>
      <p className="text-sm text-muted mb-4">Your logo, colours and fonts appear in the editor's Text and Effects panels.</p>
      <div className="grid md:grid-cols-2 gap-4">
        <Field label="Logo">
          <div className="flex items-center gap-3">
            {kit.logo_url ? <img src={kit.logo_url} alt="Logo" className="h-12 w-12 object-contain checker rounded" /> : <div className="h-12 w-12 rounded bg-panel2" />}
            <input type="file" accept="image/*" onChange={(e) => upload('logo_url', e.target.files?.[0])} className="text-sm" />
          </div>
        </Field>
        <Field label="Watermark (Pro: replaces the Advarix watermark)">
          <div className="flex items-center gap-3">
            {kit.watermark_url ? <img src={kit.watermark_url} alt="Watermark" className="h-12 w-12 object-contain checker rounded" /> : <div className="h-12 w-12 rounded bg-panel2" />}
            <input type="file" accept="image/png" onChange={(e) => upload('watermark_url', e.target.files?.[0])} className="text-sm" />
          </div>
        </Field>
        <Field label="Colours">
          <div className="flex flex-wrap items-center gap-2">
            {(kit.colors || []).map((c, i) => (
              <span key={i} className="relative group">
                <span className="block h-8 w-8 rounded border border-line" style={{ background: c }} title={c} />
                <button className="absolute -top-1.5 -right-1.5 bg-panel rounded-full hidden group-hover:block" aria-label={`Remove ${c}`} onClick={() => setKit({ ...kit, colors: kit.colors.filter((_, j) => j !== i) })}>
                  <X size={12} />
                </button>
              </span>
            ))}
            <input type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} className="h-8 w-8 bg-transparent" aria-label="Pick colour" />
            <button className="btn-icon" aria-label="Add colour" onClick={() => setKit({ ...kit, colors: [...(kit.colors || []), newColor] })}>
              <Plus size={16} />
            </button>
          </div>
        </Field>
        <Field label="Call to action">
          <input className="input" value={kit.default_cta || ''} onChange={(e) => setKit({ ...kit, default_cta: e.target.value })} placeholder="Shop now at example.com" />
        </Field>
        <Select label="Heading font" value={kit.heading_font} onChange={(v) => setKit({ ...kit, heading_font: v })} options={FONTS.map((f) => ({ value: f, label: f }))} />
        <Select label="Body font" value={kit.body_font} onChange={(v) => setKit({ ...kit, body_font: v })} options={FONTS.map((f) => ({ value: f, label: f }))} />
      </div>
      <button className="btn-primary mt-4" onClick={save} disabled={saving}>
        {saving ? <Spinner /> : 'Save brand kit'}
      </button>
    </section>
  );
}
