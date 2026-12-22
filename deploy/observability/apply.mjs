/**
 * Creates or updates the dashboard, the five alerts and the email they go to, in Grafana:
 *   node --env-file=deploy/observability/.env deploy/observability/apply.mjs
 * Safe to run again: everything has a fixed ID and is replaced.
 */
import { alerts } from './alerts.mjs';
import { dashboard } from './dashboard.mjs';

const FOLDER = 'contrate-me';
const CONTACT = 'Contrate-me por email';

const missing = ['GRAFANA_URL', 'GRAFANA_ADMIN_TOKEN', 'ALERT_EMAIL'].filter(
  (name) => !process.env[name]
);
if (missing.length > 0) {
  console.error(`Set ${missing.join(', ')} first (see .env.example).`);
  process.exit(1);
}
const { GRAFANA_URL, GRAFANA_ADMIN_TOKEN, ALERT_EMAIL } = process.env;

async function grafana(method, path, body, accepted = []) {
  const response = await fetch(new URL(path, GRAFANA_URL), {
    method,
    headers: {
      authorization: `Bearer ${GRAFANA_ADMIN_TOKEN}`,
      'content-type': 'application/json',
      // Lets the alerts be changed in Grafana's own pages too.
      'x-disable-provenance': 'true'
    },
    body: body && JSON.stringify(body)
  });
  const text = await response.text();
  if (!response.ok && !accepted.includes(response.status)) {
    throw new Error(`${method} ${path} answered ${response.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

/** The stack's own data sources are named `grafanacloud-<stack>-prom` and `-logs`. */
function findSource(all, type, suffix) {
  const named = all.filter((source) => source.type === type && source.name.endsWith(suffix));
  const found = named.find(({ name }) => name.startsWith('grafanacloud-')) ?? named[0];
  if (!found) throw new Error(`Grafana has no ${type} data source whose name ends in ${suffix}.`);
  return { type, uid: found.uid };
}

function toRule(alert, sources) {
  const source = sources[alert.source];
  const seconds = 600;
  const evaluator =
    alert.below === undefined
      ? { type: 'gt', params: [alert.above] }
      : { type: 'lt', params: [alert.below] };
  return {
    uid: alert.uid,
    title: alert.title,
    folderUID: FOLDER,
    ruleGroup: FOLDER,
    condition: 'B',
    for: alert.for,
    noDataState: alert.silence === 'alert' ? 'Alerting' : 'OK',
    execErrState: 'Error',
    annotations: { summary: alert.summary, __dashboardUid__: 'contrate-me', __panelId__: '1' },
    labels: { app: 'contrate-me' },
    notification_settings: { receiver: CONTACT, repeat_interval: '12h' },
    data: [
      {
        refId: 'A',
        datasourceUid: source.uid,
        relativeTimeRange: { from: seconds, to: 0 },
        model: {
          refId: 'A',
          datasource: source,
          expr: alert.query,
          instant: true,
          range: false,
          ...(alert.source === 'logs' ? { queryType: 'instant' } : {})
        }
      },
      {
        refId: 'B',
        datasourceUid: '__expr__',
        relativeTimeRange: { from: seconds, to: 0 },
        model: {
          refId: 'B',
          type: 'threshold',
          datasource: { type: '__expr__', uid: '__expr__' },
          expression: 'A',
          conditions: [{ evaluator }]
        }
      }
    ]
  };
}

const all = await grafana('GET', '/api/datasources');
const sources = {
  metrics: findSource(all, 'prometheus', '-prom'),
  logs: findSource(all, 'loki', '-logs')
};

// 409 and 412: the folder is already there.
await grafana('POST', '/api/folders', { uid: FOLDER, title: 'Contrate-me' }, [409, 412]);
await grafana('POST', '/api/dashboards/db', {
  dashboard: dashboard(sources),
  folderUid: FOLDER,
  overwrite: true
});

const contact = {
  uid: 'contrate-me-email',
  name: CONTACT,
  type: 'email',
  settings: { addresses: ALERT_EMAIL, singleEmail: true }
};
const contacts = await grafana('GET', '/api/v1/provisioning/contact-points');
if (contacts.some(({ uid }) => uid === contact.uid)) {
  await grafana('PUT', `/api/v1/provisioning/contact-points/${contact.uid}`, contact);
} else {
  await grafana('POST', '/api/v1/provisioning/contact-points', contact);
}
await grafana('PUT', `/api/v1/provisioning/folder/${FOLDER}/rule-groups/${FOLDER}`, {
  title: FOLDER,
  folderUid: FOLDER,
  interval: 60,
  rules: alerts.map((alert) => toRule(alert, sources))
});

console.log(`Dashboard: ${new URL('/d/contrate-me', GRAFANA_URL)}`);
console.log(`Alerts: ${alerts.map(({ title }) => title).join(', ')}, to ${ALERT_EMAIL}`);
