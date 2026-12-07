/**
 * Terms and Privacy pages.
 * IMPORTANT: this is a starting draft, not legal advice. Have a lawyer review it
 * before launch (especially AI content, music licensing and refunds).
 */
import { Link } from 'react-router-dom';
import { Logo } from '@/components/ui';

const TERMS = [
  ['Your content', 'You keep all rights to the media you upload and the videos you make. You give us permission to store and process your files only to run the service (editing, AI features and exports).'],
  ['What you may not upload', 'Content you do not have the rights to, illegal content, content that harasses others, or sexual content involving minors. We may remove content and close accounts that break these rules.'],
  ['Stock media, music and fonts', 'Assets from our library and stock providers come with their own licences (shown in the editor). You must follow those licences. Some assets need attribution.'],
  ['AI features', 'AI captions, translations and voices can be wrong. Check them before you publish. Do not use AI voices to imitate a real person without their consent.'],
  ['Credits and billing', 'AI features and exports use credits. Credits for a failed export are refunded automatically. Subscriptions renew until cancelled; you can cancel anytime in Settings. Monthly credits do not roll over.'],
  ['Availability', 'We work hard to keep the service running, but it is provided "as is". Keep copies of important files.'],
  ['Changes', 'We may update these terms. We will tell you about important changes by email or in the app.'],
];
const PRIVACY = [
  ['What we collect', 'Your account details (name, email), the files you upload, your projects, and basic usage data (for example which features you use and errors).'],
  ['How we use it', 'To run the editor, process exports and AI requests, take payments and improve the product. We do not sell your data.'],
  ['Service providers', 'We use trusted providers to run the service: Base44 (app and database), Cloudflare R2 (file storage), Shotstack (video rendering), OpenAI (captions and translation), ElevenLabs (AI voices), Pexels (stock media) and Stripe (payments). They only receive what they need for their task.'],
  ['Retention', 'Your projects and media are kept until you delete them. Export download links expire after 30 days. Deleted data is removed from backups within 30 days.'],
  ['Your rights', 'You can download your projects (project file), and delete all your data from Settings at any time. Contact us for any other privacy request.'],
  ['Cookies', 'We use only the cookies and local storage needed to keep you signed in and remember your settings (like dark mode).'],
];

export default function Legal({ page }) {
  const items = page === 'privacy' ? PRIVACY : TERMS;
  return (
    <div className="min-h-full">
      <header className="h-14 flex items-center px-4 md:px-8 border-b border-line">
        <Link to="/">
          <Logo />
        </Link>
      </header>
      <article className="max-w-3xl mx-auto p-4 md:p-10">
        <h1 className="text-3xl font-bold mb-2">{page === 'privacy' ? 'Privacy policy' : 'Terms of service'}</h1>
        <p className="text-sm text-muted mb-8">Draft - last updated {new Date().toLocaleDateString()}</p>
        {items.map(([h, t]) => (
          <section key={h} className="mb-6">
            <h2 className="font-semibold text-lg mb-1">{h}</h2>
            <p className="text-muted leading-relaxed">{t}</p>
          </section>
        ))}
      </article>
    </div>
  );
}
