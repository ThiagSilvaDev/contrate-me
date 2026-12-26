import {
  buildResumeDataFromPlan,
  buildResumeDataFromProfile,
  estimateResumePages,
  type ApplicationDetail,
  type FullProfile,
  type ResumeSectionKey,
  type TailoredResumeData
} from '@vitfolio/shared';
import { documentsStale, plural } from '../state/chat-model.js';

/** Above this the export check asks the user to look at the length. */
const MAX_PAGES = 2;

/** What the preview and the export check show of an application's résumé. */
export function resumeView(
  application: ApplicationDetail | null,
  profile: FullProfile,
  defaultSectionOrder: ResumeSectionKey[]
): { data: TailoredResumeData; sectionOrder: ResumeSectionKey[] } {
  const plan = application?.tailoringPlan;
  return {
    data: plan ? buildResumeDataFromPlan(profile, plan) : buildResumeDataFromProfile(profile),
    sectionOrder: plan?.sectionOrder?.length ? plan.sectionOrder : defaultSectionOrder
  };
}

/** Pages of the résumé as it is now: the PDF's own count, or an estimate while there is none. */
export function resumePages(application: ApplicationDetail, profile: FullProfile): number | null {
  if (application.pageCount && !documentsStale(application)) return application.pageCount;
  if (!application.tailoringPlan) return null;
  const data = buildResumeDataFromPlan(profile, application.tailoringPlan);
  return estimateResumePages(data, application.densityPreset) || null;
}

export type ExportCheckId =
  | 'contact'
  | 'pages'
  | 'missing'
  | 'partial'
  | 'requirements'
  | 'eligibility'
  | 'files';

export interface ExportCheckItem {
  id: ExportCheckId;
  level: 'ok' | 'attention';
  title: string;
  detail?: string;
}

/**
 * What is worth a look before exporting, the points that need attention first.
 * Nothing here blocks the export.
 */
export function exportCheck(
  application: ApplicationDetail,
  profile: FullProfile,
  defaultSectionOrder: ResumeSectionKey[]
): ExportCheckItem[] {
  const { data } = resumeView(application, profile, defaultSectionOrder);
  const items: ExportCheckItem[] = [];
  const add = (id: ExportCheckId, level: ExportCheckItem['level'], title: string, detail = '') =>
    items.push({ id, level, title, ...(detail ? { detail } : {}) });

  const missingContacts = [
    data.basics.email.trim() ? '' : 'e-mail',
    data.basics.phone.trim() ? '' : 'telefone'
  ].filter(Boolean);
  if (missingContacts.length) {
    add(
      'contact',
      'attention',
      `${missingContacts.length === 1 ? 'Falta' : 'Faltam'} ${missingContacts.join(' e ')} no currículo`,
      'Preencha no Perfil mestre para o recrutador conseguir falar com você.'
    );
  } else {
    add('contact', 'ok', 'E-mail e telefone preenchidos');
  }

  const pages = estimateResumePages(data, application.densityPreset);
  if (pages > 0) {
    const tooLong = pages > MAX_PAGES;
    add(
      'pages',
      tooLong ? 'attention' : 'ok',
      `Cerca de ${plural(pages, 'página', 'páginas')}`,
      tooLong ? `O ideal é ter até ${MAX_PAGES} páginas. Peça um ajuste para encurtar.` : ''
    );
  }

  const required = (application.fitAssessment?.requirements ?? []).filter(
    ({ priority }) => priority === 'required'
  );
  const namesOf = (status: 'missing' | 'partial') =>
    required.filter((requirement) => requirement.status === status).map(({ text }) => text);
  const missing = namesOf('missing');
  const partial = namesOf('partial');
  if (missing.length) {
    add(
      'missing',
      'attention',
      `${plural(missing.length, 'requisito obrigatório', 'requisitos obrigatórios')} sem evidência`,
      missing.join(', ')
    );
  }
  if (partial.length) {
    add(
      'partial',
      'attention',
      `${plural(partial.length, 'requisito obrigatório', 'requisitos obrigatórios')} com evidência parcial`,
      partial.join(', ')
    );
  }
  if (required.length && !missing.length && !partial.length) {
    add('requirements', 'ok', 'Requisitos obrigatórios comprovados');
  }

  const eligibility = application.jobAnalysis?.eligibility ?? [];
  if (eligibility.length) {
    add(
      'eligibility',
      'attention',
      `${plural(eligibility.length, 'condição', 'condições')} da vaga para confirmar`,
      eligibility.join(' · ')
    );
  }

  const { hasDocx, hasPdf } = application;
  if ((hasDocx || hasPdf) && !documentsStale(application)) {
    if (hasDocx && hasPdf) {
      add(
        'files',
        'ok',
        'Os arquivos atuais já correspondem ao currículo',
        'Gerar de novo substitui os dois.'
      );
    } else {
      add(
        'files',
        'ok',
        `O ${hasDocx ? 'Word' : 'PDF'} atual já corresponde ao currículo`,
        'Gerar de novo substitui esse arquivo e cria o que falta.'
      );
    }
  }

  return [
    ...items.filter(({ level }) => level === 'attention'),
    ...items.filter(({ level }) => level === 'ok')
  ];
}
