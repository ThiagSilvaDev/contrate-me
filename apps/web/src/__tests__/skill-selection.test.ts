import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../lib/api/index.js';
import {
  SKILL_SELECTION_LIMIT_MESSAGE,
  defaultSkillSelection,
  selectedSkillIds,
  toggleSkillSelection
} from '../features/applications/job/skill-selection.js';

const skill = (id: string, enabled: boolean) => ({ id, enabled });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('new application skill selection', () => {
  it('uses the same pt-BR limit message as the API', () => {
    expect(SKILL_SELECTION_LIMIT_MESSAGE).toBe('Escolha no máximo 3 skills por candidatura.');
  });

  it('pre-selects the active skills in list order, capped at 3', () => {
    expect(defaultSkillSelection([])).toEqual([]);
    expect(defaultSkillSelection([skill('a', false), skill('b', true), skill('c', true)])).toEqual([
      'b',
      'c'
    ]);
    expect(
      defaultSkillSelection([
        skill('a', true),
        skill('b', true),
        skill('c', false),
        skill('d', true),
        skill('e', true)
      ])
    ).toEqual(['a', 'b', 'd']);
  });

  it('checks and unchecks skills', () => {
    expect(toggleSkillSelection([], 'a', true)).toEqual({ selected: ['a'], blocked: false });
    expect(toggleSkillSelection(['a', 'b'], 'a', false)).toEqual({
      selected: ['b'],
      blocked: false
    });
    expect(toggleSkillSelection(['a'], 'a', true)).toEqual({ selected: ['a'], blocked: false });
  });

  it('blocks a 4th skill and keeps the current choice', () => {
    expect(toggleSkillSelection(['a', 'b', 'c'], 'd', true)).toEqual({
      selected: ['a', 'b', 'c'],
      blocked: true
    });
    // Unchecking stays allowed at the limit.
    expect(toggleSkillSelection(['a', 'b', 'c'], 'b', false)).toEqual({
      selected: ['a', 'c'],
      blocked: false
    });
  });

  it('sends the chosen ids in list order and drops ids that are gone', () => {
    const skills = [skill('a', true), skill('b', false), skill('c', true)];
    expect(selectedSkillIds(skills, ['c', 'b', 'removed'])).toEqual(['b', 'c']);
    expect(selectedSkillIds(skills, [])).toEqual([]);
  });

  it('posts exactly the chosen skillIds when creating the application', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'app-1' })));
    vi.stubGlobal('fetch', fetchMock);

    await api.createApplication({
      rawJobText: 'Vaga de desenvolvedor',
      model: 'deepseek-chat',
      skillIds: ['b', 'c']
    });
    await api.createApplication({ jobUrl: 'https://empresa.com/vaga', skillIds: [] });

    const bodies = fetchMock.mock.calls.map((call) => {
      const [url, init] = call as unknown as [string, RequestInit];
      expect(url).toBe('/api/applications');
      expect(init.method).toBe('POST');
      return JSON.parse(String(init.body)) as Record<string, unknown>;
    });
    expect(bodies[0]).toEqual({
      rawJobText: 'Vaga de desenvolvedor',
      model: 'deepseek-chat',
      skillIds: ['b', 'c']
    });
    expect(bodies[1]).toEqual({ jobUrl: 'https://empresa.com/vaga', skillIds: [] });
  });
});
