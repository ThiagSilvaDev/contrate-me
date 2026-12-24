import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_CV_TEXT_LENGTH,
  type FullProfile,
  type ProfileImportDraft,
  type ProfileImportInput
} from '@vitfolio/shared';
import { CV_TEXT } from '../cv-fixture.js';
import { AiProviderError, InvalidAiResponseError } from '../../lib/ai-errors.js';
import { privateLogger } from '../../logging.js';
import { requestSignal } from '../../services/ai/request-signal.js';
import { createTestApp, type TestAppContext } from '../test-helpers.js';

/** What a person who accepts the whole draft sends back. */
function accept(draft: ProfileImportDraft): Partial<ProfileImportInput> {
  const { basics, experiences, projects, educations, skillCategories, certifications, languages } =
    draft;
  const texts = <T extends { bullets: { content: string }[] }>(item: T) => ({
    ...item,
    bullets: item.bullets.map(({ content }) => content)
  });
  return {
    basics,
    experiences: experiences.map(texts),
    projects: projects.map(texts),
    educations,
    skillCategories,
    certifications,
    languages
  };
}

describe('Profile import routes', () => {
  let ctx: TestAppContext;

  beforeEach(async () => {
    ctx = await createTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  const post = (url: string, payload: object, app = ctx.app) =>
    app.inject({ method: 'POST', url: `/api/profile/import${url}`, payload });
  const draftOf = async (text = CV_TEXT) => {
    const res = await post('/draft', { text });
    expect(res.statusCode).toBe(200);
    return res.json<ProfileImportDraft>();
  };
  const save = async (input: object, app = ctx.app) => {
    const res = await post('', input, app);
    expect(res.statusCode).toBe(200);
    return res.json<FullProfile>();
  };
  const profileOf = async (app = ctx.app) =>
    (await app.inject({ method: 'GET', url: '/api/profile' })).json<FullProfile>();

  describe('draft', () => {
    it('organizes the CV and stores nothing', async () => {
      const before = await profileOf();
      const draft = await draftOf();
      expect(draft.basics).toEqual({
        fullName: 'Bruno Lima Castro',
        headline: 'Engenheiro de Software',
        email: 'bruno@exemplo.com',
        phone: '(81) 98765-4321',
        location: 'Recife - PE',
        linkedinUrl: 'linkedin.com/in/bruno-castro',
        githubUrl: 'github.com/brunolc',
        portfolioUrl: '',
        summary: 'Engenheiro com 6 anos de experiência em APIs e dados.',
        unverified: []
      });
      expect(draft.experiences[0]).toEqual({
        company: 'Acme Tech',
        role: 'Engenheiro de Software',
        location: '',
        startDate: 'Jan 2021',
        endDate: '',
        isCurrent: true,
        bullets: [
          {
            content: 'Reduziu o tempo de resposta em 40% com Redis.',
            unverified: [],
            elsewhere: []
          },
          { content: 'Atende 2.500 clientes com APIs em Node.js.', unverified: [], elsewhere: [] }
        ],
        unverified: []
      });
      expect(draft.projects[0]).toMatchObject({
        name: 'Rotas',
        url: '',
        repoUrl: 'https://github.com/brunolc/rotas',
        techStack: ['Python', 'PostgreSQL']
      });
      expect(draft.educations[0]).toMatchObject({ institution: 'UFPE', degree: 'Bacharelado' });
      expect(draft).toMatchObject({ unusedLinks: [], leftOut: [] });
      expect(await profileOf()).toEqual(before);
    });

    it('gives the AI no contact, name or document', async () => {
      await draftOf();
      const [text] = vi.mocked(ctx.ai.importProfile).mock.calls[0]!;
      expect(text).toContain('Reduziu o tempo de resposta em 40%');
      expect(text).not.toMatch(
        /bruno|castro|exemplo\.com|98765|123\.456|51020|Recife|github\.com/i
      );
    });

    it('hides the name the profile already has, wherever the CV puts it', async () => {
      await save({ basics: { fullName: 'Carla Dias' } });
      await draftOf(`${CV_TEXT}\nIndicada por carla dias em 2020.`);
      const [text] = vi.mocked(ctx.ai.importProfile).mock.calls[0]!;
      expect(text).not.toMatch(/carla/i);
      expect(text).toContain('Indicada por [NAME');
    });

    it('returns the addresses no item uses', async () => {
      const { projects, unusedLinks } = await draftOf(
        CV_TEXT.replace('brunolc/rotas)', '$& | https://rotas.dev | https://rotas.dev/video')
      );
      expect(projects[0]!.url).toBe('https://rotas.dev');
      expect(unusedLinks).toEqual(['https://rotas.dev/video']);
    });

    it('explains a text that is too short, too long, or not a CV', async () => {
      const short = await post('/draft', { text: 'Bruno' });
      expect(short.statusCode).toBe(400);
      expect(short.body).toContain('muito curto');
      const long = await post('/draft', { text: 'a'.repeat(MAX_CV_TEXT_LENGTH + 1) });
      expect(long.statusCode).toBe(400);
      expect((await post('/draft', {})).statusCode).toBe(400);
      expect(ctx.ai.importProfile).not.toHaveBeenCalled();

      const other = await post('/draft', { text: 'Receita de bolo: misture tudo. '.repeat(5) });
      expect(other.statusCode).toBe(422);
      expect(other.json()).toMatchObject({ code: 'NOT_A_CV' });
    });

    it('stops the AI when the person cancels', async () => {
      let stopped: () => void;
      const aborted = new Promise<void>((resolve) => (stopped = resolve));
      const leave = new AbortController();
      vi.mocked(ctx.ai.importProfile).mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            requestSignal.getStore()!.addEventListener('abort', () => {
              stopped();
              reject(new Error('aborted'));
            });
            leave.abort();
          })
      );
      const address = await ctx.server.listen({ port: 0, host: '127.0.0.1' });
      const asked = fetch(`${address}/api/profile/import/draft`, {
        method: 'POST',
        headers: { ...ctx.app.headers, 'content-type': 'application/json' },
        body: JSON.stringify({ text: CV_TEXT }),
        signal: leave.signal
      });
      await expect(asked).rejects.toThrow();
      await aborted;
    });
  });

  describe('save', () => {
    it('adds everything to an empty profile, in the order of the CV', async () => {
      const saved = await save(accept(await draftOf()));
      expect(saved).toEqual(await profileOf());
      expect(saved.basics).toMatchObject({
        fullName: 'Bruno Lima Castro',
        phone: '(81) 98765-4321'
      });
      expect(saved.experiences.map(({ company }) => company)).toEqual([
        'Acme Tech',
        'Beta Sistemas'
      ]);
      expect(saved.experiences[0]!.bullets.map(({ content }) => content)).toEqual([
        'Reduziu o tempo de resposta em 40% com Redis.',
        'Atende 2.500 clientes com APIs em Node.js.'
      ]);
      expect(saved.skillCategories.map(({ name, skills }) => [name, skills])).toEqual([
        ['Backend', ['Node.js', 'Python']],
        ['Dados', ['PostgreSQL', 'Redis']]
      ]);
      expect(saved.languages.map(({ name }) => name)).toEqual(['Inglês', 'Espanhol']);
      expect(saved.certifications[0]).toMatchObject({ issuer: 'Amazon', issueDate: '2022' });
    });

    it('changes nothing when the same import is saved again, even at the same time', async () => {
      const input = accept(await draftOf());
      const [first, second] = await Promise.all([save(input), save(input)]);
      expect(second.experiences).toEqual(first.experiences);
      const third = await save(input);
      expect(third).toEqual(first);
    });

    it('keeps what the profile has, and adds only what it lacks', async () => {
      const job = {
        company: 'ACME TECH',
        role: 'Engenheiro de software',
        startDate: '01/2021',
        isCurrent: true
      };
      const before = await save({
        basics: { fullName: 'Bruno Castro', headline: 'Meu título' },
        experiences: [{ ...job, location: 'Remoto', bullets: ['Meu texto.'] }],
        skillCategories: [{ name: 'backend', skills: ['NodeJS'] }],
        languages: [{ name: 'Inglês', proficiency: 'Fluente' }]
      });
      const after = await save({
        ...accept(await draftOf()),
        replaceBasics: ['headline']
      });
      expect(after.basics).toMatchObject({
        fullName: 'Bruno Castro',
        headline: 'Engenheiro de Software',
        email: 'bruno@exemplo.com'
      });
      expect(after.experiences).toHaveLength(2);
      expect(after.experiences[0]).toMatchObject({
        id: before.experiences[0]!.id,
        company: 'ACME TECH',
        location: 'Remoto',
        startDate: '01/2021'
      });
      expect(after.experiences[0]!.bullets.map(({ content }) => content)).toEqual([
        'Meu texto.',
        'Reduziu o tempo de resposta em 40% com Redis.',
        'Atende 2.500 clientes com APIs em Node.js.'
      ]);
      expect(after.skillCategories[0]).toMatchObject({
        name: 'backend',
        skills: ['NodeJS', 'Python']
      });
      expect(after.languages.map(({ name, proficiency }) => [name, proficiency])).toEqual([
        ['Inglês', 'Fluente'],
        ['Espanhol', 'Básico']
      ]);
    });

    it('never empties a field, even when asked to replace it', async () => {
      await save({ basics: { fullName: 'Bruno Castro', phone: '11 98765-4321' } });
      const { basics } = await save({
        basics: { phone: '', summary: '' },
        replaceBasics: ['phone', 'summary']
      });
      expect(basics).toMatchObject({ fullName: 'Bruno Castro', phone: '11 98765-4321' });
    });

    it('saves nothing when one item is incomplete', async () => {
      const before = await profileOf();
      const res = await post('', {
        languages: [{ name: 'Inglês', proficiency: 'Avançado' }],
        experiences: [{ company: 'Acme', role: 'Dev', startDate: '' }]
      });
      expect(res.statusCode).toBe(400);
      expect(res.body).toContain('incompletos');
      expect(await profileOf()).toEqual(before);
    });

    it("fills only the caller's profile, and compares with it alone", async () => {
      const input = accept(await draftOf());
      const mine = await save(input);
      const bruno = await ctx.signInAs('bruno@exemplo.com');
      const theirs = await profileOf(bruno);
      expect(theirs.experiences).toEqual([]);
      const imported = await save(input, bruno);
      expect(imported.experiences).toHaveLength(mine.experiences.length);
      expect(imported.experiences[0]!.id).not.toBe(mine.experiences[0]!.id);
      expect(await profileOf()).toEqual(mine);
    });
  });

  it.each([
    ['a failure of the app', (text: string) => new Error(`Unexpected token in ${text}`)],
    [
      'a refusal of the provider',
      (text: string) => new AiProviderError('auth', 401, new Error(`Refused: ${text}`))
    ],
    [
      'an answer in the wrong shape',
      (text: string) =>
        Object.assign(new InvalidAiResponseError(text), { issues: [{ received: text }] })
    ]
  ])('explains %s without repeating the CV', async (_case, failure) => {
    const lines: string[] = [];
    const logged = await createTestApp({
      logger: privateLogger({ write: (line) => void lines.push(line) })
    });
    try {
      // The errors of a parser, a database or a provider can quote what they were given.
      vi.mocked(logged.ai.importProfile).mockImplementationOnce(async (text) => {
        throw failure(`${text}\n${CV_TEXT}`);
      });
      const res = await logged.app.inject({
        method: 'POST',
        url: '/api/profile/import/draft',
        payload: { text: CV_TEXT }
      });
      expect(res.statusCode).toBe(500);
      const logs = lines.join('');
      expect(logs).toContain('Request failed');
      for (const written of [res.body, logs]) {
        expect(written).not.toMatch(/Acme|Bruno|bruno|98765|123\.456|Engenheiro|Redis/);
      }
    } finally {
      await logged.cleanup();
    }
  });
});
