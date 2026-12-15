// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import {
  DEFAULT_RESUME_SECTION_ORDER,
  type ApplicationDetail,
  type FullProfile,
  type SettingsResponse,
  type TailoringPlan
} from '@contrate-me/shared';
import ApplicationWorkspacePage from '../pages/ApplicationWorkspacePage.svelte';
import { api } from '../lib/api/index.js';
import { appState } from '../lib/app-state.svelte.js';
import { buildPreviewHighlights } from '../features/applications/preview/preview-highlights.js';
import {
  PREVIEW_HIDDEN_STORAGE_KEY,
  readPreviewHidden,
  writePreviewHidden
} from '../features/applications/preview/preview-storage.js';

function createProfile(): FullProfile {
  return {
    basics: {
      id: 'default-profile',
      fullName: 'Lucas Andrade',
      headline: 'Engenheiro de Software',
      email: 'lucas@example.com',
      phone: '+55 11 99999-1234',
      location: 'Curitiba, PR',
      linkedinUrl: 'https://linkedin.com/in/lucas',
      githubUrl: 'https://github.com/lucas',
      portfolioUrl: '',
      summary: 'Engenheiro com experiência em sistemas web.',
      updatedAt: '2026-01-01T00:00:00.000Z'
    },
    experiences: [
      {
        id: 'exp-1',
        profileId: 'default-profile',
        company: 'Banco Horizonte',
        role: 'Engenheiro Backend',
        location: 'Remoto',
        startDate: '2022-01',
        endDate: '',
        isCurrent: true,
        sortOrder: 0,
        bullets: [
          {
            id: 'b-1',
            experienceId: 'exp-1',
            content: 'Desenvolveu APIs REST em Node.js.',
            sortOrder: 0
          },
          {
            id: 'b-2',
            experienceId: 'exp-1',
            content: 'Manteve pipelines de CI/CD.',
            sortOrder: 1
          }
        ]
      }
    ],
    projects: [],
    educations: [
      {
        id: 'edu-1',
        profileId: 'default-profile',
        institution: 'UFPR',
        degree: 'Bacharelado',
        fieldOfStudy: 'Ciência da Computação',
        startDate: '2017',
        endDate: '2021',
        sortOrder: 0
      }
    ],
    skillCategories: [
      {
        id: 'sk-1',
        profileId: 'default-profile',
        name: 'Backend',
        skills: ['Node.js', 'TypeScript', 'PostgreSQL'],
        sortOrder: 0
      }
    ],
    certifications: [],
    languages: [
      {
        id: 'lang-1',
        profileId: 'default-profile',
        name: 'Inglês',
        proficiency: 'Avançado',
        sortOrder: 0
      }
    ]
  };
}

function createPlan(): TailoringPlan {
  return {
    matchScore: 86,
    strengths: [],
    gaps: [],
    strategySummary: 'Destacar experiência com Node.js e TypeScript.',
    headline: {
      included: true,
      original: 'Engenheiro de Software',
      proposed: 'Engenheiro Backend | Node.js · TypeScript',
      reason: 'Alinha o título com a vaga',
      decision: 'approved',
      finalText: 'Engenheiro Backend | Node.js · TypeScript'
    },
    summary: {
      included: true,
      original: 'Engenheiro com experiência em sistemas web.',
      proposed: 'Engenheiro backend focado em APIs escaláveis em Node.js.',
      reason: 'Reforça foco em backend',
      decision: 'approved',
      finalText: 'Engenheiro backend focado em APIs escaláveis em Node.js.'
    },
    experiences: [
      {
        id: 'exp-1',
        company: 'Banco Horizonte',
        role: 'Engenheiro Backend',
        period: '2022-01 – Atual',
        included: true,
        reason: '',
        bullets: [
          {
            id: 'b-1',
            original: 'Desenvolveu APIs REST em Node.js.',
            proposed: 'Arquitetou APIs REST de alta escala em Node.js e TypeScript.',
            reason: 'Destaca escala e stack da vaga',
            included: true,
            decision: 'approved',
            finalText: 'Arquitetou APIs REST de alta escala em Node.js e TypeScript.'
          },
          {
            id: 'b-2',
            original: 'Manteve pipelines de CI/CD.',
            proposed: 'Manteve pipelines de CI/CD.',
            reason: '',
            included: true,
            decision: 'approved',
            finalText: 'Manteve pipelines de CI/CD.'
          }
        ]
      }
    ],
    projects: [],
    skillCategories: [
      {
        id: 'sk-1',
        name: 'Backend',
        originalSkills: ['Node.js', 'TypeScript', 'PostgreSQL'],
        proposedSkills: ['TypeScript', 'Node.js'],
        included: true,
        reason: 'Prioriza stack da vaga'
      }
    ],
    selectedEducationIds: ['edu-1'],
    selectedCertificationIds: [],
    selectedLanguageIds: ['lang-1'],
    refinementHistory: []
  };
}

