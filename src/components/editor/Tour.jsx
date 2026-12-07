/** First-visit onboarding tour (4 short steps). */
import { useState } from 'react';

const STEPS = [
  { target: 'left', title: 'Your media and tools', text: 'Import videos, photos and music here. Text, audio, effects and AI tools are in the tabs on the left.' },
  { target: 'preview', title: 'Preview', text: 'Watch your video here. Press Space to play. Drag a selected clip on the preview to move it.' },
  { target: 'timeline', title: 'Timeline', text: 'Drag clips to arrange them, drag the edges to trim, press S to split. Ctrl/Cmd+Z undoes anything.' },
  { target: 'inspector', title: 'Properties', text: 'Select a clip to change its size, colour, speed, volume and animation.' },
  { target: 'export', title: 'Export', text: 'When you are happy, click Export and pick TikTok, YouTube, Instagram or Facebook.' },
];

export default function Tour({ onDone }) {
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const el = typeof document !== 'undefined' ? document.querySelector(`[data-tour="${step.target}"]`) : null;
  const r = el?.getBoundingClientRect();
  const style = r
    ? { top: Math.min(window.innerHeight - 190, Math.max(12, r.top + 12)), left: Math.min(window.innerWidth - 330, Math.max(12, r.left + 12)) }
    : { top: '40%', left: '40%' };
  return (
    <div className="fixed inset-0 z-50 bg-black/50" role="dialog" aria-label="Editor tour">
      {r && <div className="absolute border-2 border-brand rounded-lg pointer-events-none" style={{ top: r.top, left: r.left, width: r.width, height: r.height }} />}
      <div className="absolute card p-4 w-80 shadow-2xl" style={style}>
        <div className="text-xs text-muted mb-1">
          Step {i + 1} of {STEPS.length}
        </div>
        <div className="font-semibold mb-1">{step.title}</div>
        <p className="text-sm text-muted">{step.text}</p>
        <div className="flex justify-between mt-4">
          <button className="btn-ghost h-8" onClick={onDone}>
            Skip
          </button>
          <button className="btn-primary h-8" onClick={() => (i < STEPS.length - 1 ? setI(i + 1) : onDone())}>
            {i < STEPS.length - 1 ? 'Next' : 'Start editing'}
          </button>
        </div>
      </div>
    </div>
  );
}
