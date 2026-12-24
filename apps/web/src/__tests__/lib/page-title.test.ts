import { describe, expect, it } from 'vitest';
import { pageTitle } from '../../lib/page-title.js';

describe('pageTitle', () => {
  it('names each page before the app', () => {
    expect(pageTitle({ name: 'overview' })).toBe('Início · Vitfolio');
    expect(pageTitle({ name: 'welcome', step: 'start' })).toBe('Boas-vindas · Vitfolio');
    expect(pageTitle({ name: 'profile', section: 'projetos' })).toBe('Perfil mestre · Vitfolio');
    expect(pageTitle({ name: 'profile-import' })).toBe('Importar currículo · Vitfolio');
    expect(pageTitle({ name: 'settings', tab: 'usage' })).toBe('Configurações · Vitfolio');
  });

  it('tells the lists of applications apart', () => {
    expect(pageTitle({ name: 'history' })).toBe('Candidaturas · Vitfolio');
    expect(pageTitle({ name: 'history', tab: 'closed' })).toBe(
      'Candidaturas encerradas · Vitfolio'
    );
  });

  it('leaves the chat to name its own tab', () => {
    expect(pageTitle({ name: 'new-application' })).toBeNull();
    expect(pageTitle({ name: 'application', id: 'app-1' })).toBeNull();
  });
});
