/** Public pricing page. Prices come from PlanConfig (admin editable); Stripe Checkout via the `billing` function. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/hooks/useAuth';
import { Logo, Spinner } from '@/components/ui';
import { DEFAULT_PLANS } from '@/lib/plans';

export default function Pricing() {
  const { user, account, login } = useAuth() || {};
  const [plans, setPlans] = useState(DEFAULT_PLANS);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    base44.entities.PlanConfig.list('price_cents', 20)
      .then((rows) => {
        if (!rows?.length) return;
        setPlans(DEFAULT_PLANS.map((d) => ({ ...d, ...(rows.find((r) => r.plan === d.plan) || {}) })));
      })
      .catch(() => {});
  }, []);

  const buy = async (plan) => {
    if (!user) return login?.(window.location.href);
    setBusy(plan);
    setErr('');
    try {
      const res = await base44.functions.invoke('billing', { action: 'checkout', plan, return_url: window.location.origin + '/settings' });
      if (res.data?.url) window.location.href = res.data.url;
      else setErr(res.data?.error || 'Checkout is not available yet.');
    } catch {
      setErr('Checkout is not available yet.');
    }
    setBusy('');
  };

  const fmt = (p) => (p.price_cents ? `$${(p.price_cents / 100).toFixed(p.price_cents % 100 ? 2 : 0)}` : '$0');
  const per = { free: '', pro_monthly: '/month', pro_annual: '/year', lifetime: ' once' };

  return (
    <div className="min-h-full">
      <header className="h-14 flex items-center px-4 md:px-8 border-b border-line">
        <Link to="/">
          <Logo />
        </Link>
        <Link to={user ? '/dashboard' : '/'} className="ml-auto btn-ghost">
          {user ? 'Back to app' : 'Home'}
        </Link>
      </header>
      <div className="max-w-6xl mx-auto p-4 md:p-10">
        <h1 className="text-3xl md:text-4xl font-extrabold text-center">Simple pricing</h1>
        <p className="text-center text-muted mt-2 mb-8">Start free. Upgrade for 4K, no watermark and more AI credits.</p>
        {err && <div className="card p-3 mb-4 text-sm text-danger text-center">{err}</div>}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {plans.map((p) => {
            const current = (account?.plan || 'free') === p.plan;
            return (
              <div key={p.plan} className={`card p-5 flex flex-col ${p.plan === 'pro_annual' ? 'border-brand ring-1 ring-brand' : ''}`}>
                {p.plan === 'pro_annual' && <span className="chip self-start mb-2 text-brand border-brand">Best value</span>}
                <div className="font-semibold">{p.label}</div>
                <div className="text-3xl font-extrabold mt-2">
                  {fmt(p)}
                  <span className="text-sm text-muted font-normal">{per[p.plan]}</span>
                </div>
                <ul className="text-sm mt-4 space-y-2 flex-1">
                  {[
                    `Export up to ${p.max_resolution === '4k' ? '4K' : p.max_resolution === '1080' ? '1080p' : '720p'}`,
                    p.watermark ? 'Small watermark on exports' : 'No watermark',
                    `${p.monthly_credits} AI credits / month`,
                    `${p.storage_gb} GB storage`,
                    `Uploads up to ${p.max_upload_mb >= 1024 ? `${p.max_upload_mb / 1024} GB` : `${p.max_upload_mb} MB`}`,
                    ...(p.extra || []),
                  ].map((f) => (
                    <li key={f} className="flex gap-2">
                      <Check size={16} className="text-ok shrink-0 mt-0.5" /> {f}
                    </li>
                  ))}
                </ul>
                {p.plan === 'free' ? (
                  <Link to={user ? '/dashboard' : '/dashboard'} className="btn-secondary mt-5">
                    {current ? 'Current plan' : 'Start free'}
                  </Link>
                ) : (
                  <button className="btn-primary mt-5" disabled={current || busy === p.plan} onClick={() => buy(p.plan)}>
                    {busy === p.plan ? <Spinner /> : current ? 'Current plan' : 'Upgrade'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <p className="text-xs text-muted text-center mt-6">
          Need more AI credits? Buy a top-up pack from Settings. Prices in USD; taxes may apply. Cancel anytime from Settings.
        </p>
      </div>
    </div>
  );
}
