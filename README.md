# Advarix Studio

An AI-assisted video editor in the browser, built for small businesses, sellers and creators. It's a Base44 app: React frontend, Base44 database and Base44 backend functions.

- **Editor:** multi-track timeline with trim, split, ripple, snap, magnetic mode, groups, markers, keyframes, speed, reverse, freeze frame, transitions, filters, chroma key, text, stickers, captions, music ducking, voice recording, undo/redo, autosave and version history.
- **AI:** auto captions (OpenAI Whisper), caption translation, AI voiceover (ElevenLabs), silence removal and Pexels stock media.
- **Export:** cloud rendering through Shotstack at 720p, 1080p or 4K, plus GIF and MP3, with presets for YouTube, TikTok, Reels and more.
- **Business:** Free and Pro plans, monthly AI credits and credit packs (Stripe), watermark on the free plan, admin dashboard, licence records for all stock, AI and library media.

---

## 1. Put the code on GitHub

This folder is a normal git repository. Push it to an **empty** GitHub repo (create one at github.com/new with no README):

```bash
git remote add origin https://github.com/YOUR-NAME/advarix-studio.git
git push -u origin main
```

## 2. Connect it to Base44

**Option A: Base44 website (no terminal)**
1. In Base44, create a new app, or open an existing one.
2. Go to **Settings → GitHub** (or **Code → Connect GitHub**) and pick this repository.
3. Base44 reads `base44/config.jsonc`, then creates the 17 entities in `base44/entities/` and the 13 functions in `base44/functions/`.

**Option B: Base44 CLI**
```bash
npm install
npx base44 login
npx base44 link        # choose or create the Base44 app
npx base44 deploy      # uploads entities, functions and the site
```

## 3. Make yourself admin
In Base44 → **Users**, set your own role to `admin`. Then open **/admin** in the app:
- **Plans → "Add missing defaults"**: creates Free, Pro Monthly, Pro Annual and Lifetime.
- **Credit prices → "Add missing defaults"**: sets how many credits each action costs.
- **Library**: upload royalty-free music, sound effects and stickers you hold the licence for.

## 4. Add secrets (Base44 → Settings → Secrets)
Each feature works as soon as its keys are added. Without a key, that feature shows a friendly "not set up yet" message.

| Secret | What it's for | Where to get it |
|---|---|---|
| `SHOTSTACK_API_KEY` | Video export | shotstack.io → Dashboard → API keys |
| `SHOTSTACK_ENV` | `stage` (free sandbox, watermarked) or `v1` (production) | Start with `stage` |
| `OPENAI_API_KEY` | Auto captions and translation | platform.openai.com → API keys |
| `OPENAI_MODEL` *(optional)* | Translation model, default `gpt-4o-mini` | |
| `ELEVENLABS_API_KEY` | AI voiceover | elevenlabs.io → Profile → API key |
| `PEXELS_API_KEY` | Stock photos and videos | pexels.com/api |
| `STRIPE_SECRET_KEY` | Payments | Stripe → Developers → API keys |
| `STRIPE_WEBHOOK_SECRET` | Confirms payments | Stripe → Webhooks (see below) |
| `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_ANNUAL`, `STRIPE_PRICE_LIFETIME`, `STRIPE_PRICE_CREDITS_100` | Stripe price IDs (`price_...`) | Stripe → Products |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL` | Large uploads (over 45 MB) and permanent export storage | Cloudflare → R2 |

**Stripe webhook:** in Stripe → Developers → Webhooks, add an endpoint at the URL of the `stripeWebhook` function (shown in Base44 → Functions). Select these events: `checkout.session.completed`, `customer.subscription.updated` and `customer.subscription.deleted`.

**Cloudflare R2:**
1. Create a bucket.
2. Turn on its public URL, or connect a custom domain. That address is your `R2_PUBLIC_BASE_URL`.
3. Create an API token with Object Read & Write.
4. Under CORS, allow `PUT` and `GET` from your app's domain:
```json
[{ "AllowedOrigins": ["https://YOUR-APP-DOMAIN"], "AllowedMethods": ["GET", "PUT"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 3600 }]
```

## 5. Test before launch
1. With `SHOTSTACK_ENV=stage`, export a short video with text, music and a voiceover.
2. Turn on Stripe test mode and buy Pro with card `4242 4242 4242 4242`. Confirm the plan and credits update in Settings.
3. Try captions, translation and voiceover, and check that credits go down. If a job fails, its credits come back.
4. Then switch to `SHOTSTACK_ENV=v1` and live Stripe keys.

---

## Project layout
```
base44/
  config.jsonc            Base44 app config
  entities/*.jsonc        17 data tables with access rules
  functions/*/entry.ts    13 backend functions (Deno)
  shared/                 code shared by functions: credits, plans, storage, Shotstack converter
src/
  editor/timeline.js      timeline engine (pure functions, unit tested)
  editor/preview/engine.js  live canvas preview
  editor/store.js         editor state, undo/redo
  components/editor/      timeline, preview, inspector, panels, export
  pages/                  landing, dashboard, editor, templates, exports, pricing, settings, admin, legal
```

## Develop locally
```bash
npm install
npm test          # 20 unit tests (timeline engine, export converter, credits)
npm run dev       # needs VITE_BASE44_APP_ID in .env.local
npm run build
```

## Known limits and risks
- **The preview and the export can differ a little.** The preview runs in the browser, while the export is rendered by Shotstack. Reversed clips, some colour filters and word-by-word caption highlighting only appear in the preview. The export dialog warns about these.
- **Costs:** every export and AI action costs you money with the provider. Keep the credit prices (Admin → Credit prices) above the provider costs. The Admin overview shows an estimate.
- **Shotstack deletes finished videos after 24 hours.** Set up R2 so exports are copied and kept.
- **Pexels videos** stay hosted by Pexels (photos are copied). Their licence allows commercial use.
- **Legal:** the Terms and Privacy pages are drafts, so have them reviewed. Only upload library music you hold the licence for. Don't let users clone real people's voices without their consent.
- **Browser support:** use the latest Chrome, Edge or Safari. Very long projects (over 30 minutes, or hundreds of clips) can feel slow on older laptops.
