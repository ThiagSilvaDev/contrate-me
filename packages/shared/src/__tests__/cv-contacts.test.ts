import { describe, expect, it } from 'vitest';
import {
  isRepositoryUrl,
  normalizeCvText,
  redactCv,
  restoreCvText,
  takeCvLinks,
  type RedactCvOptions
} from '../index.js';

const redact = (text: string, options?: RedactCvOptions) =>
  redactCv(normalizeCvText(text), options);

const CV = `Marina Alves de Souza
Engenheira de Software | Backend
Recife, PE • (81) 98765-4321 • marina.souza@exemplo.com
linkedin.com/in/marina-souza • github.com/marinasouza • marinasouza.dev

RESUMO PROFISSIONAL
Engenheira de software com 8 anos de experiência em APIs Node.js e ASP.NET.

EXPERIÊNCIA PROFISSIONAL
Acme Tech — Engenheira de Software
São Paulo, SP | Jan 2019 – Atual
• Reduziu a latência em 40% para 2.500 usuários em 2019-2023.

PROJETOS
PulseMetrics (https://github.com/marinasouza/pulsemetrics)
Site: https://pulsemetrics.app/demo.`;

describe('redactCv', () => {
  it('takes every contact out of the text and returns them', () => {
    const { text, contacts } = redact(CV);
    expect(contacts).toEqual({
      fullName: 'Marina Alves de Souza',
      email: 'marina.souza@exemplo.com',
      phone: '(81) 98765-4321',
      location: 'Recife, PE',
      linkedinUrl: 'linkedin.com/in/marina-souza',
      githubUrl: 'github.com/marinasouza',
      portfolioUrl: 'marinasouza.dev'
    });
    expect(text).not.toMatch(/marina|souza|98765|exemplo\.com|Recife/i);
    expect(text.split('\n').slice(0, 4)).toEqual([
      '[NAME]',
      'Engenheira de Software | Backend',
      '[LOCATION] • [PHONE] • [EMAIL]',
      '[LINKEDIN] • [GITHUB] • [WEBSITE]'
    ]);
  });

  it('keeps what the résumé is about: technologies, figures, periods and places of work', () => {
    const { text } = redact(CV);
    expect(text).toContain('Node.js e ASP.NET');
    expect(text).toContain('São Paulo, SP | Jan 2019 – Atual');
    expect(text).toContain('Reduziu a latência em 40% para 2.500 usuários em 2019-2023.');
  });

  it('hides the address of a project without losing it', () => {
    const { text, links } = redact(CV);
    expect(text).toContain('PulseMetrics ([LINK_1])');
    expect(text).toContain('Site: [LINK_2].');
    expect(links).toEqual([
      { placeholder: '[LINK_1]', url: 'https://github.com/marinasouza/pulsemetrics' },
      { placeholder: '[LINK_2]', url: 'https://pulsemetrics.app/demo' }
    ]);
    expect(links.map(({ url }) => isRepositoryUrl(url))).toEqual([true, false]);
  });

  it.each([
    '(11) 98765-4321',
    '(11)98765-4321',
    '11 98765-4321',
    '11987654321',
    '11.98765.4321',
    '011 98765-4321',
    '(11) 9 8765-4321',
    '(11) 9.8765-4321',
    '(11) 3456-7890',
    '11 3456-7890',
    '98765-4321',
    '+55 11 98765-4321',
    '+55 (11) 98765-4321',
    '+5511987654321',
    '55 11 98765-4321',
    '+351 912 345 678',
    '+1 (415) 555-2671'
  ])('finds the phone %s', (phone) => {
    const { text, contacts } = redact(`Marina Souza\nDesigner\n${phone}\n\nRESUMO\nTexto.`);
    expect(contacts.phone).toBe(phone);
    expect(text).not.toMatch(/\d{4}/);
  });

  it('finds phones outside the header too, and those written with a label', () => {
    const { text } = redact(
      `RESUMO\nTexto.\nREFERÊNCIAS\nJoão, (21) 99876-5432\nTel: 3456-7890\nwa.me/5511987654321`
    );
    expect(text).not.toMatch(/\d{4}/);
  });

  it.each([
    '2019-2023',
    '2019 - 2023',
    '2019–2023',
    '11/2019 - 12/2023',
    '11 2019-2023',
    '01/2019 a 03/2021',
    'R$ 1.200.000,00 em 2022',
    '+10.000.000 usuários',
    'Mobile: 10 000 000 downloads',
    'de 6 para 2 dias, 99,9% de 15.000 pedidos',
    'ISBN 978-85-333-0227-3'
  ])('does not take %s for a phone or a document', (value) => {
    const { text } = redact(`RESUMO\nTexto.\nEXPERIÊNCIA\nAcme ${value}\n• Fez algo.`);
    expect(text).toContain(`Acme ${value}`);
  });

  it('drops documents, postal codes, birth dates and personal details', () => {
    const { text, contacts, hidden } = redact(`MARINA SOUZA
Brasileira, 32 anos, casada
Data de nascimento: 12/03/1994
CPF: 123.456.789-09 | RG 12.345.678-9 SSP/PE
Endereço: Rua das Flores, 123 - Boa Viagem, Recife - PE, CEP 51020-000
Estado civil: casada

FORMAÇÃO
Nascida em 12 de março de 1994. CPF 98765432100`);
    expect(text).not.toMatch(/\d{2}|Flores|Recife|SSP/);
    expect(text).toContain('FORMAÇÃO');
    expect(contacts.location).toBe('Recife - PE');
    expect(JSON.stringify(hidden)).not.toMatch(/123|1994|Flores|casada/);
  });

  it('finds the name after a sidebar when the email repeats it', () => {
    const { text, contacts } = redact(`Contato
marina.souza@exemplo.com
www.linkedin.com/in/marina-
souza-1b2c3d (LinkedIn)

Principais competências
React Native
Node.js

Languages
Inglês (Full Professional)

Marina Alves Souza
Engenheira de Software na Acme
Recife, Pernambuco, Brasil

Resumo
Marina Souza cria APIs.`);
    expect(contacts).toMatchObject({
      fullName: 'Marina Alves Souza',
      location: 'Recife, Pernambuco, Brasil',
      linkedinUrl: 'www.linkedin.com/in/marina-souza-1b2c3d'
    });
    expect(text).not.toMatch(/marina|souza/i);
    expect(text).toContain('React Native');
  });

  it.each([
    ['Curriculum Vitae\nJoão da Silva\nAnalista de Dados', 'João da Silva'],
    ['JOÃO DA SILVA\nANALISTA DE DADOS', 'JOÃO DA SILVA'],
    ['Nome: João da Silva\nIdade: 30 anos', 'João da Silva'],
    ['Currículo - João da Silva', 'João da Silva'],
    ['João da Silva – Analista de Dados', 'João da Silva'],
    ['Analista de Dados\nSão Paulo', ''],
    ['Trabalho com vendas há 10 anos.', '']
  ])('reads the name in %j', (header, name) => {
    const { contacts } = redact(`${header}\n\nExperiência\nAcme`);
    expect(contacts.fullName).toBe(name);
  });

  it('hides a name that is already known, even when it is not at the top', () => {
    const { text } = redact('Resumo\nJoao Silva atua com vendas.\nExperiência\nJoão da Silva ME', {
      knownNames: ['João da Silva', '']
    });
    expect(text).toBe('Resumo\n[NAME] atua com vendas.\nExperiência\n[NAME_2] ME');
  });

  it('reads profiles written without an address', () => {
    const { contacts } = redact(
      'Marina Souza\nLinkedIn: /in/marina-souza | GitHub: @marinas\n\nResumo\nTexto.'
    );
    expect(contacts).toMatchObject({
      linkedinUrl: 'linkedin.com/in/marina-souza',
      githubUrl: 'github.com/marinas'
    });
  });

  it('does not trust placeholders that were already in the text', () => {
    const { text, links } = redact('Resumo\nTexto com [LINK_1] e [NAME].');
    expect(text).toContain('Texto com (LINK_1) e (NAME).');
    expect(links).toEqual([]);
  });
});

