/**
 * startRender - checks plan limits, reserves credits, converts the timeline and
 * sends it to Shotstack. Progress is tracked by `checkRenders`.
 *
 * Secrets: SHOTSTACK_API_KEY, SHOTSTACK_ENV ("stage" = free sandbox with
 * watermark, "v1" = production). Always test in "stage" first.
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.64';
import { AppError, env, handle, json, planIdFor, planLimits, priceMap, refund, requireUser, reserve } from '../../shared/account.js';
import { timelineToShotstack } from '../../shared/exportTimeline.js';
import { RES_ORDER } from '../../shared/plans.js';

const FORMATS = ['mp4', 'gif', 'mp3', 'mov'];

Deno.serve((req) =>
  handle(async () => {
    const base44 = createClientFromRequest(req);
    const user = await requireUser(base44);
    const sr = base44.asServiceRole;
    const { project_id, format = 'mp4', resolution = '1080', fps = 30, preset = 'custom' } = await req.json();

    // The user client only returns projects this user may read.
    const project = await base44.entities.Project.get(project_id).catch(() => null);
    if (!project) throw new AppError('Project not found.', 404);

    if (!FORMATS.includes(format)) throw new AppError('Unknown export format.');
    if (format === 'mov') throw new AppError('MOV export is coming soon. Please use MP4.');
    const plan = await planIdFor(sr, user.id);
    const limits = await planLimits(sr, plan);
    if (!(limits.allow_formats || ['mp4']).includes(format)) throw new AppError(`${format.toUpperCase()} export needs a Pro plan.`);
    const res = format === 'mp4' ? resolution : 'hd';
    if (!RES_ORDER.includes(res)) throw new AppError('Unknown resolution.');
    if (RES_ORDER.indexOf(res) > RES_ORDER.indexOf(limits.max_resolution || 'hd')) throw new AppError('This resolution needs a Pro plan.');
    if (![24, 25, 30, 60].includes(Number(fps))) throw new AppError('Unsupported frame rate.');

    // Load the timeline
    let tlJson = project.timeline_json;
    if (!tlJson && project.timeline_file_url) tlJson = await (await fetch(project.timeline_file_url)).text();
    if (!tlJson) throw new AppError('This project is empty.');
    const timeline = JSON.parse(tlJson);

    const { edit, warnings, duration_ms } = timelineToShotstack(timeline, { format, resolution: res, fps: Number(fps), watermark: !!limits.watermark });
    if (duration_ms < 100 || !edit.timeline.tracks.some((t) => t.clips.length)) throw new AppError('Add some clips before exporting.');
    const minutes = Math.ceil(duration_ms / 60000);
    if (limits.max_project_minutes && minutes > limits.max_project_minutes) throw new AppError(`Your plan exports videos up to ${limits.max_project_minutes} minutes.`);

    const prices = await priceMap(sr);
    const cost = minutes * (prices[`render_minute_${res}`] ?? 1);
    const apiKey = env('SHOTSTACK_API_KEY');
    const stage = Deno.env.get('SHOTSTACK_ENV') || 'stage';

    const ref = `render:${crypto.randomUUID()}`;
    await reserve(sr, user.id, cost, `Export ${res} ${format} (${minutes} min)`, ref);

    let providerId = '';
    try {
      const r = await fetch(`https://api.shotstack.io/edit/${stage}/render`, {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify(edit),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok || !body?.response?.id) {
        console.error('Shotstack error', r.status, JSON.stringify(body).slice(0, 1000));
        throw new AppError(body?.response?.error || body?.message || `The render service refused this export (${r.status}).`);
      }
      providerId = body.response.id;
    } catch (e) {
      await refund(sr, user.id, cost, 'Export could not start - refunded', ref);
      throw e instanceof AppError ? e : new AppError('Could not reach the render service. Your credits were refunded.');
    }

    const job = await sr.entities.RenderJob.create({
      project_id: project.id,
      owner_id: user.id,
      preset,
      format,
      resolution: res,
      fps: Number(fps),
      provider: 'shotstack',
      provider_job_id: providerId,
      status: 'queued',
      progress: 2,
      credits_reserved: cost,
      duration_ms,
      watermarked: !!limits.watermark,
    });
    return json({ job, warnings });
  })
);
