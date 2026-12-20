// Woodhouse Lifts — how much the app explains: Guided, Balanced or Detailed (1.24.0, readiness plan O1).
// DISPLAY ONLY. Screens may read it to choose wording and how much to show; the training engine (logic.js, hybrid.js,
// activity.js) never does, so every level gets identical plans, weights, sets and RIR (test/detail.test.mjs guards it).
// Saved with the account (auth user metadata), so it follows you to another phone. No setting yet means Balanced:
// existing accounts see exactly what they saw before.
export const DETAIL_LEVELS = ['guided', 'balanced', 'detailed'];
export const DEFAULT_DETAIL = 'balanced';
export const DETAIL_LABELS = {
  guided: { name: 'Guided', blurb: 'Plain words, what to do next, and how to do it.' },
  balanced: { name: 'Balanced', blurb: 'The standard workout screen.' },
  detailed: { name: 'Detailed', blurb: 'Adds the numbers behind each suggestion.' },
};

export const detailOf = sess => {
  const v = sess?.user?.user_metadata?.detail;
  return DETAIL_LEVELS.includes(v) ? v : DEFAULT_DETAIL;
};

// Marks the page so styles can adapt; never read by training code.
export const markDetail = v => { if (globalThis.document?.body) document.body.dataset.detail = DETAIL_LEVELS.includes(v) ? v : DEFAULT_DETAIL; };

// Saves the choice to the account. Returns the saved session user, or throws with a plain message.
// supabase-js merges `data` into the existing metadata, so the name and anything else stored there is kept.
export async function saveDetail(sb, v) {
  if (!DETAIL_LEVELS.includes(v)) throw new Error('Unknown detail level');
  const { data, error } = await sb.auth.updateUser({ data: { detail: v } });
  if (error) throw error;
  return data?.user || null;
}
