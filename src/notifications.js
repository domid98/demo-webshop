// Notification preferences for the demo mobile app (work in progress).

const CATEGORIES = ['orders', 'offers', 'account'];

function defaultPreferences() {
  return Object.fromEntries(CATEGORIES.map((c) => [c, true]));
}

function setPreference(prefs, category, enabled) {
  if (!CATEGORIES.includes(category)) {
    throw new Error(`Unknown category: ${category}`);
  }
  return { ...prefs, [category]: Boolean(enabled) };
}

module.exports = { CATEGORIES, defaultPreferences, setPreference };
