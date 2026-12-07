/**
 * account - plan, limits, credit balance, credit prices and recent credit history
 * for the signed-in user. Also hands out the monthly credit grant.
 * Called on app load and after exports/AI jobs.
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { accountFor, handle, json, requireUser } from '../../shared/account.js';

Deno.serve((req) =>
  handle(async () => {
    const base44 = createClientFromRequest(req);
    const user = await requireUser(base44);
    return json(await accountFor(base44.asServiceRole, user));
  })
);
