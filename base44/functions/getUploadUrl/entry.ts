/**
 * getUploadUrl - signed link so the browser uploads large files (> 45 MB)
 * straight to Cloudflare R2, with the plan's upload size limit enforced.
 * Body: { filename, content_type, size_mb } -> { upload_url, public_url } | { error }
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { AppError, handle, json, planIdFor, planLimits, requireUser } from '../../shared/account.js';
import { newKey, presignPut, publicUrl, r2Configured } from '../../shared/storage.js';

const ALLOWED = /^(video|audio|image)\//;

Deno.serve((req) =>
  handle(async () => {
    const base44 = createClientFromRequest(req);
    const user = await requireUser(base44);
    const { filename, content_type = '', size_mb = 0 } = await req.json();
    if (!ALLOWED.test(content_type)) throw new AppError('Only video, audio and image files can be uploaded.');
    if (!r2Configured()) throw new AppError('Files over 45 MB need large-file storage, which is not set up yet. Try a smaller file.');
    const limits = await planLimits(base44.asServiceRole, await planIdFor(base44.asServiceRole, user.id));
    if (Number(size_mb) > (limits.max_upload_mb || 500)) throw new AppError(`Your plan allows files up to ${limits.max_upload_mb} MB. Upgrade for bigger uploads.`);
    const key = newKey('uploads', user.id, filename);
    return json({ upload_url: await presignPut(key), public_url: publicUrl(key) });
  })
);
