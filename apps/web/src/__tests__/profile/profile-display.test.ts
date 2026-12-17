import { describe, expect, it } from 'vitest';
import {
  displayUrl,
  externalHref,
  formatPeriod
} from '../../features/profile/editors/profile-display.js';

describe('profile display helpers', () => {
  it('formats free-text periods, preferring "Atual" for current items', () => {
    expect(formatPeriod('Jan 2022', 'Dez 2024')).toBe('Jan 2022 – Dez 2024');
    expect(formatPeriod('Jan 2022', 'Dez 2024', true)).toBe('Jan 2022 – Atual');
    expect(formatPeriod('2018', '')).toBe('2018');
    expect(formatPeriod('', '')).toBe('');
  });

  it('builds safe external links and short labels', () => {
    expect(externalHref('github.com/user')).toBe('https://github.com/user');
    expect(externalHref('https://linkedin.com/in/x/')).toBe('https://linkedin.com/in/x/');
    expect(externalHref('javascript:alert(1)')).toBeNull();
    expect(externalHref('   ')).toBeNull();
    expect(displayUrl('https://www.linkedin.com/in/x/')).toBe('linkedin.com/in/x');
  });
});