function createApplication(overrides: Partial<ApplicationDetail> = {}): ApplicationDetail {
  return {
    id: 'app-1',
    jobUrl: null,
    jobTitle: 'Engenheiro Backend Sênior',
    companyName: 'TechNova',
    matchScore: 86,
    pageCount: 1,
    densityPreset: 'normal',
    modelUsed: 'deepseek-flash',
    reasoningUsed: 'off',
    status: 'reviewing',
    hasPdf: false,
    hasDocx: false,
    pdfExportError: null,
    docxMatchesPlan: null,
    pdfMatchesPlan: null,
    tracking: {
      submittedAt: null,
      respondedAt: null,
      interviewAt: null,
      offerAt: null,
      outcome: null,
      outcomeAt: null
    },
    rawJobText: 'Vaga para engenheiro backend Node.js.',
    jobAnalysis: {
      title: 'Engenheiro Backend Sênior',
      company: 'TechNova',
      location: 'Remoto',
      seniority: 'Sênior',
      summary: 'Desenvolvimento de APIs em Node.js.',
      mustHaveRequirements: [{ text: 'Node.js' }],
      niceToHaveRequirements: [],
      eligibility: [],
      keywords: ['Node.js', 'TypeScript'],
      technologies: ['Node.js', 'TypeScript'],
      responsibilities: []
    },
    fitAssessment: null,
    tailoringPlan: createPlan(),
    tailoredData: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides
  };
}

function createSettings(): SettingsResponse {
  return {
    defaultModel: 'deepseek-flash',
    defaultReasoning: 'off',
    defaultSectionOrder: [...DEFAULT_RESUME_SECTION_ORDER],
    targetPages: 1,
    hasApiKey: true,
    apiKeySource: 'env',
    maskedApiKey: 'sk-***',
    deepseekBaseUrl: 'https://api.deepseek.com'
  };
}

function stubMatchMedia(matchesDesktop: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mq = {
    matches: matchesDesktop,
    media: '(min-width: 1280px)',
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.delete(listener);
    },
    dispatchChange(next: boolean) {
      mq.matches = next;
      for (const listener of listeners) {
        listener({ matches: next } as MediaQueryListEvent);
      }
    }
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => mq)
  );
  return mq;
}

let mounted: ReturnType<typeof mount> | null = null;

async function flushUi() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await tick();
  }
  flushSync();
}

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
});

afterEach(() => {
  if (mounted) unmount(mounted);
  mounted = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('preview-storage', () => {
  it('defaults to visible, persists toggle state, and ignores storage errors', () => {
    expect(readPreviewHidden()).toBe(false);

    writePreviewHidden(true);
    expect(window.localStorage.getItem(PREVIEW_HIDDEN_STORAGE_KEY)).toBe('true');
    expect(readPreviewHidden()).toBe(true);

    writePreviewHidden(false);
    expect(readPreviewHidden()).toBe(false);

    const brokenStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      }
    };
    expect(readPreviewHidden(brokenStorage)).toBe(false);
    expect(() => writePreviewHidden(true, brokenStorage)).not.toThrow();
  });
});

