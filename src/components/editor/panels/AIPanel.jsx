/** AI tools: auto captions, translation, text-to-speech, silence removal (+ upcoming tools). */
import { useEffect, useState } from 'react';
import { Captions, Languages, AudioLines, Scissors, Sparkles, Wand2, Clapperboard, ScanFace, Film, Lock } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useEditor } from '@/editor/store';
import { useAuth } from '@/hooks/useAuth';
import * as T from '@/editor/timeline';
import { decodeAudio, detectSilences, audioBufferToWav, fmtTime } from '@/editor/media';
import { CAPTION_LANGUAGES, CAPTION_STYLES } from '@/editor/presets';
import { Select, Spinner } from '@/components/ui';

/** The clip to work on: the selected audio/video clip, else the first voice or main video clip. */
function sourceClip(tl, selection) {
  const sel = selection.map((id) => T.findClip(tl, id)).find((f) => f && (f.clip.kind === 'video' || f.clip.kind === 'audio'));
  if (sel) return sel;
  for (const role of ['voice', 'main']) {
    const tr = tl.tracks.find((t) => t.role === role && t.clips.some((c) => c.kind === 'video' || c.kind === 'audio'));
    if (tr) {
      const c = tr.clips.find((x) => x.kind === 'video' || x.kind === 'audio');
      return { track: tr, clip: c };
    }
  }
  return null;
}

function cost(account, action, units) {
  const per = account?.prices?.[action];
  if (per == null) return null;
  return Math.max(1, Math.ceil(units * per));
}

