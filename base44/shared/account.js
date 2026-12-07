/**
 * Account helpers shared by backend functions: plan lookup, prices, credit ledger.
 *
 * Credits model (CreditLedger):
 *   balance = sum of all `amount` values for the user.
 *   grant    +N  monthly plan credits         purchase +N  top-up pack
 *   reserve  -N  held when a job starts       refund   +N  job failed / cost lower
 *   commit    0  marks a reserved job as charged (for reporting)
 *   adjust   ±N  admin change or expiry of unused monthly credits
 *
 * `sr` is always the service-role client: base44.asServiceRole.
 */
import { DEFAULT_PLANS, DEFAULT_PRICES } from './plans.js';

export class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/** JSON response helper. */
export const json = (data, status = 200) => Response.json(data, { status });

/** Run a handler and turn thrown errors into `{ error }` JSON the frontend shows. */
export async function handle(fn) {
  try {
    return await fn();
  } catch (e) {
    console.error(e);
    const status = e instanceof AppError ? e.status : 500;
    const message = e instanceof AppError ? e.message : 'Something went wrong. Please try again.';
    return json({ error: message }, status === 401 ? 401 : 200);
  }
}

export async function requireUser(base44) {
  const user = await base44.auth.me().catch(() => null);
  if (!user) throw new AppError('Please log in.', 401);
  return user;
}

export function env(name, required = true) {
  const v = Deno.env.get(name);
  if (!v && required) throw new AppError(`This feature is not set up yet (missing ${name}). The app owner must add it in Base44 → Settings → Secrets.`);
  return v || '';
}

/** Current plan id for a user, from their Subscription. */
export async function planIdFor(sr, userId) {
  const subs = await sr.entities.Subscription.filter({ owner_id: userId }, '-created_date', 5).catch(() => []);
  const live = subs.find((s) => s.plan === 'lifetime' || ['active', 'trialing', 'past_due'].includes(s.status));
  return live?.plan || 'free';
}

export async function planLimits(sr, planId) {
  const rows = await sr.entities.PlanConfig.filter({ plan: planId }, '-created_date', 1).catch(() => []);
  return { ...(DEFAULT_PLANS[planId] || DEFAULT_PLANS.free), ...stripEmpty(rows[0] || {}) };
}

export async function priceMap(sr) {
  const rows = await sr.entities.CreditPrice.list('-created_date', 100).catch(() => []);
  const out = { ...DEFAULT_PRICES };
  for (const r of rows) if (r.action && typeof r.credits === 'number') out[r.action] = r.credits;
  return out;
}

function stripEmpty(o) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ''));
}

export async function ledgerOf(sr, userId, limit = 5000) {
  return sr.entities.CreditLedger.filter({ owner_id: userId }, '-created_date', limit).catch(() => []);
}

export async function balanceOf(sr, userId) {
  const rows = await ledgerOf(sr, userId);
  return rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
}

export async function addEntry(sr, userId, type, amount, note = '', job_ref = '') {
  const bal = await balanceOf(sr, userId);
  return sr.entities.CreditLedger.create({ owner_id: userId, type, amount, note, job_ref, balance_after: bal + amount });
}

/** Hold credits for a job. Throws a friendly error if the user doesn't have enough. */
export async function reserve(sr, userId, amount, note, job_ref = '') {
  if (amount <= 0) return;
  const bal = await balanceOf(sr, userId);
  if (bal < amount) throw new AppError(`This needs ${amount} credits and you have ${bal}. Upgrade or buy a credit pack in Settings.`);
  await sr.entities.CreditLedger.create({ owner_id: userId, type: 'reserve', amount: -amount, note, job_ref, balance_after: bal - amount });
}

/** Finish a reserved job: charge `actual`, give back the rest. */
export async function settle(sr, userId, reserved, actual, note, job_ref = '') {
  await sr.entities.CreditLedger.create({ owner_id: userId, type: 'commit', amount: 0, note: `${note} (${actual} credits)`, job_ref });
  if (reserved > actual) await addEntry(sr, userId, 'refund', reserved - actual, `${note} - unused credits returned`, job_ref);
}

export async function refund(sr, userId, amount, note, job_ref = '') {
  if (amount > 0) await addEntry(sr, userId, 'refund', amount, note, job_ref);
}

/**
 * Monthly credits: once per calendar month (and when the plan changes) the user
 * gets their plan's credits. Unused credits from the previous monthly grant
 * expire; purchased credits never expire.
 */
export async function ensureMonthlyGrant(sr, userId, planId, limits) {
  const month = new Date().toISOString().slice(0, 7);
  const ref = `grant:${userId}:${month}:${planId}`;
  const rows = await ledgerOf(sr, userId);
  if (rows.some((r) => r.job_ref === ref)) return;

  const lastGrant = rows.find((r) => r.type === 'grant');
  const balance = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  if (lastGrant) {
    // Credits bought since the last grant are protected from expiry.
    const boughtSince = rows.filter((r) => r.type === 'purchase' && r.created_date > lastGrant.created_date).reduce((s, r) => s + r.amount, 0);
    const expire = Math.min(Math.max(0, balance - boughtSince), lastGrant.amount);
    if (expire > 0) await sr.entities.CreditLedger.create({ owner_id: userId, type: 'adjust', amount: -expire, note: 'Unused monthly credits expired', job_ref: `expire:${ref}`, balance_after: balance - expire });
  }
  const amount = Number(limits.monthly_credits) || 0;
  await sr.entities.CreditLedger.create({ owner_id: userId, type: 'grant', amount, note: `${limits.label || planId} monthly credits`, job_ref: ref });

  // Two requests at the same moment could both grant; keep only the first.
  const dupes = (await sr.entities.CreditLedger.filter({ job_ref: ref }, 'created_date', 10).catch(() => [])).slice(1);
  for (const d of dupes) await sr.entities.CreditLedger.delete(d.id).catch(() => {});
  const expDupes = (await sr.entities.CreditLedger.filter({ job_ref: `expire:${ref}` }, 'created_date', 10).catch(() => [])).slice(1);
  for (const d of expDupes) await sr.entities.CreditLedger.delete(d.id).catch(() => {});
}

/** Everything the frontend needs about the signed-in user's plan. */
export async function accountFor(sr, user) {
  const plan = await planIdFor(sr, user.id);
  const limits = await planLimits(sr, plan);
  await ensureMonthlyGrant(sr, user.id, plan, limits);
  const [prices, rows] = await Promise.all([priceMap(sr), ledgerOf(sr, user.id)]);
  const credits = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  return { plan, limits, prices, credits, ledger: rows.slice(0, 20).map(({ id, created_date, type, amount, note }) => ({ id, created_date, type, amount, note })) };
}

export async function audit(sr, actor_id, action, target = '', details = '') {
  await sr.entities.AuditLog.create({ actor_id, action, target, details: typeof details === 'string' ? details : JSON.stringify(details) }).catch(() => {});
}

/** Record an AI job for history/admin. Returns the record (or null). */
export async function aiJob(sr, data) {
  return sr.entities.AIJob.create(data).catch(() => null);
}
