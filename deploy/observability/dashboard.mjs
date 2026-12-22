const API = '{service_name="contrate-me-api"}';

const stat = (title, source, expr, options = {}) => ({
  type: 'stat',
  title,
  source,
  expr,
  w: 4,
  h: 4,
  ...options
});
const chart = (title, source, series, options = {}) => ({
  type: 'timeseries',
  title,
  source,
  series,
  w: 12,
  h: 8,
  ...options
});

const upDown = {
  mappings: [
    {
      type: 'value',
      options: { 0: { text: 'Fora do ar', color: 'red' }, 1: { text: 'No ar', color: 'green' } }
    }
  ]
};
const free = (warning, danger) => ({
  unit: 'percent',
  decimals: 0,
  thresholds: {
    mode: 'absolute',
    steps: [
      { color: 'red', value: null },
      { color: 'orange', value: danger },
      { color: 'green', value: warning }
    ]
  }
});
/** Counts are zero between requests, which a line would hide. */
const counts = {
  defaults: {
    decimals: 0,
    custom: { drawStyle: 'bars', fillOpacity: 60, stacking: { mode: 'normal' } }
  }
};
const countErrors = {
  noValue: '0',
  thresholds: {
    mode: 'absolute',
    steps: [
      { color: 'green', value: null },
      { color: 'red', value: 1 }
    ]
  }
};

/** In reading order; `apply.mjs` places them in rows of 24 columns. */
const panels = [
  stat('Site', 'metrics', 'max(probe_success{job="contrate-me"})', { defaults: upDown }),
  stat('Banco de dados', 'metrics', 'max(pg_up)', { defaults: upDown }),
  stat(
    'Disco livre',
    'metrics',
    '100 * min(node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"})',
    { defaults: free(25, 15) }
  ),
  stat(
    'Memória livre',
    'metrics',
    '100 * max(node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)',
    { defaults: free(20, 10) }
  ),
  stat(
    'Erros da API (24 h)',
    'logs',
    'sum(count_over_time({service_name="contrate-me-api", level=~"error|fatal"}[24h]))',
    { defaults: countErrors }
  ),
  stat(
    'Falhas de IA (24 h)',
    'logs',
    `sum(count_over_time(${API} | logfmt | ai_outcome="failed" [24h]))`,
    { defaults: countErrors }
  ),
  chart(
    'Requisições por status',
    'logs',
    [[`sum by (status) (count_over_time(${API} | logfmt | status!="" [$__auto]))`, '{{status}}']],
    counts
  ),
  chart(
    'Rotas mais lentas (p95)',
    'logs',
    [
      [
        `topk(5, quantile_over_time(0.95, ${API} | logfmt | ms!="" | unwrap ms [$__auto]) by (route))`,
        '{{route}}'
      ]
    ],
    { defaults: { unit: 'ms' } }
  ),
  chart(
    'Chamadas de IA por resultado',
    'logs',
    [
      [
        `sum by (ai_outcome) (count_over_time(${API} | logfmt | ai_outcome!="" [$__auto]))`,
        '{{ai_outcome}}'
      ]
    ],
    counts
  ),
  chart(
    'Tempo das chamadas de IA (média por etapa)',
    'logs',
    [
      [
        `avg_over_time(${API} | logfmt | ai_ms!="" | unwrap ai_ms [$__auto]) by (ai_step)`,
        '{{ai_step}}'
      ]
    ],
    { defaults: { unit: 'ms' } }
  ),
  chart(
    'CPU e memória em uso',
    'metrics',
    [
      ['100 * (1 - avg(rate(node_cpu_seconds_total{mode="idle"}[5m])))', 'CPU'],
      ['100 * (1 - max(node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes))', 'Memória']
    ],
    { defaults: { unit: 'percent', min: 0, max: 100 } }
  ),
  chart('Conexões do Postgres', 'metrics', [
    [
      'sum by (datname) (pg_stat_database_numbackends{datname!~"template.*|postgres|"})',
      '{{datname}}'
    ]
  ]),
  {
    type: 'logs',
    title: 'Erros da API',
    source: 'logs',
    expr: '{service_name="contrate-me-api", level=~"warn|error|fatal|unstructured"}',
    w: 24,
    h: 10
  }
];

/** @param {{ metrics: object, logs: object }} sources Data sources, as `{ type, uid }`. */
export function dashboard(sources) {
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  return {
    uid: 'contrate-me',
    title: 'Contrate-me',
    tags: ['contrate-me'],
    timezone: 'browser',
    refresh: '1m',
    time: { from: 'now-24h', to: 'now' },
    panels: panels.map(({ type, title, source, expr, series, w, h, defaults = {} }, index) => {
      if (x + w > 24) {
        x = 0;
        y += rowHeight;
        rowHeight = 0;
      }
      const gridPos = { x, y, w, h };
      x += w;
      rowHeight = Math.max(rowHeight, h);
      const datasource = sources[source];
      return {
        id: index + 1,
        type,
        title,
        gridPos,
        datasource,
        targets: (series ?? [[expr, '']]).map(([query, legendFormat], target) => ({
          refId: String.fromCharCode(65 + target),
          datasource,
          expr: query,
          legendFormat,
          ...(type === 'stat' ? { instant: true, range: false, queryType: 'instant' } : {})
        })),
        fieldConfig: { defaults, overrides: [] },
        ...(type === 'stat' ? { options: { reduceOptions: { calcs: ['lastNotNull'] } } } : {})
      };
    })
  };
}