export default function AIPanel() {
  const { account, refreshAccount } = useAuth();
  return (
    <div className="h-full overflow-y-auto p-3 space-y-4">
      <div className="card p-3 flex items-center gap-2 text-sm">
        <Sparkles size={16} className="text-brand" />
        <span>
          <b>{account?.credits ?? '-'}</b> AI credits left
        </span>
      </div>
      <CaptionsTool account={account} refresh={refreshAccount} />
      <TranslateTool account={account} refresh={refreshAccount} />
      <TTSTool account={account} refresh={refreshAccount} />
      <SilenceTool />
      <section className="space-y-2">
        <h4 className="text-xs font-semibold text-muted uppercase tracking-wide">Coming soon</h4>
        {[
          [Wand2, 'Script to video', 'Type a script and get scenes, stock footage, voiceover and music.'],
          [ScanFace, 'Background removal & smart cutout', 'Remove the background from people and products.'],
          [Clapperboard, 'Scene detection', 'Split a long clip automatically at every scene change.'],
          [Film, 'AI highlights', 'Turn a long video into short clips for TikTok and Reels.'],
          [Sparkles, 'AI image & video generation', 'Generate visuals from a text prompt.'],
        ].map(([Icon, title, text]) => (
          <div key={title} className="card p-3 opacity-70">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Icon size={15} /> {title} <Lock size={12} className="ml-auto text-muted" />
            </div>
            <p className="text-[11px] text-muted mt-1">{text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}

function Tool({ icon: Icon, title, children }) {
  return (
    <section className="card p-3 space-y-2">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Icon size={16} className="text-brand" /> {title}
      </div>
      {children}
    </section>
  );
}

function CaptionsTool({ account, refresh }) {
  const timeline = useEditor((s) => s.timeline);
  const selection = useEditor((s) => s.selection);
  const [lang, setLang] = useState('auto');
  const [style, setStyle] = useState('highlight');
  const [busy, setBusy] = useState('');
  const ed = useEditor.getState;
  const src = sourceClip(timeline, selection);
  const minutes = src ? src.clip.duration_ms / 60000 : 0;
  const est = cost(account, 'captions_minute', minutes);

  const run = async () => {
    if (!src) return;
    const { clip } = src;
    if (clip.reverse) return ed().showToast('Turn off Reverse on this clip before making captions.', 'error');
    try {
      setBusy('Reading audio…');
      const audio = await decodeAudio(clip.export_src || clip.src);
      if (!audio) throw new Error('This clip has no audio we can read.');
      const speed = clip.speed || 1;
      const wav = audioBufferToWav(audio, { start_ms: clip.in_ms, end_ms: clip.in_ms + clip.duration_ms * speed });
      if (wav.size > 24 * 1024 * 1024) throw new Error('This clip is too long for one caption job (about 12 minutes max). Split it first.');
      setBusy('Uploading…');
      const { file_url } = await base44.integrations.Core.UploadFile({ file: new File([wav], 'captions.wav', { type: 'audio/wav' }) });
      setBusy('Transcribing…');
      const res = await base44.functions.invoke('transcribe', { audio_url: file_url, language: lang === 'auto' ? null : lang, duration_ms: clip.duration_ms * speed, project_id: ed().project?.id });
      if (res.data?.error) throw new Error(res.data.error);
      const words = (res.data.words || []).map((w) => ({ w: w.word, s: w.start_ms / speed, e: w.end_ms / speed }));
      if (!words.length) throw new Error('No speech was found in this clip.');
      const clips = T.buildCaptionClips(words, { offset_ms: clip.start_ms });
      const lc = res.data.language || (lang === 'auto' ? 'en' : lang);
      ed().apply((tl) => T.setCaptions(tl, clips, { language: lc, style: CAPTION_STYLES.find((s) => s.id === style)?.style }).timeline);
      ed().showToast(`Added ${clips.length} captions`, 'success');
      refresh();
    } catch (e) {
      ed().showToast(e.message || 'Captions failed', 'error');
    }
    setBusy('');
  };

  const downloadSrt = () => {
    const track = timeline.tracks.find((t) => t.type === 'captions');
    if (!track) return;
    const blob = new Blob([T.toSRT(track)], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `captions-${track.language || 'en'}.srt`;
    a.click();
  };
  const hasCaptions = timeline.tracks.some((t) => t.type === 'captions' && t.clips.length);

  return (
    <Tool icon={Captions} title="Auto captions">
      <p className="text-[11px] text-muted">{src ? `From: ${src.clip.name} (${fmtTime(src.clip.duration_ms)})` : 'Add a video or voiceover with speech first.'}</p>
      <div className="grid grid-cols-2 gap-2">
        <Select value={lang} onChange={setLang} options={[{ value: 'auto', label: 'Detect language' }, ...CAPTION_LANGUAGES.map((l) => ({ value: l.id, label: l.label }))]} />
        <Select value={style} onChange={setStyle} options={CAPTION_STYLES.map((s) => ({ value: s.id, label: s.label }))} />
      </div>
      <button className="btn-primary w-full" disabled={!src || !!busy} onClick={run}>
        {busy ? (
          <>
            <Spinner size={14} /> {busy}
          </>
        ) : (
          <>Generate captions{est != null && ` · ${est} credits`}</>
        )}
      </button>
      {hasCaptions && (
        <button className="btn-ghost h-7 text-xs w-full" onClick={downloadSrt}>
          Download .srt
        </button>
      )}
    </Tool>
  );
}

function TranslateTool({ account, refresh }) {
  const timeline = useEditor((s) => s.timeline);
  const tracks = timeline.tracks.filter((t) => t.type === 'captions' && t.clips.length);
  const [target, setTarget] = useState('fr');
  const [busy, setBusy] = useState(false);
  const ed = useEditor.getState;
  const src = tracks[0];
  const chars = src ? src.clips.reduce((a, c) => a + (c.text || '').length, 0) : 0;
  const est = cost(account, 'translate_1000_chars', chars / 1000);
  if (!tracks.length) return null;
  const run = async () => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke('translateCaptions', { lines: src.clips.map((c) => c.text), target, project_id: ed().project?.id });
      if (res.data?.error) throw new Error(res.data.error);
      const lines = res.data.lines || [];
      const clips = src.clips.map((c, i) => {
        const text = lines[i] || c.text;
        const words = text.split(/\s+/).filter(Boolean);
        const each = c.duration_ms / Math.max(1, words.length);
        return T.createClip('caption', { start_ms: c.start_ms, duration_ms: c.duration_ms, text, words: words.map((w, j) => ({ w, s: Math.round(j * each), e: Math.round((j + 1) * each) })) });
      });
      ed().apply((tl) => {
        const r = T.setCaptions(tl, clips, { language: target, style: src.style });
        // hide the original language so only one set shows
        return T.updateTrack(r.timeline, src.id, { hidden: true });
      });
      ed().showToast('Translated captions added (original hidden)', 'success');
      refresh();
    } catch (e) {
      ed().showToast(e.message || 'Translation failed', 'error');
    }
    setBusy(false);
  };
  return (
    <Tool icon={Languages} title="Translate captions">
      <Select value={target} onChange={setTarget} options={CAPTION_LANGUAGES.map((l) => ({ value: l.id, label: l.label }))} />
      <button className="btn-secondary w-full" disabled={busy} onClick={run}>
        {busy ? <Spinner size={14} /> : <>Translate{est != null && ` · ${est} credits`}</>}
      </button>
    </Tool>
  );
}

function TTSTool({ account, refresh }) {
  const [voices, setVoices] = useState([]);
  const [voice, setVoice] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const ed = useEditor.getState;
  useEffect(() => {
    base44.functions
      .invoke('tts', { action: 'voices' })
      .then((r) => {
        if (r.data?.error) setNote(r.data.error);
        setVoices(r.data?.voices || []);
        if (r.data?.voices?.[0]) setVoice(r.data.voices[0].id);
      })
      .catch(() => setNote('Text-to-speech is not set up yet.'));
  }, []);
  const est = cost(account, 'tts_1000_chars', text.length / 1000);
  const run = async () => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke('tts', { action: 'speak', text, voice_id: voice, project_id: ed().project?.id });
      if (res.data?.error) throw new Error(res.data.error);
      const a = res.data.asset;
      window.dispatchEvent(new Event('advarix:media-changed'));
      const st = ed();
      st.apply((tl) => {
        let tr = tl.tracks.find((t) => t.type === 'audio' && t.role === 'voice');
        let out = tl;
        if (!tr) {
          out = T.addTrack(out, 'audio', { name: 'Voiceover', role: 'voice' });
          tr = out.tracks[out.tracks.length - 1];
        }
        return T.addClip(out, tr.id, T.createClip('audio', { name: 'AI voice', asset_id: a.id, src: a.original_url, export_src: a.original_url, start_ms: st.playhead, duration_ms: a.duration_ms || 5000, source_duration_ms: a.duration_ms || null }));
      });
      st.showToast('AI voiceover added', 'success');
      setText('');
      refresh();
    } catch (e) {
      ed().showToast(e.message || 'Voice generation failed', 'error');
    }
    setBusy(false);
  };
  return (
    <Tool icon={AudioLines} title="Text to speech">
      {note && <p className="text-[11px] text-amber-400">{note}</p>}
      <textarea className="input h-24 py-2" placeholder="Type what the voice should say…" value={text} maxLength={5000} onChange={(e) => setText(e.target.value)} />
      <Select value={voice} onChange={setVoice} options={voices.length ? voices.map((v) => ({ value: v.id, label: v.name })) : [{ value: '', label: 'No voices available' }]} />
      <button className="btn-secondary w-full" disabled={busy || !text.trim() || !voice} onClick={run}>
        {busy ? <Spinner size={14} /> : <>Generate voice{est != null && text && ` · ${est} credits`}</>}
      </button>
      <p className="text-[10px] text-muted">Only use voices you have the rights to. AI voices are labelled in your licence records.</p>
    </Tool>
  );
}

function SilenceTool() {
  const timeline = useEditor((s) => s.timeline);
  const selection = useEditor((s) => s.selection);
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState(false);
  const [threshold, setThreshold] = useState(-38);
  const ed = useEditor.getState;
  const src = sourceClip(timeline, selection);
  const scan = async () => {
    if (!src) return;
    setBusy(true);
    const audio = await decodeAudio(src.clip.export_src || src.clip.src);
    if (!audio) {
      ed().showToast('Could not read the audio of this clip.', 'error');
      setBusy(false);
      return;
    }
    const all = detectSilences(audio, { threshold_db: threshold, min_ms: 600 });
    const start = src.clip.in_ms;
    const end = src.clip.in_ms + src.clip.duration_ms * (src.clip.speed || 1);
    const inside = all.filter((r) => r.e > start && r.s < end);
    setFound({ clipId: src.clip.id, ranges: inside, total: inside.reduce((a, r) => a + (Math.min(r.e, end) - Math.max(r.s, start)), 0) });
    setBusy(false);
  };
  const apply = () => {
    ed().apply((tl) => T.removeSilences(tl, found.clipId, found.ranges));
    ed().showToast(`Removed ${found.ranges.length} pauses`, 'success');
    setFound(null);
  };
  return (
    <Tool icon={Scissors} title="Remove silences (free)">
      <p className="text-[11px] text-muted">{src ? `Clip: ${src.clip.name}` : 'Select a clip with speech.'}</p>
      <label className="text-xs text-muted flex items-center gap-2">
        Sensitivity
        <input type="range" min={-55} max={-25} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="flex-1" />
      </label>
      {!found ? (
        <button className="btn-secondary w-full" disabled={!src || busy} onClick={scan}>
          {busy ? <Spinner size={14} /> : 'Find pauses'}
        </button>
      ) : (
        <div className="space-y-2">
          <p className="text-xs">
            Found <b>{found.ranges.length}</b> pauses ({fmtTime(found.total)} total).
          </p>
          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={!found.ranges.length} onClick={apply}>
              Cut them
            </button>
            <button className="btn-ghost" onClick={() => setFound(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </Tool>
  );
}
