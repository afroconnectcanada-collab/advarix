/** Template gallery: built-in templates plus admin-published Template records. */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutTemplate, Crown } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/hooks/useAuth';
import { createProject } from '@/lib/projects';
import { BUILTIN_TEMPLATES } from '@/editor/templates';
import * as T from '@/editor/timeline';
import { Spinner } from '@/components/ui';

const CATS = ['all', 'intro', 'promo', 'product_ad', 'social', 'slideshow', 'announcement', 'event', 'other'];

export default function Templates() {
  const nav = useNavigate();
  const { account } = useAuth();
  const [cat, setCat] = useState('all');
  const [custom, setCustom] = useState([]);
  const [busy, setBusy] = useState(null);
  const isPro = account?.plan && account.plan !== 'free';

  useEffect(() => {
    base44.entities.Template.filter({ is_published: true }, '-created_date', 100).then(setCustom).catch(() => setCustom([]));
  }, []);

  const items = [
    ...BUILTIN_TEMPLATES.map((t) => ({ key: t.id, name: t.name, category: t.category, aspect: t.aspect, description: t.description, is_pro: false, make: () => t.build(t.aspect) })),
    ...custom.map((t) => ({ key: t.id, name: t.name, category: t.category, aspect: t.aspect_ratio || '16:9', description: t.description, preview: t.preview_url, is_pro: t.is_pro, make: () => T.deserialize(t.timeline_json) })),
  ].filter((t) => cat === 'all' || t.category === cat);

  const use = async (t) => {
    if (t.is_pro && !isPro) return nav('/pricing');
    setBusy(t.key);
    try {
      const p = await createProject({ name: t.name, aspect_ratio: t.aspect, timeline: t.make(), template_id: t.key });
      nav(`/editor/${p.id}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-8">
      <h1 className="text-2xl font-bold mb-1">Templates</h1>
      <p className="text-muted mb-5">Pick a starting point, then swap in your own clips, logo and text.</p>
      <div className="flex gap-2 overflow-x-auto pb-2 mb-4">
        {CATS.map((c) => (
          <button key={c} className={`chip capitalize whitespace-nowrap ${cat === c ? 'border-brand text-brand' : ''}`} onClick={() => setCat(c)}>
            {c.replace('_', ' ')}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {items.map((t) => (
          <div key={t.key} className="card overflow-hidden flex flex-col">
            <div className="aspect-video bg-gradient-to-br from-brand/60 to-brand2/60 flex items-center justify-center relative">
              {t.preview ? <video src={t.preview} muted loop autoPlay playsInline className="w-full h-full object-cover" /> : <LayoutTemplate size={36} className="text-white" />}
              {t.is_pro && (
                <span className="chip absolute top-2 right-2 bg-black/60 text-yellow-300 border-0">
                  <Crown size={11} /> Pro
                </span>
              )}
            </div>
            <div className="p-3 flex-1 flex flex-col">
              <div className="font-medium">{t.name}</div>
              <div className="text-xs text-muted mb-3 flex-1">
                {t.aspect} · {t.description}
              </div>
              <button className="btn-primary w-full" onClick={() => use(t)} disabled={busy === t.key}>
                {busy === t.key ? <Spinner /> : 'Use template'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
