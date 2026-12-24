import type {
  APIEvent,
  ExceptionEvent,
  ExceptionStackFrame,
  TransportItem
} from '@grafana/faro-web-sdk';

/*
 * What an error report may say about the person using the app: nothing. An error's
 * message may quote what was on screen (a JSON parse error repeats the text), and page
 * addresses hold record IDs. Reports are rebuilt from the parts below, so a field added
 * by a newer Faro version stays out until it is allowed here.
 */

/** Messages worth telling apart, each reported as a fixed text. */
const KNOWN_MESSAGES: readonly (readonly [RegExp, string])[] = [
  [/dynamically imported module|Importing a module script failed/i, 'Could not load a page chunk'],
  [/Cannot (read|set) propert|(undefined|null) is not an object/i, 'Property of undefined or null'],
  [/is not a function/i, 'Not a function'],
  [/is not defined|Can't find variable/i, 'Undefined variable'],
  [/is not valid JSON|JSON\.parse|Unexpected end of JSON/i, 'Invalid JSON'],
  [/Maximum call stack|too much recursion/i, 'Too much recursion'],
  [/Failed to fetch|NetworkError|Load failed/i, 'Network request failed'],
  [/quota/i, 'Storage quota exceeded']
];
const WITHHELD_MESSAGE = 'Message withheld';

/** Path segments that are part of the app's own routes; any other is replaced. */
const ROUTE_SEGMENTS = new Set([
  ...['overview', 'login', 'analytics', 'template', 'profile', 'evidence', 'settings'],
  'import',
  ...['welcome', 'start', 'paste', 'ready'],
  ...['applications', 'new', 'preparation', 'tracking', 'closed', 'attention'],
  ...['ai', 'usage', 'section-order', 'instruction-skills', 'admin']
]);

const CODE_NAME = /^[\w$.<>]{1,80}$/;
const codeName = (value: string | undefined, fallback: string): string =>
  value && CODE_NAME.test(value) ? value : fallback;

/** `/applications/123?x=y` becomes `/applications/:id`. */
export function routePattern(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean);
  return `/${segments.map((part) => (ROUTE_SEGMENTS.has(part) ? part : ':id')).join('/')}`;
}

function fixedMessage(message: string | undefined): string {
  const known = KNOWN_MESSAGES.find(([pattern]) => pattern.test(message ?? ''));
  return known?.[1] ?? WITHHELD_MESSAGE;
}

/** The app's own files by path. Anything else, such as an extension, only as `external`. */
function sourceFile(filename: string, origin: string): string {
  if (!URL.canParse(filename)) return 'unknown';
  const url = new URL(filename);
  return url.origin === origin && url.pathname.startsWith('/assets/') ? url.pathname : 'external';
}

function privateFrame(frame: ExceptionStackFrame, origin: string): ExceptionStackFrame {
  return {
    filename: sourceFile(frame.filename, origin),
    function: codeName(frame.function, '?'),
    ...(frame.lineno === undefined ? {} : { lineno: frame.lineno }),
    ...(frame.colno === undefined ? {} : { colno: frame.colno })
  };
}

/** The report to send for `item`, or null for anything but an error or a session's start. */
export function privateReport(
  item: TransportItem<APIEvent>,
  location: Pick<Location, 'origin' | 'pathname'>
): TransportItem<APIEvent> | null {
  const { app, browser, sdk, session } = item.meta;
  const meta = {
    app: { name: app?.name, environment: app?.environment },
    browser: { name: browser?.name, version: browser?.version, mobile: browser?.mobile },
    sdk: { name: sdk?.name, version: sdk?.version },
    // A random ID that lasts as long as the tab. Faro drops a report without `isSampled`.
    session: {
      id: session?.id,
      ...(session?.attributes?.isSampled === 'true' ? { attributes: { isSampled: 'true' } } : {})
    },
    page: { url: `${location.origin}${routePattern(location.pathname)}` }
  };
  if (item.type === 'exception') {
    const { timestamp, type, value, stacktrace } = item.payload as ExceptionEvent;
    const payload: ExceptionEvent = {
      timestamp,
      type: codeName(type, 'Error'),
      value: fixedMessage(value),
      ...(stacktrace
        ? {
            stacktrace: {
              frames: stacktrace.frames.map((frame) => privateFrame(frame, location.origin))
            }
          }
        : {})
    };
    return { type: item.type, payload, meta } as TransportItem<APIEvent>;
  }
  if (item.type === 'event' && 'name' in item.payload && item.payload.name === 'session_start') {
    const { timestamp } = item.payload as { timestamp: string };
    return {
      type: item.type,
      payload: { name: 'session_start', timestamp },
      meta
    } as TransportItem<APIEvent>;
  }
  return null;
}
