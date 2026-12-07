/**
 * Server copy of the default plans and credit prices (src/lib/plans.js is the
 * browser copy). Admin edits in PlanConfig / CreditPrice override these.
 */
export const DEFAULT_PLANS = {
  free: { plan: 'free', label: 'Free', max_resolution: 'hd', watermark: true, monthly_credits: 20, storage_gb: 2, max_upload_mb: 500, max_project_minutes: 10, allow_formats: ['mp4', 'gif'] },
  pro_monthly: { plan: 'pro_monthly', label: 'Pro Monthly', max_resolution: '4k', watermark: false, monthly_credits: 300, storage_gb: 100, max_upload_mb: 4096, max_project_minutes: 120, allow_formats: ['mp4', 'gif', 'mp3', 'mov'] },
  pro_annual: { plan: 'pro_annual', label: 'Pro Annual', max_resolution: '4k', watermark: false, monthly_credits: 300, storage_gb: 100, max_upload_mb: 4096, max_project_minutes: 120, allow_formats: ['mp4', 'gif', 'mp3', 'mov'] },
  lifetime: { plan: 'lifetime', label: 'Lifetime', max_resolution: '4k', watermark: false, monthly_credits: 150, storage_gb: 50, max_upload_mb: 4096, max_project_minutes: 120, allow_formats: ['mp4', 'gif', 'mp3', 'mov'] },
};

export const DEFAULT_PRICES = {
  render_minute_hd: 1,
  render_minute_1080: 2,
  render_minute_4k: 6,
  captions_minute: 1,
  tts_1000_chars: 2,
  translate_1000_chars: 1,
  bg_removal_image: 1,
  ai_generation: 5,
};

export const RES_ORDER = ['hd', '1080', '4k'];
