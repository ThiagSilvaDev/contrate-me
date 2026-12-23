/**
 * The alerts, in the order they matter. `query` is the number compared with `above`
 * or `below`. `silence` says what no data means: for `alert`, that something stopped.
 */
export const alerts = [
  {
    uid: 'contrate-me-site-down',
    title: 'Site fora do ar',
    source: 'metrics',
    // The best result of the check's locations, so one of them failing alone is no alarm.
    query: 'max(max_over_time(probe_success{job="contrate-me"}[3m]))',
    below: 1,
    for: '1m',
    silence: 'alert',
    summary: 'O app não responde, ou responde que o banco de dados está fora.'
  },
  {
    uid: 'contrate-me-database-down',
    title: 'Banco de dados fora do ar',
    source: 'metrics',
    query: 'max(pg_up)',
    below: 1,
    for: '3m',
    silence: 'alert',
    summary: 'O Postgres não responde, ou o servidor parou de enviar métricas.'
  },
  {
    uid: 'contrate-me-disk',
    title: 'Disco quase cheio',
    source: 'metrics',
    query:
      '100 * min(node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"})',
    below: 15,
    for: '10m',
    silence: 'ok',
    summary: 'Resta menos de 15% do disco do servidor.'
  },
  {
    uid: 'contrate-me-memory',
    title: 'Memória esgotada',
    source: 'metrics',
    // Counts the limit of each container too, such as a PDF conversion that grew too much.
    query: 'max(increase(node_vmstat_oom_kill[15m]))',
    above: 0,
    for: '0s',
    silence: 'ok',
    summary: 'O servidor encerrou um processo por falta de memória.'
  },
  {
    uid: 'contrate-me-backup',
    title: 'Backup atrasado',
    source: 'logs',
    query: 'absent_over_time({service_name="contrate-me-api"} |= "Backup finished" [26h])',
    above: 0,
    for: '0s',
    silence: 'ok',
    summary: 'Nenhum backup do banco de dados terminou nas últimas 26 horas.'
  },
  {
    uid: 'contrate-me-certificate',
    title: 'Certificado HTTPS perto de vencer',
    source: 'metrics',
    // It is renewed weeks before, so this close to the end the renewal is failing.
    query: '(min(probe_ssl_earliest_cert_expiry{job="contrate-me"}) - time()) / 86400',
    below: 7,
    for: '1h',
    silence: 'ok',
    summary: 'O certificado vence em menos de 7 dias e não foi renovado.'
  },
  {
    uid: 'contrate-me-api-errors',
    title: 'Erros na API',
    source: 'logs',
    // Refusals and bad answers of an AI provider have their own alert.
    query:
      'sum(count_over_time({service_name="contrate-me-api", level=~"error|fatal"} | logfmt | err_type!~"AiProviderError|InvalidAiResponseError" [5m]))',
    above: 0,
    for: '0s',
    silence: 'ok',
    summary: 'A API registrou um erro inesperado. Veja o painel para saber onde.'
  },
  {
    uid: 'contrate-me-ai-access',
    title: 'IA sem saldo ou sem acesso',
    source: 'logs',
    query:
      'sum(count_over_time({service_name="contrate-me-api"} | logfmt | ai_error=~"auth|quota" [15m]))',
    above: 0,
    for: '0s',
    silence: 'ok',
    summary: 'Um provedor de IA recusou a chave ou está sem saldo. Só quem cuida da conta resolve.'
  },
  {
    uid: 'contrate-me-ai-failing',
    title: 'Chamadas de IA falhando',
    source: 'logs',
    // One person trying again is up to three failures.
    query:
      'sum(count_over_time({service_name="contrate-me-api"} | logfmt | ai_outcome="failed" | ai_error!~"auth|quota" [15m]))',
    above: 4,
    for: '0s',
    silence: 'ok',
    summary:
      'Cinco ou mais chamadas de IA falharam em 15 minutos. O provedor pode estar com problemas.'
  }
];
