/** adminAdjustCredits - admins add or remove credits for a user (logged in AuditLog). */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { AppError, addEntry, audit, balanceOf, handle, json, requireUser } from '../../shared/account.js';

Deno.serve((req) =>
  handle(async () => {
    const base44 = createClientFromRequest(req);
    const admin = await requireUser(base44);
    if (admin.role !== 'admin') throw new AppError('Admins only.', 403);
    const sr = base44.asServiceRole;
    const { user_id, amount, note = 'Admin adjustment' } = await req.json();
    const n = Math.round(Number(amount));
    if (!user_id || !n || Math.abs(n) > 100000) throw new AppError('Enter a user ID and a non-zero amount.');
    await addEntry(sr, user_id, 'adjust', n, String(note).slice(0, 200), `admin:${admin.id}`);
    await audit(sr, admin.id, 'adjust_credits', user_id, { amount: n, note });
    return json({ balance: await balanceOf(sr, user_id) });
  })
);
