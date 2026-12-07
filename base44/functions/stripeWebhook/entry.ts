/**
 * stripeWebhook - Stripe calls this after payments and subscription changes.
 * Add the function URL in Stripe → Developers → Webhooks with events:
 *   checkout.session.completed, customer.subscription.updated, customer.subscription.deleted
 * Secrets: STRIPE_WEBHOOK_SECRET (whsec_...)
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { addEntry, audit } from '../../shared/account.js';

const enc = new TextEncoder();

/** Verify Stripe's signature header (HMAC-SHA256, 5 minute tolerance). */
async function verify(payload, header, secret) {
  const parts = Object.fromEntries((header || '').split(',').map((p) => p.split('=')));
  const sigs = (header || '').split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${payload}`)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
  return sigs.some((s) => s.length === hex.length && timingSafeEqual(s, hex));
}
function timingSafeEqual(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const PLAN_STATUS = { active: 'active', trialing: 'trialing', past_due: 'past_due', canceled: 'canceled', unpaid: 'past_due', incomplete: 'incomplete', incomplete_expired: 'canceled' };

Deno.serve(async (req) => {
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  const payload = await req.text();
  if (!secret || !(await verify(payload, req.headers.get('stripe-signature'), secret))) return new Response('bad signature', { status: 400 });

  const event = JSON.parse(payload);
  const sr = createClientFromRequest(req).asServiceRole;
  const obj = event.data?.object || {};

  try {
    if (event.type === 'checkout.session.completed') {
      const userId = obj.client_reference_id || obj.metadata?.user_id;
      if (!userId) return new Response('no user', { status: 200 });
      const ref = `stripe:${obj.id}`;
      const already = await sr.entities.CreditLedger.filter({ job_ref: ref }, '-created_date', 1).catch(() => []);
      const seen = await sr.entities.AuditLog.filter({ target: ref }, '-created_date', 1).catch(() => []);
      if (already.length || seen.length) return new Response('ok', { status: 200 }); // Stripe retries - only once

      if (obj.metadata?.kind === 'topup') {
        await addEntry(sr, userId, 'purchase', Number(obj.metadata.credits) || 0, 'Credit pack', ref);
      } else if (obj.metadata?.kind === 'plan') {
        const plan = obj.metadata.plan;
        const existing = (await sr.entities.Subscription.filter({ owner_id: userId }, '-created_date', 1).catch(() => []))[0];
        const data = { owner_id: userId, owner_email: obj.customer_details?.email || obj.customer_email || '', stripe_customer_id: obj.customer, stripe_subscription_id: obj.subscription || '', plan, status: 'active' };
        if (existing) await sr.entities.Subscription.update(existing.id, data);
        else await sr.entities.Subscription.create(data);
      }
      await audit(sr, userId, 'stripe_checkout', ref, { kind: obj.metadata?.kind, plan: obj.metadata?.plan, amount: obj.amount_total });
    }

    if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      const sub = (await sr.entities.Subscription.filter({ stripe_subscription_id: obj.id }, '-created_date', 1).catch(() => []))[0];
      if (sub && sub.plan !== 'lifetime') {
        const status = event.type === 'customer.subscription.deleted' ? 'canceled' : PLAN_STATUS[obj.status] || 'active';
        await sr.entities.Subscription.update(sub.id, { status, current_period_end: obj.current_period_end ? new Date(obj.current_period_end * 1000).toISOString() : sub.current_period_end });
        await audit(sr, sub.owner_id, 'subscription_' + status, obj.id);
      }
    }
  } catch (e) {
    console.error('webhook error', e);
    return new Response('error', { status: 500 }); // Stripe will retry
  }
  return new Response('ok', { status: 200 });
});
