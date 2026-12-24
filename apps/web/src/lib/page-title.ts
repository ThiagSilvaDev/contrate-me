import type { RouteMatch } from './router.svelte.js';

const APP_NAME = 'Vitfolio';

const TITLES: Record<
  Exclude<RouteMatch['name'], 'new-application' | 'application' | 'history'>,
  string
> = {
  overview: 'Início',
  welcome: 'Boas-vindas',
  analytics: 'Desempenho',
  profile: 'Perfil mestre',
  'profile-import': 'Importar currículo',
  admin: 'Administração',
  settings: 'Configurações'
};

const HISTORY_TITLES = {
  preparation: 'Candidaturas em preparação',
  tracking: 'Candidaturas em acompanhamento',
  closed: 'Candidaturas encerradas',
  attention: 'Candidaturas com pendências'
} as const;

/** The browser tab's title for a route; null for the chat, which names its own tab. */
export function pageTitle(route: RouteMatch): string | null {
  if (route.name === 'new-application' || route.name === 'application') return null;
  const title =
    route.name === 'history'
      ? route.tab
        ? HISTORY_TITLES[route.tab]
        : 'Candidaturas'
      : TITLES[route.name];
  return `${title} · ${APP_NAME}`;
}
