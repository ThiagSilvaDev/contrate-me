import { describe, expect, it } from 'vitest';
import { displayUrl, externalHref } from '../../features/profile/editors/profile-display.js';

describe('profile display helpers', () => {
  it('builds safe external links and short labels', () => {
    expect(externalHref('github.com/user')).toBe('https://github.com/user');
    expect(externalHref('https://linkedin.com/in/x/')).toBe('https://linkedin.com/in/x/');
    expect(externalHref('javascript:alert(1)')).toBeNull();
    expect(externalHref('   ')).toBeNull();
    expect(displayUrl('https://www.linkedin.com/in/x/')).toBe('linkedin.com/in/x');
  });
});
