/** All of the user's exports (render jobs) with status and download links. */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Film, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Spinner, Empty } from '@/components/ui';

export default function Exports() {
  const [jobs, setJobs] = useState(null);
  const [names, setNames] = useState({});
  const timer = useRef(null);

  const load = async () => {
    const me = await base44.auth.me();
    const res = await base44.functions.invoke('checkRenders', {}).catch(() => null);
    const list = res?.data?.jobs || [];
    setJobs(list);
    const ids = [...new Set(list.map((j) => j.project_id))].filter((id) => !names[id]);
    if (ids.length) {
      const projects = await base44.entities.Project.filter({ created_by_id: me.id }, '-updated_date', 500).catch(() => []);
      setNames(Object.fromEntries(projects.map((p) => [p.id, p.name])));
    }
    return list;
  };

  useEffect(() => {
    load();
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresh while anything is still rendering.
  useEffect(() => {
    if (!jobs?.some((j) => j.status === 'queued' || j.status === 'rendering')) return;
    timer.current = setTimeout(load, 6000);
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs]);

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8">
      <h1 className="text-2xl font-bold mb-1">Exports</h1>
      <p className="text-muted mb-5">Exports render in the cloud. You can close the editor while they run. Download links are kept for 30 days.</p>
      {jobs === null ? (
        <div className="py-16 flex justify-center">
          <Spinner size={26} />
        </div>
      ) : jobs.length === 0 ? (
        <Empty icon={Film} title="No exports yet">
          Open a project and press Export.
        </Empty>
      ) : (
        <div className="card divide-y divide-line">
          {jobs.map((j) => (
            <div key={j.id} className="p-4 flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <Link to={`/editor/${j.project_id}`} className="font-medium hover:text-brand truncate block">
                  {names[j.project_id] || 'Project'}
                </Link>
                <div className="text-xs text-muted">
                  {j.format?.toUpperCase()} · {j.resolution} · {j.fps} fps · {new Date(j.created_date).toLocaleString()}
                  {j.credits_charged ? ` · ${j.credits_charged} credits` : ''}
                  {j.watermarked ? ' · watermarked' : ''}
                </div>
              </div>
              {j.status === 'done' && j.output_url ? (
                <>
                  <span className="text-ok text-sm flex items-center gap-1">
                    <CheckCircle2 size={15} /> Ready
                  </span>
                  <a className="btn-primary" href={j.output_url} target="_blank" rel="noreferrer" download>
                    <Download size={15} /> Download
                  </a>
                </>
              ) : j.status === 'failed' || j.status === 'cancelled' ? (
                <span className="text-danger text-sm flex items-center gap-1" title={j.error}>
                  <AlertTriangle size={15} /> {j.status === 'failed' ? `Failed${j.error ? `: ${j.error.slice(0, 80)}` : ''} (credits refunded)` : 'Cancelled'}
                </span>
              ) : (
                <div className="w-48">
                  <div className="text-xs text-muted mb-1 flex items-center gap-1">
                    <Spinner size={12} /> {j.status === 'queued' ? 'Waiting in queue' : `Rendering ${Math.round(j.progress || 0)}%`}
                  </div>
                  <div className="h-1.5 rounded bg-panel2 overflow-hidden">
                    <div className="h-full bg-brand transition-all" style={{ width: `${j.progress || 3}%` }} />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
