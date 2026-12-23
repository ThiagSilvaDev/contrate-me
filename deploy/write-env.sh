#!/usr/bin/env bash
# Writes the server's `.env` to standard output, from the secrets the deploy workflow puts in
# this script's environment. Says which ones are missing or malformed, never their values.
set -euo pipefail

required=(IMAGE VERSION APP_URL ADMIN_EMAIL AUTH_SECRET POSTGRES_PASSWORD SMTP_URL EMAIL_FROM)
optional=(GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET DEEPSEEK_API_KEY OPENAI_API_KEY)
grafana=(GRAFANA_LOGS_URL GRAFANA_LOGS_USER GRAFANA_METRICS_URL GRAFANA_METRICS_USER GRAFANA_WRITE_TOKEN)

problems=0
problem() {
  echo "::error::$1" >&2
  problems=1
}

for name in "${required[@]}"; do
  [[ -n ${!name:-} ]] || problem "The secret $name is missing."
done
# Monitoring is optional, but not half of it.
if [[ -n ${GRAFANA_WRITE_TOKEN:-} ]]; then
  for name in "${grafana[@]}"; do
    [[ -n ${!name:-} ]] || problem "GRAFANA_WRITE_TOKEN is set, so $name is needed too."
  done
fi
if [[ -n ${APP_URL:-} && ! $APP_URL =~ ^https://[a-z0-9.-]+(:[0-9]+)?$ ]]; then
  problem 'APP_URL must be like https://app.example.com, with nothing after the domain.'
fi
if [[ -n ${AUTH_SECRET:-} && ${#AUTH_SECRET} -lt 32 ]]; then
  problem 'AUTH_SECRET must have at least 32 characters, such as openssl rand -base64 32 makes.'
fi
if [[ -n ${POSTGRES_PASSWORD:-} && ! $POSTGRES_PASSWORD =~ ^[A-Za-z0-9]+$ ]]; then
  problem 'POSTGRES_PASSWORD must have only letters and digits, such as openssl rand -hex 32 makes.'
fi

env=''
for name in "${required[@]}" "${optional[@]}" "${grafana[@]}"; do
  value=${!name:-}
  case $value in
  '') continue ;;
  *[\'\\]* | *$'\n'*) problem "$name must be one line, without single quotes or backslashes." ;;
  esac
  # Compose reads what is in single quotes as it is: a `$` or `#` means nothing.
  env+="$name='$value'"$'\n'
done

((problems == 0)) || exit 1
printf '%s' "$env"
