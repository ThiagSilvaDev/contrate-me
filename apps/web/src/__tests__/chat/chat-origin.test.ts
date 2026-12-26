import { describe, expect, it } from 'vitest';
import { chatOrigin } from '../../features/chat/state/chat-origin.js';

describe('the arrow of the conversation', () => {
  it('goes back to the page it was opened from', () => {
    expect(chatOrigin({ name: 'overview' }, '/')).toEqual({
      path: '/',
      label: 'Voltar para o Início'
    });
    expect(chatOrigin({ name: 'history', tab: 'tracking' }, '/applications/tracking')).toEqual({
      path: '/applications/tracking',
      label: 'Voltar para Candidaturas'
    });
    expect(chatOrigin({ name: 'profile' }, '/profile?secao=projetos')).toEqual({
      path: '/profile?secao=projetos',
      label: 'Voltar para o Perfil mestre'
    });
  });

  it('leads to a main page when there is nothing to go back to', () => {
    const lists = { path: '/applications', label: 'Voltar para Candidaturas' };
    expect(chatOrigin(null, null)).toEqual(lists);
    expect(chatOrigin({ name: 'application', id: 'other' }, '/applications/other')).toEqual(lists);
    expect(chatOrigin({ name: 'profile-import' }, '/profile/import')).toEqual(lists);
    expect(chatOrigin({ name: 'welcome', step: 'ready' }, '/welcome/ready')).toEqual({
      path: '/',
      label: 'Voltar para o Início'
    });
  });
});
