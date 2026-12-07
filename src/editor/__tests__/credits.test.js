/** Tests for the server credit ledger helpers (base44/shared/account.js) using an in-memory fake database. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reserve, refund, settle, balanceOf, ensureMonthlyGrant, AppError } from '../../../base44/shared/account.js';

function fakeDb() {
  const tables = {};
  let n = 0;
  const entity = (name) => {
    tables[name] ??= [];
    const rows = tables[name];
    return {
      async filter(q, sort, limit = 50) {
        let out = rows.filter((r) => Object.entries(q).every(([k, v]) => r[k] === v));
        if (sort === '-created_date') out = [...out].reverse();
        return out.slice(0, limit);
      },
      async list(sort, limit) {
        return this.filter({}, sort, limit);
      },
      async create(d) {
        const r = { id: `id${++n}`, created_date: new Date(Date.now() + n).toISOString(), ...d };
        rows.push(r);
        return r;
      },
      async delete(id) {
        rows.splice(rows.findIndex((r) => r.id === id), 1);
      },
    };
  };
  return { entities: new Proxy({}, { get: (_, name) => entity(name) }), tables };
}

test('reserve fails without enough credits, refund restores', async () => {
  const sr = fakeDb();
  await assert.rejects(reserve(sr, 'u1', 5, 'x'), AppError);
  await ensureMonthlyGrant(sr, 'u1', 'free', { monthly_credits: 20, label: 'Free' });
  assert.equal(await balanceOf(sr, 'u1'), 20);
  await reserve(sr, 'u1', 6, 'export');
  assert.equal(await balanceOf(sr, 'u1'), 14);
  await refund(sr, 'u1', 6, 'failed');
  assert.equal(await balanceOf(sr, 'u1'), 20);
  await reserve(sr, 'u1', 6, 'export');
  await settle(sr, 'u1', 6, 4, 'done');
  assert.equal(await balanceOf(sr, 'u1'), 16);
});

test('monthly grant is given once and plan change expires unused grant', async () => {
  const sr = fakeDb();
  await ensureMonthlyGrant(sr, 'u1', 'free', { monthly_credits: 20 });
  await ensureMonthlyGrant(sr, 'u1', 'free', { monthly_credits: 20 });
  assert.equal(await balanceOf(sr, 'u1'), 20);
  await sr.entities.CreditLedger.create({ owner_id: 'u1', type: 'purchase', amount: 100 });
  await ensureMonthlyGrant(sr, 'u1', 'pro_monthly', { monthly_credits: 300 });
  // free grant (20) expired, purchased 100 kept, pro 300 added
  assert.equal(await balanceOf(sr, 'u1'), 400);
});
