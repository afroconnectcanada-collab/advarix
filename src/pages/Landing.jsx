/** Public landing page. */
import { Link } from 'react-router-dom';
import { Scissors, Captions, Mic, Wand2, LayoutTemplate, Download, Sparkles, Music } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Logo } from '@/components/ui';

const FEATURES = [
  { icon: Scissors, title: 'Real multi-track timeline', text: 'Trim, split, ripple, snap, keyframes, speed and transitions - right in your browser.' },
  { icon: Captions, title: 'Auto captions', text: 'Word-timed captions in one click, styled and translated into 10+ languages.' },
  { icon: Mic, title: 'AI voiceover', text: 'Type a script and pick a natural voice, or record your own.' },
  { icon: Music, title: 'Music & auto-ducking', text: 'Royalty-free music that lowers itself whenever someone speaks.' },
  { icon: LayoutTemplate, title: 'Templates for every channel', text: 'Ads, promos, intros and Reels in 16:9, 9:16, 1:1 and 4:5.' },
  { icon: Download, title: 'Cloud export up to 4K', text: 'Renders in the cloud - keep working while it exports.' },
];

export default function Landing() {
  const { user, login } = useAuth() || {};
  return (
    <div className="min-h-full">
      <header className="h-16 flex items-center px-4 md:px-10 gap-4">
        <Logo />
        <nav className="ml-auto flex items-center gap-2">
          <Link to="/pricing" className="btn-ghost">
            Pricing
          </Link>
          {user ? (
            <Link to="/dashboard" className="btn-primary">
              Open app
            </Link>
          ) : (
            <button className="btn-primary" onClick={() => login(window.location.origin + '/dashboard')}>
              Start free
            </button>
          )}
        </nav>
      </header>

      <section className="max-w-5xl mx-auto text-center px-4 pt-14 pb-16">
        <span className="chip mb-4">
          <Sparkles size={12} className="text-brand" /> AI-assisted video editing
        </span>
        <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight leading-tight">
          Make scroll-stopping videos <span className="bg-gradient-to-r from-brand to-brand2 bg-clip-text text-transparent">in minutes</span>
        </h1>
        <p className="text-lg text-muted mt-5 max-w-2xl mx-auto">
          Advarix Studio is a full video editor in your browser - built for small businesses, sellers and creators. Edit, caption, voice and export without installing anything.
        </p>
        <div className="mt-8 flex justify-center gap-3 flex-wrap">
          {user ? (
            <Link to="/dashboard" className="btn-primary h-11 px-6 text-base">
              Go to my projects
            </Link>
          ) : (
            <button className="btn-primary h-11 px-6 text-base" onClick={() => login(window.location.origin + '/dashboard')}>
              Start editing - it's free
            </button>
          )}
          <Link to="/pricing" className="btn-secondary h-11 px-6 text-base">
            See plans
          </Link>
        </div>
        <div className="mt-12 card aspect-video max-w-4xl mx-auto overflow-hidden flex">
          <div className="w-14 bg-panel2 border-r border-line" />
          <div className="flex-1 flex flex-col">
            <div className="flex-1 flex">
              <div className="w-1/4 border-r border-line bg-panel" />
              <div className="flex-1 bg-black flex items-center justify-center">
                <Wand2 size={48} className="text-brand" />
              </div>
              <div className="w-1/5 border-l border-line bg-panel" />
            </div>
            <div className="h-1/3 border-t border-line bg-panel p-3 space-y-2">
              <div className="h-4 w-2/3 rounded bg-brand/60" />
              <div className="h-4 w-1/2 rounded bg-brand2/60 ml-16" />
              <div className="h-4 w-5/6 rounded bg-ok/50" />
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4 pb-20 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {FEATURES.map((f) => (
          <div key={f.title} className="card p-5">
            <f.icon className="text-brand mb-3" />
            <div className="font-semibold mb-1">{f.title}</div>
            <div className="text-sm text-muted">{f.text}</div>
          </div>
        ))}
      </section>

      <footer className="border-t border-line py-6 px-4 text-sm text-muted flex flex-wrap gap-4 justify-center">
        <span>© {new Date().getFullYear()} Advarix Studio</span>
        <Link to="/terms">Terms</Link>
        <Link to="/privacy">Privacy</Link>
        <Link to="/pricing">Pricing</Link>
      </footer>
    </div>
  );
}
