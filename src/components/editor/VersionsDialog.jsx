/** Version history: restore an earlier save. */
import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { useEditor } from '@/editor/store';
import { listVersions, versionTimeline, snapshotVersion } from '@/lib/projects';
import { Modal, Spinner, Empty } from '@/components/ui';

export default function VersionsDialog({ open, onClose }) {
  const project = useEditor((s) => s.project);
  const [list, setList] = useState(null);
  useEffect(() => {
    if (open && project) listVersions(project.id).then(setList).catch(() => setList([]));
  }, [open, project]);
  const restore = async (v) => {
    const tl = await versionTimeline(v);
    if (!tl) return;
    const st = useEditor.getState();
    await snapshotVersion(project.id, st.timeline, 'manual', 'Before restore');
    st.apply(() => tl);
    st.showToast(`Restored version ${v.version_no}`, 'success');
    onClose();
  };
  const saveNow = async () => {
    const st = useEditor.getState();
    await snapshotVersion(project.id, st.timeline, 'manual', 'Saved by you');
    setList(await listVersions(project.id));
  };
  return (
    <Modal open={open} onClose={onClose} title="Version history" footer={<button className="btn-secondary" onClick={saveNow}>Save a version now</button>}>
      {list === null ? (
        <Spinner />
      ) : !list.length ? (
        <Empty icon={History} title="No versions yet">
          A version is saved automatically every 10 minutes while you edit and before every export.
        </Empty>
      ) : (
        <ul className="space-y-1">
          {list.map((v) => (
            <li key={v.id} className="flex items-center gap-3 card px-3 py-2 text-sm">
              <span className="font-medium">v{v.version_no}</span>
              <span className="text-muted text-xs">{new Date(v.created_date).toLocaleString()}</span>
              <span className="chip">{v.label || v.reason}</span>
              <button className="btn-ghost h-7 ml-auto text-xs" onClick={() => restore(v)}>
                Restore
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
