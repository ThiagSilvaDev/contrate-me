import { describe, expect, it } from 'vitest';
import { normalizeCvText, redactCv } from '../index.js';
import { CV_SAMPLES } from './cv-samples.js';

const NO_CONTACTS = {
  fullName: '',
  email: '',
  phone: '',
  location: '',
  linkedinUrl: '',
  githubUrl: '',
  portfolioUrl: ''
};

describe.each(CV_SAMPLES)('A whole CV: $name', ({ cv, contacts, leaks, kept, links }) => {
  const redacted = redactCv(normalizeCvText(cv));

  it('offers the contacts of the person, and only theirs', () => {
    expect(redacted.contacts).toEqual({ ...NO_CONTACTS, ...contacts });
    expect(redacted.links.map(({ url }) => url)).toEqual(links);
  });

  it('hides them from the AI and leaves the rest as it is', () => {
    expect(redacted.text).not.toMatch(leaks);
    for (const text of kept) expect(redacted.text).toContain(text);
  });
});