describe('buildPreviewHighlights', () => {
  it('marks AI proposals and user edits, and clears highlights when reverted to original', () => {
    const profile = createProfile();
    const plan = createPlan();

    const initial = buildPreviewHighlights(profile, plan);
    expect(initial.headline?.kind).toBe('ai');
    expect(initial.summary?.kind).toBe('ai');
    expect(initial.experienceBullets.get('exp-1')).toEqual([
      expect.objectContaining({ kind: 'ai', targetId: 'review-item-b-1', tab: 'review' }),
      null
    ]);
    expect(initial.skillCategories.get('sk-1')).toMatchObject({
      kind: 'ai',
      targetId: 'review-item-sk-1',
      tab: 'review'
    });

    plan.experiences[0].bullets[0].decision = 'original';
    plan.experiences[0].bullets[0].finalText = plan.experiences[0].bullets[0].original;
    plan.summary.decision = 'edited';
    plan.summary.finalText = 'Resumo reescrito manualmente pelo candidato.';

    const updated = buildPreviewHighlights(profile, plan);
    expect(updated.experienceBullets.get('exp-1')?.[0]).toBeNull();
    expect(updated.summary?.kind).toBe('edited');
  });

  it('highlights name and contact edits separately and ignores legacy headline edits', () => {
    const profile = createProfile();
    const plan = createPlan();

    plan.resumeEdits = { basics: { headline: 'Título legado' } };
    const headlineOnly = buildPreviewHighlights(profile, plan);
    expect(headlineOnly.basicsName).toBeNull();
    expect(headlineOnly.basicsContact).toBeNull();

    plan.resumeEdits = { basics: { email: 'outro-email@exemplo.com' } };
    const contactOnly = buildPreviewHighlights(profile, plan);
    expect(contactOnly.basicsName).toBeNull();
    expect(contactOnly.basicsContact).toMatchObject({
      kind: 'edited',
      targetId: 'resume-details-title',
      tab: 'details'
    });

    plan.resumeEdits = { basics: { fullName: 'Outro Nome Completo' } };
    const nameOnly = buildPreviewHighlights(profile, plan);
    expect(nameOnly.basicsName).toMatchObject({ kind: 'edited', tab: 'details' });
    expect(nameOnly.basicsContact).toBeNull();
    expect(nameOnly.count).toBe(contactOnly.count);
  });
});

