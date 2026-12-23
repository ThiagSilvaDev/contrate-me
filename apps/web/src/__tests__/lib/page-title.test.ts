import { describe, expect, it } from 'vitest';
import { pageTitle } from '../../lib/page-title.js';

describe('pageTitle', () => {
  it('names each page before the app', () => {
    expect(pageTitle({ name: 'overview' })).toBe('Início · Contrate-me');
    expect(pageTitle({ name: 'profile', section: 'projetos' })).toBe('Perfil mestre · Contrate-me');
    expect(pageTitle({ name: 'settings', tab: 'usage' })).toBe('Configurações · Contrate-me');
  });

  it('tells the lists of applications apart', () => {
    expect(pageTitle({ name: 'history' })).toBe('Candidaturas · Contrate-me');
    expect(pageTitle({ name: 'history', tab: 'closed' })).toBe(
      'Candidaturas encerradas · Contrate-me'
    );
  });

  it('leaves the chat to name its own tab', () => {
    expect(pageTitle({ name: 'new-application' })).toBeNull();
    expect(pageTitle({ name: 'application', id: 'app-1' })).toBeNull();
  });
});
