/**
 * deleteMyData - deletes the signed-in user's projects, versions, media, folders,
 * brand kits, licence records and profile, plus their files in R2.
 * Billing and credit records are kept (needed for accounting) but anonymised links remain by user id only.
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { audit, handle, json, requireUser } from '../../shared/account.js';
import { deletePrefix } from '../../shared/storage.js';

const OWNED = ['ProjectVersion', 'Project', 'MediaAsset', 'Folder', 'BrandKit', 'LicenseRecord', 'Notification', 'UserProfile'];

Deno.serve((req) =>
  handle(async () => {
    const base44 = createClientFromRequest(req);
    const user = await requireUser(base44);
    const sr = base44.asServiceRole;
    const counts = {};
    for (const name of OWNED) {
      let n = 0;
      // delete in pages until nothing is left
      for (let guard = 0; guard < 50; guard++) {
        const rows = await sr.entities[name].filter({ created_by_id: user.id }, '-created_date', 200).catch(() => []);
        const extra = name === 'Notification' ? await sr.entities[name].filter({ owner_id: user.id }, '-created_date', 200).catch(() => []) : [];
        const all = [...rows, ...extra];
        if (!all.length) break;
        for (const r of all) await sr.entities[name].delete(r.id).catch(() => {});
        n += all.length;
      }
      counts[name] = n;
    }
    let files = 0;
    for (const prefix of ['uploads', 'exports', 'generated']) files += await deletePrefix(`${prefix}/${user.id}/`).catch(() => 0);
    await audit(sr, user.id, 'delete_my_data', user.id, { ...counts, files });
    return json({ ok: true, counts, files });
  })
);