describe('ApplicationWorkspacePage live résumé preview', () => {
  async function mountWorkspace(appOverrides: Partial<ApplicationDetail> = {}, desktop = true) {
    stubMatchMedia(desktop);
    const profile = createProfile();
    const settings = createSettings();
    const application = createApplication(appOverrides);

    vi.spyOn(api, 'getProfile').mockResolvedValue(profile);
    vi.spyOn(api, 'getSettings').mockResolvedValue(settings);
    vi.spyOn(api, 'getApplication').mockResolvedValue(application);

    appState.setProfile(profile);
    appState.setSettings(settings);

    const target = document.createElement('div');
    document.body.append(target);
    mounted = mount(ApplicationWorkspacePage, {
      target,
      props: { applicationId: application.id }
    });
    await flushUi();
    return { target, profile, application };
  }

  it('updates live when a review change is undone and re-accepted, and jumps on highlight click', async () => {
    const { target } = await mountWorkspace();

    const preview = () => target.querySelector('article[aria-label="Documento do currículo"]')!;
    expect(preview()).toBeTruthy();

    // Initially shows the AI-proposed bullet with an AI highlight.
    expect(preview().textContent).toContain(
      'Arquitetou APIs REST de alta escala em Node.js e TypeScript.'
    );
    const bulletHighlight = preview().querySelector<HTMLElement>(
      '[data-preview-target="review-item-b-1"]'
    );
    expect(bulletHighlight).toBeTruthy();
    expect(bulletHighlight!.dataset.previewChange).toBe('ai');
    // Keyboard-focusable button whose accessible name keeps the bullet text.
    expect(bulletHighlight!.getAttribute('role')).toBe('button');
    expect(bulletHighlight!.tabIndex).toBe(0);
    expect(bulletHighlight!.hasAttribute('aria-label')).toBe(false);
    expect(bulletHighlight!.querySelector('.sr-only')?.textContent).toContain(
      'clique para revisar'
    );

    // Clicking the highlighted bullet scrolls the content column to the review item and flashes it.
    const bulletRow = document.getElementById('review-item-b-1')!;
    const scrollSpy = vi.spyOn(bulletRow, 'scrollIntoView');
    bulletHighlight!.click();
    await flushUi();
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(bulletRow.classList.contains('review-flash')).toBe(true);

    // Enter and Space activate it too; other keys do not.
    for (const key of ['Enter', ' ', 'a']) {
      bulletHighlight!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await flushUi();
    }
    expect(scrollSpy).toHaveBeenCalledTimes(3);

    // Undo the AI change in InteractiveReviewStep by choosing "Original".
    const originalBtn = [...bulletRow.querySelectorAll('button')].find((btn) =>
      /Original/.test(btn.textContent ?? '')
    )!;
    originalBtn.click();
    await flushUi();

    expect(preview().textContent).toContain('Desenvolveu APIs REST em Node.js.');
    expect(preview().textContent).not.toContain(
      'Arquitetou APIs REST de alta escala em Node.js e TypeScript.'
    );
    expect(preview().querySelector('[data-preview-target="review-item-b-1"]')).toBeNull();

    // Re-accept the AI suggestion by choosing "Sugestão".
    const suggestionBtn = [...bulletRow.querySelectorAll('button')].find((btn) =>
      /Sugestão/.test(btn.textContent ?? '')
    )!;
    suggestionBtn.click();
    await flushUi();

    expect(preview().textContent).toContain(
      'Arquitetou APIs REST de alta escala em Node.js e TypeScript.'
    );
    expect(preview().querySelector('[data-preview-target="review-item-b-1"]')).toBeTruthy();
  });

  it('persists hiding and showing the desktop preview in localStorage without losing unsaved edits', async () => {
    const { target } = await mountWorkspace();

    // On desktop, the header + stepper live in the left content column and the document
    // column sits on the right.
    const layout = target.querySelector('[data-workspace-layout="split"]');
    const previewCol = target.querySelector('[data-workspace-preview-column]');
    const contentCol = target.querySelector('[data-workspace-content-column]');
    expect(layout?.classList.contains('w-full')).toBe(true);
    expect(layout?.firstElementChild).toBe(contentCol);
    expect(layout?.lastElementChild).toBe(previewCol);
    expect(previewCol?.querySelector('article[aria-label="Documento do currículo"]')).toBeTruthy();
    expect(contentCol?.querySelector('header h1')?.textContent).toContain(
      'Engenheiro Backend Sênior'
    );
    expect(contentCol?.querySelector('nav[aria-label="Etapas da candidatura"]')).toBeTruthy();

    // Make an unsaved review change before hiding the preview.
    const bulletRow = document.getElementById('review-item-b-1')!;
    const originalBtn = [...bulletRow.querySelectorAll('button')].find((btn) =>
      /Original/.test(btn.textContent ?? '')
    )!;
    originalBtn.click();
    await flushUi();

    const hideBtn = target.querySelector<HTMLButtonElement>(
      'button[aria-label="Ocultar prévia do currículo"]'
    )!;
    hideBtn.click();
    await flushUi();

    expect(target.querySelector('article[aria-label="Documento do currículo"]')).toBeNull();
    expect(window.localStorage.getItem(PREVIEW_HIDDEN_STORAGE_KEY)).toBe('true');

    // Hiding collapses the column into the rail, which brings it back.
    expect(target.querySelector('[data-workspace-layout="rail"]')).toBeTruthy();
    const showBtn = target.querySelector<HTMLButtonElement>(
      '[data-workspace-preview-rail][aria-label="Mostrar prévia do currículo"]'
    )!;
    expect(showBtn).toBeTruthy();
    showBtn.click();
    await flushUi();

    const restoredPreview = target.querySelector('article[aria-label="Documento do currículo"]')!;
    expect(restoredPreview).toBeTruthy();
    expect(restoredPreview.textContent).toContain('Desenvolveu APIs REST em Node.js.');
    expect(window.localStorage.getItem(PREVIEW_HIDDEN_STORAGE_KEY)).toBe('false');
  });

  it('expands the preview on Revisão and Word & PDF and keeps it as a rail on Vaga/Diagnóstico', async () => {
    const { target } = await mountWorkspace({
      status: 'generated',
      hasDocx: true,
      hasPdf: true,
      pdfExportError: null,
      pageCount: 1
    });

    // Generated applications open on the Word & PDF step with exactly one PDF iframe.
    const iframes = target.querySelectorAll('iframe[title="Prévia do currículo em PDF"]');
    expect(iframes).toHaveLength(1);

    expect(target.querySelector('[data-workspace-layout="split"]')).toBeTruthy();

    const stepButton = (label: RegExp) =>
      [...target.querySelectorAll<HTMLButtonElement>('nav button')].find((btn) =>
        label.test(btn.getAttribute('aria-label') ?? '')
      )!;

    // Vaga and Diagnóstico collapse the column into a slim rail: it stays in place, so the
    // preview never pops in from nowhere when the review starts.
    for (const label of [/Etapa 1: Vaga/, /Etapa 2: Diagnóstico/]) {
      stepButton(label).click();
      await flushUi();
      expect(target.querySelector('[data-workspace-layout="rail"]')).toBeTruthy();
      expect(
        target.querySelector('[data-workspace-preview-column]')?.getAttribute('data-state')
      ).toBe('rail');
      expect(document.querySelector('article[aria-label="Documento do currículo"]')).toBeNull();
    }

    // On desktop the rail replaces the header link and opens the untouched profile in a Sheet.
    expect(
      [...target.querySelectorAll('header button')].some((btn) =>
        /Ver currículo/.test(btn.textContent ?? '')
      )
    ).toBe(false);
    const toggleBtn = target.querySelector<HTMLButtonElement>(
      '[data-workspace-preview-rail][aria-label="Ver currículo"]'
    )!;
    expect(toggleBtn).toBeTruthy();
    toggleBtn.click();
    await flushUi();

    const sheet = document.querySelector('[data-slot="sheet-content"][data-side="right"]')!;
    const preview = sheet.querySelector('article[aria-label="Documento do currículo"]')!;
    expect(preview.textContent).toContain('Desenvolveu APIs REST em Node.js.');
    expect(preview.querySelector('[data-preview-change]')).toBeNull();

    // Moving to a docked step closes the Sheet and expands the column again.
    stepButton(/Etapa 4: Word/).click();
    await flushUi();
    expect(document.querySelector('[data-slot="sheet-content"]')).toBeNull();
    expect(target.querySelector('[data-workspace-layout="split"]')).toBeTruthy();
    expect(target.querySelectorAll('iframe[title="Prévia do currículo em PDF"]')).toHaveLength(1);
  });

  it('falls back to HTML preview with a note on Word & PDF when pdfExportError is set', async () => {
    const { target } = await mountWorkspace({
      status: 'generated',
      hasDocx: true,
      hasPdf: true,
      pdfExportError: 'LibreOffice indisponível.'
    });

    expect(target.querySelector('iframe[title="Prévia do currículo em PDF"]')).toBeNull();
    expect(target.querySelector('article[aria-label="Documento do currículo"]')).toBeTruthy();
    expect(target.textContent).toContain('Exibindo prévia aproximada em HTML');
  });

  it('collapses the preview into a "Ver currículo" toggle that opens a right Sheet below 1280px', async () => {
    const { target } = await mountWorkspace({}, false);

    expect(document.querySelector('article[aria-label="Documento do currículo"]')).toBeNull();
    const toggleBtn = [...target.querySelectorAll('button')].find((btn) =>
      /Ver currículo/.test(btn.textContent ?? '')
    );
    expect(toggleBtn).toBeTruthy();

    toggleBtn!.click();
    await flushUi();

    const sheet = document.querySelector('[data-slot="sheet-content"][data-side="right"]');
    expect(sheet).toBeTruthy();
    expect(sheet!.querySelector('article[aria-label="Documento do currículo"]')).toBeTruthy();
  });
});
