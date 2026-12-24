/**
 * UI preferences (theme, advanced details, onboarding, SCG audio).
 * Stored separately from health data so Clear Data / backup import
 * never resets how the app looks or behaves.
 */

export type Theme = 'dark' | 'light';

const KEYS = {
  theme: 'respira.prefs.theme',
  advanced: 'respira.prefs.advanced',
  onboardingDismissed: 'respira.prefs.onboardingDismissed',
  voiceGuidance: 'respira.prefs.voiceGuidance',
  beatBeep: 'respira.prefs.beatBeep',
} as const;

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Preference simply will not persist (private mode / full storage).
  }
}

function loadBoolean(key: string, fallback: boolean): boolean {
  const raw = safeGet(key);
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

/**
 * Theme choice: a saved preference always wins. On first run, brand-new
 * users follow their system setting; people who already have Respira
 * data keep the dark theme they are used to until they switch.
 */
export function resolveInitialTheme(
  stored: string | null,
  systemPrefersLight: boolean,
  hasExistingData: boolean
): Theme {
  if (stored === 'light' || stored === 'dark') return stored;
  if (hasExistingData) return 'dark';
  return systemPrefersLight ? 'light' : 'dark';
}

export function loadTheme(hasExistingData: boolean): Theme {
  const systemPrefersLight =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: light)').matches;
  return resolveInitialTheme(safeGet(KEYS.theme), systemPrefersLight, hasExistingData);
}

export function saveTheme(theme: Theme): void {
  safeSet(KEYS.theme, theme);
}

/** Advanced technical details are hidden unless the user opts in. */
export function loadAdvanced(): boolean {
  return loadBoolean(KEYS.advanced, false);
}

export function saveAdvanced(advanced: boolean): void {
  safeSet(KEYS.advanced, String(advanced));
}

export function loadOnboardingDismissed(): boolean {
  return loadBoolean(KEYS.onboardingDismissed, false);
}

export function saveOnboardingDismissed(): void {
  safeSet(KEYS.onboardingDismissed, 'true');
}

/** Spoken SCG guidance defaults on: the phone is on the chest, screen unseen. */
export function loadVoiceGuidance(): boolean {
  return loadBoolean(KEYS.voiceGuidance, true);
}

export function saveVoiceGuidance(on: boolean): void {
  safeSet(KEYS.voiceGuidance, String(on));
}

/** Beat beep defaults off; it is opt-in. */
export function loadBeatBeep(): boolean {
  return loadBoolean(KEYS.beatBeep, false);
}

export function saveBeatBeep(on: boolean): void {
  safeSet(KEYS.beatBeep, String(on));
}
