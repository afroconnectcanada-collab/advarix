/** Export: presets, format, quality, credit estimate, background render queue. */
import { useEffect, useRef, useState } from 'react';
import { Download, CheckCircle2, AlertTriangle, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useEditor } from '@/editor/store';
import { useAuth } from '@/hooks/useAuth';
import * as T from '@/editor/timeline';
import { EXPORT_PRESETS, EXPORT_FORMATS, RESOLUTIONS } from '@/editor/presets';
import { Modal, Select, Spinner } from '@/components/ui';
import { fmtTime } from '@/editor/media';

const RES_ORDER = ['hd', '1080', '4k'];

export default function ExportDialog({ open, onClose, onBeforeExport }) {
  const { account, refreshAccount } = useAuth();
  const timeline = useEditor((s) => s.timeline);
  const project = useEditor((s) => s.project);
  const [preset, setPreset] = useState('custom');
  const [format, setFormat] = useState('mp4');
  const [resolution, setResolution] = useState('1080');
  const [fps, setFps] = useState(timeline?.canvas.fps || 30);
  const [jobs, setJobs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const poll = useRef(null);

  const maxRes = account?.limits?.max_resolution || 'hd';
  const allowedRes = RES_ORDER.slice(0, RES_ORDER.indexOf(maxRes) + 1);
  const duration = T.getDuration(timeline);
  const minutes = Math.max(1, Math.ceil(duration / 60000));
  const priceKey = format === 'mp3' || format === 'gif' ? 'render_minute_hd' : `render_minute_${resolution}`;
  const credits = account?.prices?.[priceKey] != null ? minutes * account.prices[priceKey] : null;
  const aspect = project?.aspect_ratio;
  const presetObj = EXPORT_PRESETS.find((p) => p.id === preset);
  const aspectMismatch = presetObj?.aspect && aspect && presetObj.aspect !== aspect;

  useEffect(() => {
    if (!allowedRes.includes(resolution)) setResolution(allowedRes[allowedRes.length - 1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxRes]);

  const loadJobs = async () => {
    if (!project) return;
    // Jobs are read through the checkRenders function (it also refreshes their status).
    const res = await base44.functions.invoke('checkRenders', { project_id: project.id }).catch(() => null);
    const list = (res?.data?.jobs || []).slice(0, 10);
    setJobs(list);
    return list;
  };

  useEffect(() => {
    if (!open) return;
    loadJobs();
    return () => clearInterval(poll.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Poll while something is rendering
  useEffect(() => {
    clearInterval(poll.current);
    if (!jobs.some((j) => j.status === 'queued' || j.status === 'rendering')) return;
    poll.current = setInterval(async () => {
      const list = await loadJobs();
      if (list && !list.some((j) => j.status === 'queued' || j.status === 'rendering')) refreshAccount();
    }, 5000);
    return () => clearInterval(poll.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs]);

  const pickPreset = (id) => {
    setPreset(id);
    const p = EXPORT_PRESETS.find((x) => x.id === id);
    if (!p) return;
    setFormat(p.format);
    if (allowedRes.includes(p.resolution)) setResolution(p.resolution);
    setFps(p.fps);
  };

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      await onBeforeExport?.(); // make sure the latest edit is saved
      const res = await base44.functions.invoke('startRender', { project_id: project.id, format, resolution, fps: Number(fps), preset });
      if (res.data?.error) throw new Error(res.data.error);
      await loadJobs();
      refreshAccount();
    } catch (e) {
      setError(e.message || 'Export failed to start');
    }
    setBusy(false);
  };

  return (
    <Modal open={open} onClose={onClose} title="Export video" wide>
      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-3">
          <Select label="Preset" value={preset} onChange={pickPreset} options={EXPORT_PRESETS.map((p) => ({ value: p.id, label: p.label + (p.aspect ? ` (${p.aspect})` : '') }))} />
          {aspectMismatch && <p className="text-xs text-amber-400">This project is {aspect}. {presetObj.label} works best with {presetObj.aspect}. Create a copy in that size from the Projects page if you need it.</p>}
          <Select label="Format" value={format} onChange={setFormat} options={EXPORT_FORMATS.map((f) => ({ value: f.id, label: f.label + (f.available ? '' : ` - ${f.note}`), disabled: !f.available }))} />
          {format !== 'mp3' && format !== 'gif' && (
            <Select
              label="Quality"
              value={resolution}
              onChange={setResolution}
              options={RESOLUTIONS.map((r) => ({ value: r.id, label: r.label + (allowedRes.includes(r.id) ? '' : ' - Pro'), disabled: !allowedRes.includes(r.id) }))}
            />
          )}
          {format === 'mp4' && <Select label="Frame rate" value={String(fps)} onChange={(v) => setFps(Number(v))} options={[24, 25, 30, 60].map((f) => ({ value: String(f), label: `${f} fps` }))} />}
          <div className="card p-3 text-sm space-y-1">
            <div className="flex justify-between">
              <span className="text-muted">Length</span>
              <span>{fmtTime(duration)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Cost</span>
              <span className="flex items-center gap-1">
                <Sparkles size={13} className="text-brand" /> {credits ?? '-'} credits
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">You have</span>
              <span>{account?.credits ?? '-'} credits</span>
            </div>
            {account?.limits?.watermark && (
              <div className="text-xs text-amber-400 pt-1">
                Free plan exports include a small “Made with Advarix Studio” watermark. <Link to="/pricing" className="underline">Upgrade</Link> to remove it.
              </div>
            )}
          </div>
          {error && <p className="text-sm text-danger">{error}</p>}
          <button className="btn-primary w-full h-10" disabled={busy || duration <= 0} onClick={start}>
            {busy ? <Spinner size={16} /> : <Download size={16} />} {duration <= 0 ? 'Add something to the timeline first' : 'Start export'}
          </button>
          <p className="text-[11px] text-muted">Exports render in the cloud. You can keep editing - you'll get a notification when it's ready.</p>
        </div>
        <div>
          <h3 className="text-sm font-semibold mb-2">Recent exports</h3>
          {!jobs.length ? (
            <p className="text-sm text-muted">No exports yet.</p>
          ) : (
            <ul className="space-y-2">
              {jobs.map((j) => (
                <li key={j.id} className="card p-3 text-sm">
                  <div className="flex items-center gap-2">
                    {j.status === 'done' ? <CheckCircle2 size={16} className="text-ok" /> : j.status === 'failed' ? <AlertTriangle size={16} className="text-danger" /> : <Spinner size={14} />}
                    <span className="uppercase text-xs">{j.format}</span>
                    <span className="text-xs text-muted">{j.format === 'mp4' ? RESOLUTIONS.find((r) => r.id === j.resolution)?.label : ''}</span>
                    <span className="ml-auto text-xs text-muted">{new Date(j.created_date).toLocaleString()}</span>
                  </div>
                  {(j.status === 'queued' || j.status === 'rendering') && (
                    <div className="h-1.5 bg-line rounded mt-2">
                      <div className="h-1.5 bg-brand rounded transition-all" style={{ width: `${Math.max(5, j.progress || 0)}%` }} />
                    </div>
                  )}
                  {j.status === 'done' && j.output_url && (
                    <a className="btn-secondary h-8 mt-2 w-full" href={j.output_url} target="_blank" rel="noreferrer" download>
                      <Download size={14} /> Download
                    </a>
                  )}
                  {j.status === 'failed' && <p className="text-xs text-danger mt-1">{j.error || 'Render failed'} - credits refunded.</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
