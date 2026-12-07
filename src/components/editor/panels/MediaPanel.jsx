/** Media library: upload, folders, search, stock search; drag to timeline. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, Search, Folder, FolderPlus, Plus, Trash2, Film, Image as ImageIcon, Music, Globe } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useEditor } from '@/editor/store';
import { importFile, fmtTime } from '@/editor/media';
import { assetToClip, placeClip } from '@/editor/assets';
import { Spinner, Empty } from '@/components/ui';

const TYPE_ICON = { video: Film, image: ImageIcon, audio: Music };

export function addAssetAtPlayhead(asset) {
  const st = useEditor.getState();
  const clip = assetToClip(asset, st.playhead);
  let id = null;
  st.apply((tl) => {
    const r = placeClip(tl, clip, { magnetic: st.magnetic });
    id = r.clipId;
    return r.timeline;
  });
  if (id) st.select(id);
}

export default function MediaPanel() {
  const [tab, setTab] = useState('mine');
  return (
    <div className="h-full flex flex-col">
      <div className="flex gap-1 p-2 border-b border-line">
        <button className={`btn-ghost h-7 px-2 text-xs ${tab === 'mine' ? 'bg-panel2' : 'text-muted'}`} onClick={() => setTab('mine')}>
          My media
        </button>
        <button className={`btn-ghost h-7 px-2 text-xs ${tab === 'stock' ? 'bg-panel2' : 'text-muted'}`} onClick={() => setTab('stock')}>
          <Globe size={12} /> Stock
        </button>
      </div>
      {tab === 'mine' ? <MyMedia /> : <Stock />}
    </div>
  );
}

function MyMedia() {
  const [assets, setAssets] = useState([]);
  const [folders, setFolders] = useState([]);
  const [folder, setFolder] = useState(null);
  const [q, setQ] = useState('');
  const [type, setType] = useState('all');
  const [loading, setLoading] = useState(true);
  const [uploads, setUploads] = useState([]); // {name, progress, error}
  const inputRef = useRef(null);
  const toast = useEditor((s) => s.showToast);

  const load = async () => {
    const [a, f] = await Promise.all([base44.entities.MediaAsset.list('-created_date', 500), base44.entities.Folder.list('name', 200)]);
    setAssets(a);
    setFolders(f);
    setLoading(false);
  };
  useEffect(() => {
    load();
    const h = () => load();
    window.addEventListener('advarix:media-changed', h);
    return () => window.removeEventListener('advarix:media-changed', h);
  }, []);

  const onFiles = async (files) => {
    for (const file of files) {
      const entry = { name: file.name, progress: 0 };
      setUploads((u) => [...u, entry]);
      try {
        const asset = await importFile(file, {
          folder_id: folder,
          onProgress: (p) => setUploads((u) => u.map((x) => (x.name === file.name ? { ...x, progress: p } : x))),
        });
        setAssets((a) => [asset, ...a]);
        setUploads((u) => u.filter((x) => x.name !== file.name));
      } catch (e) {
        toast(`${file.name}: ${e.message || 'upload failed'}`, 'error');
        setUploads((u) => u.filter((x) => x.name !== file.name));
      }
    }
  };

  const shown = useMemo(
    () => assets.filter((a) => (folder ? a.folder_id === folder : true) && (type === 'all' || a.type === type) && (!q || a.name?.toLowerCase().includes(q.toLowerCase()) || a.tags?.some((t) => t.includes(q.toLowerCase())))),
    [assets, folder, type, q]
  );

  const newFolder = async () => {
    const name = window.prompt('Folder name');
    if (!name) return;
    const f = await base44.entities.Folder.create({ name });
    setFolders((x) => [...x, f]);
  };

  const remove = async (a) => {
    if (!window.confirm(`Delete "${a.name}" from your library? Clips already on the timeline will stop working.`)) return;
    await base44.entities.MediaAsset.delete(a.id);
    setAssets((x) => x.filter((y) => y.id !== a.id));
  };

  return (
    <div
      className="flex-1 flex flex-col min-h-0"
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.files?.length) return;
        e.preventDefault();
        onFiles([...e.dataTransfer.files]);
      }}
    >
      <div className="p-2 space-y-2 border-b border-line">
        <button className="btn-primary w-full" onClick={() => inputRef.current?.click()}>
          <Upload size={16} /> Import media
        </button>
        <input ref={inputRef} type="file" multiple accept="video/*,audio/*,image/*" className="hidden" onChange={(e) => onFiles([...e.target.files])} />
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-2.5 text-muted" />
          <input className="input pl-8 h-8" placeholder="Search media" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search media" />
        </div>
        <div className="flex gap-1 flex-wrap">
          {['all', 'video', 'image', 'audio'].map((t) => (
            <button key={t} className={`chip capitalize ${type === t ? 'border-brand text-ink' : 'text-muted'}`} onClick={() => setType(t)}>
              {t}
            </button>
          ))}
        </div>
        <div className="flex gap-1 flex-wrap items-center">
          <button className={`chip ${!folder ? 'border-brand' : ''}`} onClick={() => setFolder(null)}>
            All
          </button>
          {folders.map((f) => (
            <button key={f.id} className={`chip ${folder === f.id ? 'border-brand' : ''}`} onClick={() => setFolder(f.id)}>
              <Folder size={11} /> {f.name}
            </button>
          ))}
          <button className="btn-icon h-6 w-6" title="New folder" onClick={newFolder}>
            <FolderPlus size={14} />
          </button>
        </div>
      </div>
      {uploads.map((u) => (
        <div key={u.name} className="px-3 py-2 text-xs border-b border-line">
          <div className="flex items-center gap-2">
            <Spinner size={12} /> <span className="truncate">{u.name}</span>
          </div>
          <div className="h-1 bg-line rounded mt-1">
            <div className="h-1 bg-brand rounded" style={{ width: `${Math.round((u.progress || 0.05) * 100)}%` }} />
          </div>
        </div>
      ))}
      <div className="flex-1 overflow-y-auto p-2">
        {loading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : shown.length === 0 ? (
          <Empty icon={Upload} title="No media yet">
            Click Import or drop video, audio and photos here.
          </Empty>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {shown.map((a) => (
              <AssetCard key={a.id} asset={a} folders={folders} onDelete={() => remove(a)} onMove={async (fid) => {
                const up = await base44.entities.MediaAsset.update(a.id, { folder_id: fid });
                setAssets((x) => x.map((y) => (y.id === a.id ? { ...y, ...up, folder_id: fid } : y)));
              }} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function AssetCard({ asset, onDelete, folders, onMove }) {
  const Icon = TYPE_ICON[asset.type] || Film;
  return (
    <div
      className="group relative rounded-lg overflow-hidden border border-line bg-panel2 cursor-grab"
      draggable
      onDragStart={(e) => e.dataTransfer.setData('application/x-advarix', JSON.stringify({ type: 'asset', asset }))}
      onDoubleClick={() => addAssetAtPlayhead(asset)}
      title="Drag to the timeline, or double-click to add at the playhead"
    >
      <div className="aspect-video bg-black/40 flex items-center justify-center">
        {asset.thumbnail_url ? <img src={asset.thumbnail_url} alt="" className="w-full h-full object-cover" loading="lazy" /> : <Icon size={22} className="text-muted" />}
      </div>
      <div className="px-1.5 py-1 text-[11px] truncate">{asset.name}</div>
      {asset.type !== 'image' && <span className="absolute top-1 left-1 chip bg-black/60 border-0 text-white">{fmtTime(asset.duration_ms || 0).replace(/\.\d$/, '')}</span>}
      <div className="absolute top-1 right-1 hidden group-hover:flex gap-1">
        <button className="btn-icon h-6 w-6 bg-black/60 text-white" title="Add at playhead" onClick={() => addAssetAtPlayhead(asset)}>
          <Plus size={13} />
        </button>
        {folders.length > 0 && (
          <select className="h-6 w-6 rounded bg-black/60 text-white text-[10px]" title="Move to folder" value="" onChange={(e) => onMove(e.target.value || null)}>
            <option value="">📁</option>
            <option value="">No folder</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        )}
        <button className="btn-icon h-6 w-6 bg-black/60 text-white" title="Delete" onClick={onDelete}>
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  );
}

function Stock() {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('videos');
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('Search free stock videos and photos (Pexels).');
  const [adding, setAdding] = useState(null);
  const toast = useEditor((s) => s.showToast);

  const search = async (e) => {
    e?.preventDefault();
    if (!q.trim()) return;
    setBusy(true);
    try {
      const res = await base44.functions.invoke('stockSearch', { query: q, kind });
      if (res.data?.error) setMsg(res.data.error);
      setItems(res.data?.items || []);
      if (!res.data?.items?.length && !res.data?.error) setMsg('No results.');
    } catch (err) {
      setMsg('Stock search is not available yet.');
    }
    setBusy(false);
  };

  const add = async (it) => {
    setAdding(it.id);
    try {
      const res = await base44.functions.invoke('stockSearch', { action: 'import', item: it });
      if (res.data?.asset) {
        window.dispatchEvent(new Event('advarix:media-changed'));
        addAssetAtPlayhead(res.data.asset);
        toast('Added. Licence saved with the clip.', 'success');
      } else toast(res.data?.error || 'Could not add', 'error');
    } catch {
      toast('Could not add this item', 'error');
    }
    setAdding(null);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <form onSubmit={search} className="p-2 space-y-2 border-b border-line">
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-2.5 text-muted" />
          <input className="input pl-8 h-8" placeholder="e.g. coffee, beach, city" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search stock" />
        </div>
        <div className="flex gap-1">
          {['videos', 'photos'].map((k) => (
            <button type="button" key={k} className={`chip capitalize ${kind === k ? 'border-brand' : 'text-muted'}`} onClick={() => setKind(k)}>
              {k}
            </button>
          ))}
          <button className="btn-secondary h-7 ml-auto text-xs" disabled={busy}>
            {busy ? <Spinner size={12} /> : 'Search'}
          </button>
        </div>
      </form>
      <div className="flex-1 overflow-y-auto p-2">
        {!items.length ? (
          <p className="text-xs text-muted p-2">{msg}</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {items.map((it) => (
              <button key={it.id} className="relative rounded-lg overflow-hidden border border-line text-left" onClick={() => add(it)} disabled={!!adding} title={`${it.author ? `By ${it.author} · ` : ''}Click to add`}>
                <img src={it.thumbnail} alt={it.alt || ''} className="aspect-video object-cover w-full" loading="lazy" />
                {adding === it.id && (
                  <span className="absolute inset-0 bg-black/60 flex items-center justify-center">
                    <Spinner />
                  </span>
                )}
                <span className="block text-[10px] text-muted px-1 truncate">{it.author ? `© ${it.author}` : 'Pexels'}</span>
              </button>
            ))}
          </div>
        )}
        <p className="text-[10px] text-muted p-2">Photos and videos provided by Pexels. Licence details are saved with each item.</p>
      </div>
    </div>
  );
}
