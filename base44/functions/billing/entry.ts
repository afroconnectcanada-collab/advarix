/**
 * billing - Stripe Checkout and Customer Portal.
 *   { action: 'checkout', plan }      -> { url }  subscription (pro_monthly/pro_annual) or one-time (lifetime)
 *   { action: 'topup', pack }         -> { url }  one-time credit pack
 *   { action: 'portal' }              -> { url }  manage / cancel subscription
 * Secrets: STRIPE_SECRET_KEY, STRIPE_PRICE_PRO_MONTHLY, STRIPE_PRICE_PRO_ANNUAL,
 *          STRIPE_PRICE_LIFETIME, STRIPE_PRICE_CREDITS_100
 *          (a PlanConfig.stripe_price_id overrides the plan secrets)
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { AppError, env, handle, json, requireUser } from '../../shared/account.js';

const PLANS = { pro_monthly: 'subscription', pro_annual: 'subscription', lifetime: 'payment' };
const PACKS = { credits_100: { credits: 100, secret: 'STRIPE_PRICE_CREDITS_100' } };

/** Call Stripe's REST API with form encoding (no SDK needed). */
async function stripe(path, params) {
  const body = new URLSearchParams();
  const add = (prefix, v) => {
    if (v === undefined || v === null) return;
    if (typeof v === 'object') for (const [k, x] of Object.entries(v)) add(`${prefix}[${k}]`, x);
    else body.append(prefix, String(v));
  };
  for (const [k, v] of Object.entries(params)) add(k, v);
  const r = await fetch(`https://api.stripe.com/v1/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${env('STRIPE_SECRET_KEY')}`, 'content-type': 'application/x-www-form-urlencoded' }, body });
  const data = await r.json();
  if (!r.ok) {
    console.error('Stripe error', JSON.stringify(data).slice(0, 500));
    throw new AppError(data?.error?.message || 'Payment service error.');
  }
  return data;
}

Deno.serve((req) =>
  handle(async () => {
    const base44 = createClientFromRequest(req);
    const user = await requireUser(base44);
    const sr = base44.asServiceRole;
    const { action, plan, pack } = await req.json();
    // Only ever send users back to this app's own address.
    const origin = req.headers.get('origin') || new URL(req.url).origin;
    const back = `${origin}/settings`;

    const subs = await sr.entities.Subscription.filter({ owner_id: user.id }, '-created_date', 1).catch(() => []);
    const customer = subs[0]?.stripe_customer_id;

    if (action === 'portal') {
      if (!customer) throw new AppError('No subscription found.');
      const s = await stripe('billing_portal/sessions', { customer, return_url: back });
      return json({ url: s.url });
    }

    let price = '';
    let mode = 'payment';
    const metadata = { user_id: user.id };
    if (action === 'checkout') {
      if (!PLANS[plan]) throw new AppError('Unknown plan.');
      const cfg = (await sr.entities.PlanConfig.filter({ plan }, '-created_date', 1).catch(() => []))[0];
      price = cfg?.stripe_price_id || env(`STRIPE_PRICE_${plan.toUpperCase()}`);
      mode = PLANS[plan];
      Object.assign(metadata, { kind: 'plan', plan });
    } else if (action === 'topup') {
      const p = PACKS[pack];
      if (!p) throw new AppError('Unknown credit pack.');
      price = env(p.secret);
      Object.assign(metadata, { kind: 'topup', credits: p.credits });
    } else throw new AppError('Unknown action.');

    const params = {
      mode,
      'line_items[0][price]': price,
      'line_items[0][quantity]': 1,
      client_reference_id: user.id,
      success_url: `${back}?checkout=success`,
      cancel_url: `${back}?checkout=cancel`,
      metadata,
      allow_promotion_codes: 'true',
    };
    if (customer) params.customer = customer;
    else params.customer_email = user.email;
    if (mode === 'subscription') params.subscription_data = { metadata };
    else params.customer_creation = 'always';
    const s = await stripe('checkout/sessions', params);
    return json({ url: s.url });
  })
);
