/** adminStats - simple usage and cost numbers for the Admin page (admins only). */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { AppError, handle, json, requireUser } from '../../shared/account.js';

Deno.serve((req) =>
  handle(async () => {
    const base44 = createClientFromRequest(req);
    const user = await requireUser(base44);
    if (user.role !== 'admin') throw new AppError('Admins only.', 403);
    const sr = base44.asServiceRole;
    const since = new Date(Date.now() - 30 * 86400000).toISOString();
    const recent = (rows) => rows.filter((r) => r.created_date >= since);

    const [users, subs, projects, renders, ai, ledger, prices] = await Promise.all([
      sr.entities.User.list('-created_date', 10000).catch(() => []),
      sr.entities.Subscription.list('-created_date', 10000).catch(() => []),
      sr.entities.Project.list('-created_date', 10000).catch(() => []),
      sr.entities.RenderJob.list('-created_date', 5000).catch(() => []),
      sr.entities.AIJob.list('-created_date', 5000).catch(() => []),
      sr.entities.CreditLedger.list('-created_date', 10000).catch(() => []),
      sr.entities.CreditPrice.list('-created_date', 100).catch(() => []),
    ]);
    const costPerCredit = {};
    for (const p of prices) if (p.credits) costPerCredit[p.action] = (p.provider_cost_usd || 0) / p.credits;

    const r30 = recent(renders);
    const minutes = (j) => Math.ceil((j.duration_ms || 0) / 60000);
    const renderCost = r30.filter((j) => j.status === 'done').reduce((s, j) => s + minutes(j) * ((prices.find((p) => p.action === `render_minute_${j.resolution}`)?.provider_cost_usd) ?? 0.2), 0);
    const aiCost = recent(ai).filter((j) => j.status === 'done').reduce((s, j) => s + (j.credits_charged || 0) * (costPerCredit[{ captions: 'captions_minute', tts: 'tts_1000_chars', translate: 'translate_1000_chars' }[j.type]] ?? 0.05), 0);

    return json({
      users: users.length,
      paying: subs.filter((s) => s.plan === 'lifetime' || s.status === 'active' || s.status === 'trialing').length,
      projects: projects.filter((p) => p.status !== 'deleted').length,
      renders_30d: r30.length,
      failed_30d: r30.filter((j) => j.status === 'failed').length,
      ai_30d: recent(ai).length,
      credits_used_30d: -recent(ledger).filter((l) => l.type === 'reserve').reduce((s, l) => s + l.amount, 0) - recent(ledger).filter((l) => l.type === 'refund').reduce((s, l) => s + l.amount, 0),
      est_cost_usd_30d: renderCost + aiCost,
    });
  })
);
