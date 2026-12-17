import { describe, expect, it } from 'vitest';
import {
  lintBullets,
  lintPlan,
  lintResumeText,
  type BulletProposal,
  type TailoringPlan,
  type WritingLintKind
} from '@contrate-me/shared';

const codes = (text: string, kind: WritingLintKind = 'bullet') =>
  lintResumeText(text, { itemId: 'x', kind }).map(({ code }) => code);

const good = 'Reduzi a latência da API de pagamentos em 40% migrando consultas para Redis';

function bullet(id: string, text: string, overrides: Partial<BulletProposal> = {}): BulletProposal {
  return {
    id,
    original: text,
    proposed: text,
    reason: '',
    included: true,
    decision: 'approved',
    finalText: text,
    ...overrides
  };
}

describe('writing lint', () => {
  it('accepts a well-formed bullet in Portuguese and English', () => {
    expect(codes(good)).toEqual([]);
    expect(codes('Cut payment API latency by 40% by moving hot queries to Redis caches')).toEqual(
      []
    );
  });

  it('flags clichés ignoring accents and case, as whole phrases only', () => {
    expect(codes('Profissional PROATIVO e dinamico com foco em entregas de valor')).toEqual([
      'cliche',
      'cliche'
    ]);
    expect(
      codes('Results-Driven engineer who builds payment APIs in Go and Rust', 'summary')
    ).toEqual(['cliche']);
    // "dynamic" inside another word and "sinergia" as a prefix are not the cliché.
    expect(codes('Implementei carregamento dynamically de módulos e sinergias de times')).toEqual(
      []
    );
    expect(
      lintResumeText('Atuei com sólida experiência em Kubernetes', {
        itemId: 's',
        kind: 'summary'
      })[0]?.message
    ).toContain('sólida experiência');
  });

  it('flags bullets that start with a pronoun or "Responsável" once', () => {
    expect(codes('Responsável por manter a API de pagamentos estável em produção')).toEqual([
      'weak-opening'
    ]);
    expect(codes('Responsible for the payments API used by thousands of stores')).toEqual([
      'weak-opening'
    ]);
    expect(codes('Eu desenvolvi a API de pagamentos usada por milhares de lojas')).toEqual([
      'weak-opening'
    ]);
    expect(codes('I built the payments API used by thousands of online stores')).toEqual([
      'weak-opening'
    ]);
    // A cliché later in the bullet is still reported.
    expect(codes('Desenvolvi a API, sendo responsável por toda a parte de pagamentos')).toEqual([
      'cliche'
    ]);
  });

  it('flags bullets that are too long or too short', () => {
    expect(codes(Array.from({ length: 31 }, (_, i) => `palavra${i}`).join(' '))).toEqual([
      'bullet-too-long'
    ]);
    expect(codes(`Desenvolvi ${'a'.repeat(215)} hoje`)).toEqual(['bullet-too-long']);
    expect(codes('Desenvolvi APIs REST')).toEqual(['bullet-too-short']);
    expect(codes(Array.from({ length: 30 }, (_, i) => `p${i}`).join(' '))).toEqual([]);
    // Summaries and headlines have no length rule here.
    expect(codes('Engenheiro backend', 'headline')).toEqual([]);
  });

  it('flags first person in headline and summary but not ordinary words', () => {
    expect(codes('Eu sou engenheira backend com foco em pagamentos', 'summary')).toEqual([
      'first-person'
    ]);
    expect(codes('Backend engineer; my focus is payments', 'headline')).toEqual(['first-person']);
    expect(codes('I build payment systems in Go', 'summary')).toEqual(['first-person']);
    // Tokens that only contain a pronoun (i18n, meus18) and look-alikes (mesmo) are fine.
    expect(codes('Engenheira backend com i18n, meus18 e mesmo foco', 'summary')).toEqual([]);
  });

  it('flags a summary word repeated three or more times, skipping stop words', () => {
    const repeated = lintResumeText(
      'Engenheiro de dados com pipelines de dados e governança de dados',
      { itemId: 'summary', kind: 'summary' }
    );
    expect(repeated.map(({ code }) => code)).toEqual(['repeated-word']);
    expect(repeated[0].message).toContain('“dados”');
    expect(
      codes('Atuo para times para clientes para parceiros em 2020, 2020 e 2020', 'summary')
    ).toEqual([]);
  });

  it('flags repeated openings across included bullets of a record only', () => {
    const warnings = lintBullets([
      bullet('b1', 'Desenvolvi a API de pagamentos usada por milhares de lojas'),
      bullet('b2', 'Desenvolví o painel de conciliação financeira para o time de operações'),
      bullet('b3', 'Desenvolvi um job oculto que não entra no currículo final', {
        included: false
      }),
      bullet('b4', 'Automatizei o deploy com GitHub Actions e reduzi o tempo em 50%')
    ]);
    expect(warnings).toEqual([expect.objectContaining({ code: 'repeated-opening', itemId: 'b2' })]);
  });

  it('lints the resolved text and only included items of the plan', () => {
    const plan = {
      headline: {
        included: true,
        original: 'Engenheiro backend',
        proposed: 'Engenheiro backend proativo',
        reason: '',
        decision: 'original',
        finalText: 'Engenheiro backend proativo'
      },
      summary: {
        included: true,
        original: 'Eu sou engenheiro',
        proposed: 'Engenheiro backend com foco em pagamentos',
        reason: '',
        decision: 'approved',
        finalText: 'Engenheiro backend com foco em pagamentos'
      },
      experiences: [
        {
          id: 'e1',
          company: 'Acme',
          role: 'Dev',
          period: '',
          included: true,
          reason: '',
          bullets: [
            bullet('b1', 'Fiz APIs', {
              proposed: good,
              decision: 'edited',
              finalText: 'Responsável por APIs de pagamentos usadas por milhares de lojas'
            })
          ]
        },
        {
          id: 'e2',
          company: 'Hidden',
          role: 'Dev',
          period: '',
          included: false,
          reason: '',
          bullets: [bullet('b2', 'Fiz APIs')]
        }
      ],
      projects: []
    } as unknown as TailoringPlan;

    expect(lintPlan(plan).map(({ code, itemId }) => `${itemId}:${code}`)).toEqual([
      'b1:weak-opening'
    ]);
  });
});
