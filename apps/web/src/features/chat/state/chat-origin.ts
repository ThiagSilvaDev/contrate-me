import type { RouteMatch } from '$lib/router.svelte.js';

const LISTS = { path: '/applications', label: 'Voltar para Candidaturas' };

/**
 * Where the arrow of the conversation leads: the page it was opened from, when it is one to go on
 * from. The welcome is over, and a link or another conversation has nothing to go back to.
 */
export function chatOrigin(
  route: RouteMatch | null,
  path: string | null
): { path: string; label: string } {
  if (!route || !path) return LISTS;
  switch (route.name) {
    case 'overview':
      return { path, label: 'Voltar para o Início' };
    case 'welcome':
      return { path: '/', label: 'Voltar para o Início' };
    case 'history':
      return { path, label: LISTS.label };
    case 'analytics':
      return { path, label: 'Voltar para o Desempenho' };
    case 'profile':
      return { path, label: 'Voltar para o Perfil mestre' };
    default:
      return LISTS;
  }
}
