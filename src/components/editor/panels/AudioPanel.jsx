/** Voiceover recording, music & sound effects library, auto-ducking. */
import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Music, Plus, Play, Pause } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useEditor } from '@/editor/store';
import * as T from '@/editor/timeline';
import { uploadFile, decodeAudio, waveformPeaks, fmtTime } from '@/editor/media';
import { Toggle, Spinner } from '@/components/ui';

export default function AudioPanel() {
  const timeline = useEditor((s) => s.timeline);
  const ed = useEditor.getState;
  const musicTracks = timeline.tracks.filter((t) => t.type === 'audio' && t.role !== 'voice');
  return (
    <div className="h-full overflow-y-auto p-3 space-y-5">
      <Recorder />
      <section>
        <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">Auto-duck music</h4>
        <p className="text-[11px] text-muted mb-2">Lowers the music while someone is speaking (voiceover track or main video).</p>
        {musicTracks.map((t) => (
          <Toggle key={t.id} label={t.name} checked={!!t.ducking} onChange={(v) => ed().apply((tl) => T.updateTrack(tl, t.id, { ducking: v }))} />
        ))}
      </section>
      <Library />
    </div>
  );
}

function Recorder() {
  const [rec, setRec] = useState(null);
  const [secs, setSecs] = useState(0);
  const [busy, setBusy] = useState(false);
  const chunks = useRef([]);
  const timer = useRef(null);
  const ed = useEditor.getState;

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mr = new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      mr.onstop = () => save(stream, mr.mimeType);
      mr.start();
      setRec(mr);
      setSecs(0);
      timer.current = setInterval(() => setSecs((s) => s + 1), 1000);
      // play the video while recording so you can talk over it
      ed().setPlaying(true);
    } catch {
      ed().showToast('Microphone access was blocked. Allow it in your browser settings.', 'error');
    }
  };

  const stop = () => {
    rec?.stop();
    clearInterval(timer.current);
    ed().setPlaying(false);
  };

  const save = async (stream, mime) => {
    stream.getTracks().forEach((t) => t.stop());
    setRec(null);
    setBusy(true);
    try {
      const startAt = ed().playhead - secs * 1000;
      const blob = new Blob(chunks.current, { type: mime || 'audio/webm' });
      const file = new File([blob], `voiceover-${Date.now()}.webm`, { type: blob.type });
      const audio = await decodeAudio(file);
      const url = await uploadFile(file);
      const duration_ms = audio ? Math.round(audio.duration * 1000) : secs * 1000;
      const asset = await base44.entities.MediaAsset.create({ name: 'Voiceover', type: 'audio', source: 'recording', original_url: url, duration_ms, waveform: waveformPeaks(audio), has_audio: true, status: 'ready' });
      window.dispatchEvent(new Event('advarix:media-changed'));
      const st = ed();
      st.apply((tl) => {
        let voice = tl.tracks.find((t) => t.type === 'audio' && t.role === 'voice');
        let out = tl;
        if (!voice) {
          out = T.addTrack(out, 'audio', { name: 'Voiceover', role: 'voice' });
          voice = out.tracks[out.tracks.length - 1];
        }
        return T.addClip(out, voice.id, T.createClip('audio', { name: 'Voiceover', asset_id: asset.id, src: url, export_src: url, start_ms: Math.max(0, startAt), duration_ms, source_duration_ms: duration_ms, waveform: asset.waveform }));
      });
      st.showToast('Voiceover added', 'success');
    } catch (e) {
      ed().showToast(`Could not save the recording: ${e.message}`, 'error');
    }
    setBusy(false);
  };

  return (
    <section>
      <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">Record voiceover</h4>
      {rec ? (
        <button className="btn-danger w-full" onClick={stop}>
          <Square size={14} /> Stop ({fmtTime(secs * 1000).replace(/\.\d$/, '')})
        </button>
      ) : (
        <button className="btn-secondary w-full" onClick={start} disabled={busy}>
          {busy ? <Spinner size={14} /> : <Mic size={14} />} {busy ? 'Saving…' : 'Record from playhead'}
        </button>
      )}
      <p className="text-[11px] text-muted mt-1">The video plays while you record so you can talk over it. Use headphones to avoid echo.</p>
    </section>
  );
}

function Library() {
  const [items, setItems] = useState(null);
  const [kind, setKind] = useState('music');
  const [playing, setPlaying] = useState(null);
  const audio = useRef(null);
  useEffect(() => {
    base44.entities.LibraryAsset.filter({ is_published: true }, 'name', 300)
      .then((x) => setItems(x.filter((a) => a.kind === 'music' || a.kind === 'sfx')))
      .catch(() => setItems([]));
    return () => audio.current?.pause();
  }, []);
  const preview = (a) => {
    if (playing === a.id) {
      audio.current?.pause();
      setPlaying(null);
      return;
    }
    audio.current?.pause();
    audio.current = new Audio(a.preview_url || a.url);
    audio.current.play();
    audio.current.onended = () => setPlaying(null);
    setPlaying(a.id);
  };
  const add = (a) => {
    const st = useEditor.getState();
    st.apply((tl) => {
      const music = tl.tracks.find((t) => t.type === 'audio' && (a.kind === 'music' ? t.role === 'music' : t.role !== 'voice') && !t.locked) || tl.tracks.find((t) => t.type === 'audio');
      let out = tl;
      let tid = music?.id;
      if (!tid) {
        out = T.addTrack(out, 'audio', { name: 'Music', role: 'music', ducking: true });
        tid = out.tracks[out.tracks.length - 1].id;
      }
      const dur = a.duration_ms || 30000;
      return T.addClip(out, tid, T.createClip('audio', { name: a.name, src: a.url, export_src: a.url, start_ms: st.playhead, duration_ms: dur, source_duration_ms: dur, licence: a.license_name }));
    });
  };
  const shown = (items || []).filter((a) => a.kind === kind);
  return (
    <section>
      <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">Music & sound effects</h4>
      <div className="flex gap-1 mb-2">
        {[
          ['music', 'Music'],
          ['sfx', 'Sound effects'],
        ].map(([k, l]) => (
          <button key={k} className={`chip ${kind === k ? 'border-brand' : 'text-muted'}`} onClick={() => setKind(k)}>
            {l}
          </button>
        ))}
      </div>
      {items === null ? (
        <Spinner />
      ) : shown.length === 0 ? (
        <p className="text-xs text-muted">No tracks in the library yet. An admin can add licensed music in Admin → Library. You can also import your own audio in Media.</p>
      ) : (
        <ul className="space-y-1">
          {shown.map((a) => (
            <li key={a.id} className="flex items-center gap-2 card px-2 py-1.5">
              <button className="btn-icon h-7 w-7" onClick={() => preview(a)} aria-label="Preview">
                {playing === a.id ? <Pause size={14} /> : <Play size={14} />}
              </button>
              <div className="min-w-0 flex-1">
                <div className="text-xs truncate">
                  <Music size={11} className="inline mr-1" />
                  {a.name}
                </div>
                <div className="text-[10px] text-muted truncate">
                  {[a.mood, a.genre, a.duration_ms && fmtTime(a.duration_ms).replace(/\.\d$/, '')].filter(Boolean).join(' · ')} {a.is_pro && '· PRO'}
                </div>
              </div>
              <button className="btn-icon h-7 w-7" onClick={() => add(a)} aria-label="Add to timeline" title="Add at playhead">
                <Plus size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
