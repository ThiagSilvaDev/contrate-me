import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../lib/api/index.js';
import {
  INSTRUCTION_SKILL_SELECTION_LIMIT_MESSAGE,
  defaultInstructionSkillSelection,
  selectedInstructionSkillIds,
  toggleInstructionSkillSelection
} from '../features/applications/job/instruction-skill-selection.js';

const skill = (id: string, enabled: boolean) => ({ id, enabled });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('new application skill selection', () => {
  it('uses the same pt-BR limit message as the API', () => {
    expect(INSTRUCTION_SKILL_SELECTION_LIMIT_MESSAGE).toBe(
      'Escolha no máximo 3 skills por candidatura.'
    );
  });

  it('pre-selects the active skills in list order, capped at 3', () => {
    expect(defaultInstructionSkillSelection([])).toEqual([]);
    expect(
      defaultInstructionSkillSelection([skill('a', false), skill('b', true), skill('c', true)])
    ).toEqual(['b', 'c']);
    expect(
      defaultInstructionSkillSelection([
        skill('a', true),
        skill('b', true),
        skill('c', false),
        skill('d', true),
        skill('e', true)
      ])
    ).toEqual(['a', 'b', 'd']);
  });

  it('checks and unchecks skills', () => {
    expect(toggleInstructionSkillSelection([], 'a', true)).toEqual({
      selected: ['a'],
      blocked: false
    });
    expect(toggleInstructionSkillSelection(['a', 'b'], 'a', false)).toEqual({
      selected: ['b'],
      blocked: false
    });
    expect(toggleInstructionSkillSelection(['a'], 'a', true)).toEqual({
      selected: ['a'],
      blocked: false
    });
  });

  it('blocks a 4th skill and keeps the current choice', () => {
    expect(toggleInstructionSkillSelection(['a', 'b', 'c'], 'd', true)).toEqual({
      selected: ['a', 'b', 'c'],
      blocked: true
    });
    // Unchecking stays allowed at the limit.
    expect(toggleInstructionSkillSelection(['a', 'b', 'c'], 'b', false)).toEqual({
      selected: ['a', 'c'],
      blocked: false
    });
  });

  it('sends the chosen ids in list order and drops ids that are gone', () => {
    const skills = [skill('a', true), skill('b', false), skill('c', true)];
    expect(selectedInstructionSkillIds(skills, ['c', 'b', 'removed'])).toEqual(['b', 'c']);
    expect(selectedInstructionSkillIds(skills, [])).toEqual([]);
  });

  it('posts exactly the chosen instructionSkillIds when creating the application', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'app-1' })));
    vi.stubGlobal('fetch', fetchMock);

    await api.createApplication({
      rawJobText: 'Vaga de desenvolvedor',
      model: 'deepseek-flash',
      reasoning: 'off',
      instructionSkillIds: ['b', 'c']
    });
    await api.createApplication({ jobUrl: 'https://empresa.com/vaga', instructionSkillIds: [] });

    const bodies = fetchMock.mock.calls.map((call) => {
      const [url, init] = call as unknown as [string, RequestInit];
      expect(url).toBe('/api/applications');
      expect(init.method).toBe('POST');
      return JSON.parse(String(init.body)) as Record<string, unknown>;
    });
    expect(bodies[0]).toEqual({
      rawJobText: 'Vaga de desenvolvedor',
      model: 'deepseek-flash',
      reasoning: 'off',
      instructionSkillIds: ['b', 'c']
    });
    expect(bodies[1]).toEqual({ jobUrl: 'https://empresa.com/vaga', instructionSkillIds: [] });
  });
});