describe('restoreCvText', () => {
  it('puts back what was hidden and drops what was discarded', () => {
    const cv = redact(`Marina Souza\nmarina@exemplo.com\nCPF 123.456.789-09\n\nResumo\nTexto.`);
    expect(restoreCvText('Fundou a [NAME] Design ([EMAIL]) [DOCUMENT]', cv)).toBe(
      'Fundou a Marina Souza Design (marina@exemplo.com)'
    );
    expect(restoreCvText('Sem [LINK_9] conhecido', cv)).toBe('Sem conhecido');
  });
});

describe('takeCvLinks', () => {
  it('separates the addresses from a title', () => {
    expect(takeCvLinks('PulseMetrics ([LINK_1]) | [LINK_2]')).toEqual({
      text: 'PulseMetrics',
      placeholders: ['[LINK_1]', '[LINK_2]']
    });
    expect(takeCvLinks('PulseMetrics')).toEqual({ text: 'PulseMetrics', placeholders: [] });
  });
});

describe('normalizeCvText', () => {
  it('cleans what only the font or the layout of a file gives', () => {
    expect(
      normalizeCvText(
        'E X P E R I Ê N C I A  P R O F I S S I O N A L\r\n\uF0B7 De\uFB01niu\u00A0a\u00ADpi\t\t\u0000\n\n\n\n\uE0E1 fim '
      )
    ).toBe('EXPERIÊNCIA PROFISSIONAL\n• Definiu api\n\nfim');
  });
});
