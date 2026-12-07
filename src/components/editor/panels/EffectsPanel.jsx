/** Transitions and looks - applied to the selected clip(s). */
import { useEditor } from '@/editor/store';
import * as T from '@/editor/timeline';
import { TRANSITION_LABELS, FILTER_PRESETS } from '@/editor/presets';

export default function EffectsPanel() {
  const selection = useEditor((s) => s.selection);
  const ed = useEditor.getState;
  const none = !selection.length;
  const applyAll = (patch) => ed().apply((tl) => selection.reduce((acc, id) => T.updateClip(acc, id, patch), tl));
  return (
    <div className="h-full overflow-y-auto p-3 space-y-5">
      {none && <p className="text-xs text-amber-400">Select one or more clips on the timeline first.</p>}
      <section>
        <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">Transitions (into the clip)</h4>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-secondary h-9 text-xs" disabled={none} onClick={() => applyAll({ transition_in: null })}>
            None
          </button>
          {Object.entries(TRANSITION_LABELS).map(([id, label]) => (
            <button key={id} className="btn-secondary h-9 text-xs" disabled={none} onClick={() => applyAll({ transition_in: { type: id, duration_ms: 500 } })}>
              {label}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">Looks</h4>
        <div className="grid grid-cols-2 gap-2">
          {FILTER_PRESETS.map((f) => (
            <button key={String(f.id)} className="btn-secondary h-9 text-xs" disabled={none} onClick={() => applyAll({ filter: f.id, color: { ...T.defaultColor(), ...f.color } })}>
              {f.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-muted mt-2">Fine-tune colour, blur, vignette and green screen in the Color tab on the right.</p>
      </section>
    </div>
  );
}
