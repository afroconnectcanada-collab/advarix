/**
 * Default plans and credit prices. Used by the pricing page before the admin
 * has saved PlanConfig rows, and by Admin -> "Load defaults".
 * Keep in sync with base44/shared/plans.js (the server copy).
 */
export const DEFAULT_PLANS = [
  { plan: 'free', label: 'Free', price_cents: 0, max_resolution: 'hd', watermark: true, monthly_credits: 20, storage_gb: 2, max_upload_mb: 500, max_project_minutes: 10, allow_formats: ['mp4', 'gif'], extra: ['All editing tools', 'Templates'] },
  { plan: 'pro_monthly', label: 'Pro Monthly', price_cents: 1499, max_resolution: '4k', watermark: false, monthly_credits: 300, storage_gb: 100, max_upload_mb: 4096, max_project_minutes: 120, allow_formats: ['mp4', 'gif', 'mp3', 'mov'], extra: ['Pro templates & music', 'Brand kit'] },
  { plan: 'pro_annual', label: 'Pro Annual', price_cents: 11988, max_resolution: '4k', watermark: false, monthly_credits: 300, storage_gb: 100, max_upload_mb: 4096, max_project_minutes: 120, allow_formats: ['mp4', 'gif', 'mp3', 'mov'], extra: ['Everything in Pro', '2 months free'] },
  { plan: 'lifetime', label: 'Lifetime', price_cents: 19900, max_resolution: '4k', watermark: false, monthly_credits: 150, storage_gb: 50, max_upload_mb: 4096, max_project_minutes: 120, allow_formats: ['mp4', 'gif', 'mp3', 'mov'], extra: ['Pay once', 'Fair-use AI credits'] },
];

export const DEFAULT_PRICES = [
  { action: 'render_minute_hd', credits: 1, provider_cost_usd: 0.2, note: 'Per started minute of video' },
  { action: 'render_minute_1080', credits: 2, provider_cost_usd: 0.3 },
  { action: 'render_minute_4k', credits: 6, provider_cost_usd: 0.6 },
  { action: 'captions_minute', credits: 1, provider_cost_usd: 0.006 },
  { action: 'tts_1000_chars', credits: 2, provider_cost_usd: 0.18 },
  { action: 'translate_1000_chars', credits: 1, provider_cost_usd: 0.01 },
  { action: 'bg_removal_image', credits: 1, provider_cost_usd: 0.02 },
  { action: 'ai_generation', credits: 5, provider_cost_usd: 0.5 },
];
