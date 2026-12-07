/**
 * checkRenders - returns the user's export jobs and updates any that are still
 * running by asking Shotstack. Finished videos are copied to R2 (when set up)
 * because Shotstack deletes its own copy after 24 hours.
 * Credits: charged when done, refunded when failed.
 *
 * Body: { project_id? }  -> { jobs: RenderJob[] }
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { handle, json, refund, requireUser, settle } from '../../shared/account.js';
import { newKey, putObject, r2Configured } from '../../shared/storage.js';

const PROGRESS = { queued: 5, fetching: 20, rendering: 55, saving: 90 };

Deno.serve((req) =>
  handle(async () => {
    const base44 = createClientFromRequest(req);
    const user = await requireUser(base44);
    const sr = base44.asServiceRole;
    const { project_id } = await req.json().catch(() => ({}));

    const q = { owner_id: user.id };
    if (project_id) q.project_id = project_id;
    let jobs = await sr.entities.RenderJob.filter(q, '-created_date', project_id ? 20 : 100);

    const apiKey = Deno.env.get('SHOTSTACK_API_KEY');
    const stage = Deno.env.get('SHOTSTACK_ENV') || 'stage';
    const active = jobs.filter((j) => (j.status === 'queued' || j.status === 'rendering') && j.provider_job_id);

    if (apiKey && active.length) {
      for (const job of active.slice(0, 5)) {
        try {
          const r = await fetch(`https://api.shotstack.io/edit/${stage}/render/${job.provider_job_id}`, { headers: { 'x-api-key': apiKey } });
          const body = await r.json().catch(() => ({}));
          const st = body?.response?.status;
          if (!st) continue;

          if (st === 'done' && body.response.url) {
            // Re-check the status in the database so two parallel polls don't both finish it.
            const fresh = await sr.entities.RenderJob.get(job.id);
            if (fresh.status === 'done') continue;
            let url = body.response.url;
            if (r2Configured()) {
              try {
                const src = await fetch(url);
                const ext = job.format === 'mp3' ? 'mp3' : job.format === 'gif' ? 'gif' : 'mp4';
                url = await putObject(newKey('exports', user.id, `export-${job.id}.${ext}`), src.body, src.headers.get('content-type') || 'video/mp4', src.headers.get('content-length'));
              } catch (e) {
                console.error('Copy to R2 failed - keeping provider URL (expires in 24h)', e);
              }
            }
            await sr.entities.RenderJob.update(job.id, { status: 'done', progress: 100, output_url: url, credits_charged: job.credits_reserved, finished_at: new Date().toISOString() });
            await settle(sr, user.id, job.credits_reserved, job.credits_reserved, 'Export finished', job.id);
            await sr.entities.Notification.create({ owner_id: user.id, type: 'render_done', message: 'Your export is ready to download.', link: '/exports' }).catch(() => {});
          } else if (st === 'failed') {
            const fresh = await sr.entities.RenderJob.get(job.id);
            if (fresh.status === 'failed') continue;
            await sr.entities.RenderJob.update(job.id, { status: 'failed', error: String(body.response.error || 'Render failed').slice(0, 500), finished_at: new Date().toISOString() });
            await refund(sr, user.id, job.credits_reserved, 'Export failed - refunded', job.id);
          } else {
            await sr.entities.RenderJob.update(job.id, { status: st === 'queued' ? 'queued' : 'rendering', progress: PROGRESS[st] ?? job.progress });
          }
        } catch (e) {
          console.error('poll failed', job.id, e);
        }
      }
      jobs = await sr.entities.RenderJob.filter(q, '-created_date', project_id ? 20 : 100);
    }

    // Jobs stuck for 2+ hours are marked failed and refunded.
    const now = Date.now();
    for (const j of jobs) {
      if ((j.status === 'queued' || j.status === 'rendering') && now - new Date(j.created_date).getTime() > 2 * 3600 * 1000) {
        await sr.entities.RenderJob.update(j.id, { status: 'failed', error: 'Timed out' });
        await refund(sr, user.id, j.credits_reserved, 'Export timed out - refunded', j.id);
        j.status = 'failed';
        j.error = 'Timed out';
      }
    }
    return json({ jobs });
  })
);
