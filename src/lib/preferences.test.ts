import { describe, expect, it } from 'vitest';
import { resolveInitialTheme } from './preferences';
import { pathForTab, tabFromPath } from './routing';

describe('resolveInitialTheme', () => {
  it('saved preference always wins', () => {
    expect(resolveInitialTheme('light', false, true)).toBe('light');
    expect(resolveInitialTheme('dark', true, false)).toBe('dark');
  });

  it('existing users keep dark until they switch', () => {
    expect(resolveInitialTheme(null, true, true)).toBe('dark');
  });

  it('new users follow the system setting', () => {
    expect(resolveInitialTheme(null, true, false)).toBe('light');
    expect(resolveInitialTheme(null, false, false)).toBe('dark');
  });

  it('ignores invalid stored values', () => {
    expect(resolveInitialTheme('blue', true, false)).toBe('light');
  });
});

describe('routing', () => {
  it('maps every tab to its path and back', () => {
    for (const tab of ['summary', 'tracker', 'vitals', 'checkin', 'trends', 'report', 'profile'] as const) {
      expect(tabFromPath(pathForTab(tab))).toBe(tab);
    }
  });

  it('tolerates a trailing slash', () => {
    expect(tabFromPath('/trends/')).toBe('trends');
  });

  it('unknown paths and root return null', () => {
    expect(tabFromPath('/')).toBeNull();
    expect(tabFromPath('/nope')).toBeNull();
    expect(tabFromPath('/summary/extra')).toBeNull();
  });
});
