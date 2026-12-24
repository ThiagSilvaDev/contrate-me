import type { APIEvent, TransportItem } from '@grafana/faro-web-sdk';
import { describe, expect, it } from 'vitest';
import { privateReport, routePattern } from '../../lib/error-reporting/private-report.js';

const SECRET = 'Maria Silva';
const location = { origin: 'https://app.test', pathname: `/applications/${SECRET}` };

const item = (type: string, payload: object): TransportItem<APIEvent> =>
  ({
    type,
    payload,
    meta: {
      app: { name: 'vitfolio-web', environment: 'production' },
      browser: { name: 'Chrome', version: '150', userAgent: SECRET },
      page: { url: `https://app.test/profile?secao=${SECRET}`, id: SECRET },
      user: { email: SECRET },
      view: { name: SECRET },
      session: { id: 'abc', attributes: { isSampled: 'true', previous: SECRET } }
    }
  }) as unknown as TransportItem<APIEvent>;

const exception = (value: string, extra: object = {}) =>
  item('exception', { timestamp: '2026-01-01T00:00:00Z', type: 'SyntaxError', value, ...extra });

describe('privateReport', () => {
  it('keeps where an error happened and nothing the person wrote', () => {
    const report = privateReport(
      exception(`Unexpected token 'M', "${SECRET}" is not valid JSON`, {
        context: { note: SECRET },
        stacktrace: {
          frames: [
            {
              filename: 'https://app.test/assets/App-1a.js',
              function: 'load',
              lineno: 1,
              colno: 9
            },
            { filename: `https://app.test/applications/${SECRET}`, function: SECRET },
            { filename: 'chrome-extension://abc/x.js', function: 'run' }
          ]
        }
      }),
      location
    );
    expect(JSON.stringify(report)).not.toContain('Maria');
    expect(report?.payload).toEqual({
      timestamp: '2026-01-01T00:00:00Z',
      type: 'SyntaxError',
      value: 'Invalid JSON',
      stacktrace: {
        frames: [
          { filename: '/assets/App-1a.js', function: 'load', lineno: 1, colno: 9 },
          { filename: 'external', function: '?' },
          { filename: 'external', function: 'run' }
        ]
      }
    });
    expect(report?.meta.session).toEqual({ id: 'abc', attributes: { isSampled: 'true' } });
    expect(report?.meta.page?.url).toBe('https://app.test/applications/:id');
  });

  it('withholds a message it does not know', () => {
    const report = privateReport(exception(SECRET), location);
    expect(report?.payload).toMatchObject({ value: 'Message withheld' });
  });

  it('sends errors and session starts only', () => {
    const start = { name: 'session_start', timestamp: 't', attributes: { note: SECRET } };
    expect(privateReport(item('event', start), location)?.payload).toEqual({
      name: 'session_start',
      timestamp: 't'
    });
    expect(privateReport(item('event', { name: 'click' }), location)).toBeNull();
    expect(privateReport(item('log', { message: SECRET }), location)).toBeNull();
    expect(privateReport(item('measurement', { values: {} }), location)).toBeNull();
  });
});

describe('routePattern', () => {
  it.each([
    ['/', '/'],
    ['/settings/ai', '/settings/ai'],
    ['/applications/tracking', '/applications/tracking'],
    ['/applications/8f14e45f', '/applications/:id'],
    ['/profile/evidence/React%20Native', '/profile/evidence/:id'],
    ['/profile/import', '/profile/import'],
    ['/welcome/ready', '/welcome/ready']
  ])('turns %s into %s', (pathname, pattern) => {
    expect(routePattern(pathname)).toBe(pattern);
  });
});
