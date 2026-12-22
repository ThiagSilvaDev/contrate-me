import {
  ErrorsInstrumentation,
  initializeFaro,
  SessionInstrumentation
} from '@grafana/faro-web-sdk';
import { privateReport } from './private-report.js';

/**
 * Sends uncaught errors to Grafana Cloud. Only these two instrumentations run: the
 * default set also records clicks, console output, page addresses and requests.
 */
export function startFaro(url: string, environment: string): void {
  initializeFaro({
    url,
    app: { name: 'contrate-me-web', environment },
    instrumentations: [new ErrorsInstrumentation(), new SessionInstrumentation()],
    trackGeolocation: false,
    preventGlobalExposure: true,
    ignoreErrors: [/ResizeObserver loop/],
    beforeSend: (item) => privateReport(item, window.location)
  });
}
