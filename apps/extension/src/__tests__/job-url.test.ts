import { describe, expect, it } from 'vitest';
import { jobUrlKey } from '../job-url.js';

describe('jobUrlKey', () => {
  it('keeps query parameters that identify the posting', () => {
    expect(jobUrlKey('https://br.indeed.com/viewjob?jk=abc123')).not.toBe(
      jobUrlKey('https://br.indeed.com/viewjob?jk=def456')
    );
    expect(jobUrlKey('https://acme.com/careers?gh_jid=111')).not.toBe(
      jobUrlKey('https://acme.com/careers?gh_jid=222')
    );
  });

  it('matches the same posting across tracking parameters, order, fragments and slashes', () => {
    expect(jobUrlKey('https://acme.com/careers/?gh_jid=111&utm_source=linkedin#apply')).toBe(
      jobUrlKey('https://acme.com/careers?utm_medium=social&gh_jid=111')
    );
    expect(jobUrlKey('https://jobs.lever.co/acme/abc-123/?lever-source=x&ref=y')).toBe(
      jobUrlKey('https://jobs.lever.co/acme/abc-123?lever-source=x')
    );
  });

  it('maps every Indeed URL shape to the job key', () => {
    const key = jobUrlKey('https://br.indeed.com/viewjob?jk=abc123');
    expect(jobUrlKey('https://br.indeed.com/viewjob?jk=abc123&from=serp&tk=xyz')).toBe(key);
    expect(jobUrlKey('https://br.indeed.com/jobs?q=dev&l=SP&vjk=abc123')).toBe(key);
  });

  it('keeps path case, since some boards use case-sensitive ids', () => {
    expect(jobUrlKey('https://acme.com/jobs/AbC')).not.toBe(jobUrlKey('https://acme.com/jobs/abc'));
  });

  it('canonicalizes LinkedIn URLs to the job view', () => {
    expect(
      jobUrlKey('https://www.linkedin.com/jobs/search/?currentJobId=4492647173&keywords=ts')
    ).toBe(jobUrlKey('https://www.linkedin.com/jobs/view/4492647173/?trackingId=abc'));
  });

  it('returns invalid URLs unchanged', () => {
    expect(jobUrlKey('  not a url  ')).toBe('not a url');
  });
});
