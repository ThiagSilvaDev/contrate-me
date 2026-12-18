import crypto from 'node:crypto';
import {
  buildResumeDataFromPlan,
  estimateResumePages,
  type ApplicationDetail,
  type DensityPreset,
  type GenerateProgressEvent,
  type ResumeSectionKey,
  type TailoredResumeData,
  type TailoringPlan
} from '@contrate-me/shared';
import type { AppConfig } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { HttpError } from '../lib/http-error.js';
import { parseJsonOrNull } from '../lib/json.js';
import type { KeyedMutex } from '../lib/keyed-mutex.js';
import * as applicationRepo from '../repositories/application-repository.js';
import type { ApplicationRow } from '../repositories/application-repository.js';
import { getFullProfile } from '../repositories/profile-repository.js';
import { getDefaultSectionOrder } from '../repositories/settings-repository.js';
import { APPLICATION_NOT_FOUND_MESSAGE, requireApplicationRow } from './application-lookup.js';
import {
  deleteArtifact,
  persistResumeArtifact,
  readArtifact,
  sanitizeFilename,
  sweepOrphanArtifacts,
  type SweepResult
} from './artifact-storage.js';
import { renderResumeDocx } from './documents/docx.js';
import type { PdfExporter } from './documents/pdf-export.js';

export interface GenerateApplicationInput {
  /** Omitted = Normal, switching to Compacto past one page. */
  densityPreset?: DensityPreset;
}

export interface GenerateApplicationResult {
  application: ApplicationDetail;
  finalEvent: GenerateProgressEvent;
}

export interface ResumeDownload {
  fileName: string;
  buffer: Buffer;
}

export interface DocumentServiceDeps {
  db: AppDatabase;
  config: AppConfig;
  /** Without one, documents are Word only and the page count is estimated. */
  pdfExporter?: PdfExporter;
  /** Shared with application deletion, so it never races a generation of the same files. */
  artifactLocks: KeyedMutex<string>;
}

type RenderedDocuments = {
  docx: Buffer;
  pdf: { buffer: Buffer; pageCount: number | null } | null;
};

/** The name a download gets: the company and the job title. */
function downloadFileName(row: ApplicationRow, extension: 'docx' | 'pdf'): string {
  return `${sanitizeFilename(`${row.companyName || 'vaga'}-${row.jobTitle}`)}.${extension}`;
}

/** Renders the approved plan into Word and PDF files and serves them for download. */
export class DocumentService {
  constructor(private readonly deps: DocumentServiceDeps) {}

  async generate(
    id: string,
    input: GenerateApplicationInput,
    onProgress?: (event: GenerateProgressEvent) => void
  ): Promise<GenerateApplicationResult> {
    return this.deps.artifactLocks.run(id, () => this.generateLocked(id, input, onProgress));
  }

  private async generateLocked(
    id: string,
    input: GenerateApplicationInput,
    onProgress?: (event: GenerateProgressEvent) => void
  ): Promise<GenerateApplicationResult> {
    const { db, config } = this.deps;
    const row = await requireApplicationRow(db, id);
    const plan = parseJsonOrNull<TailoringPlan>(row.tailoringPlanJson);
    if (!plan) {
      throw new HttpError(400, 'Aprove um plano de revisão antes de gerar o currículo.');
    }

    const sectionOrder = plan.sectionOrder?.length
      ? plan.sectionOrder
      : await getDefaultSectionOrder(db);
    const tailoredData = buildResumeDataFromPlan(await getFullProfile(db), plan);
    const planHash = applicationRepo.planHash(row.tailoringPlanJson);
    // An explicit layout wins; otherwise Normal, switching to Compacto past one page.
    const fixed = input.densityPreset;
    let densityPreset: DensityPreset = fixed ?? 'normal';
    onProgress?.({ stage: 'preparing', densityPreset, message: 'Preparando a revisão aprovada…' });

    let rendered = await this.renderDocuments(
      tailoredData,
      densityPreset,
      sectionOrder,
      onProgress
    );
    // The real PDF page count decides; without one (no PDF exporter), the estimate does.
    const pages = rendered.pdf?.pageCount ?? estimateResumePages(tailoredData, densityPreset);
    if (!fixed && pages > 1) {
      densityPreset = 'compact';
      onProgress?.({
        stage: 'rendering',
        densityPreset,
        message: 'Passou de 1 página: gerando no layout compacto…'
      });
      rendered = await this.renderDocuments(tailoredData, densityPreset, sectionOrder, onProgress);
    }

    const { docx, pdf } = rendered;
    const exportId = crypto.randomUUID();
    const docxPath = await persistResumeArtifact(config.artifactsDir, exportId, 'docx', docx);
    let pdfPath: string | null = null;
    const pageCount = pdf?.pageCount ?? null;
    const pdfExportError = pdf
      ? null
      : 'O PDF desta revisão ficou indisponível. Você pode baixar o Word ou tentar gerar novamente.';
    if (pdf) {
      try {
        pdfPath = await persistResumeArtifact(config.artifactsDir, exportId, 'pdf', pdf.buffer);
      } catch (error) {
        await deleteArtifact(docxPath);
        throw error;
      }
    }

    let application: ApplicationDetail;
    try {
      const updated = await applicationRepo.updateById(db, id, {
        tailoredDataJson: JSON.stringify(tailoredData),
        docxPath,
        docxPlanHash: planHash,
        pdfExportError,
        ...(pdfPath ? { pdfPath, pdfPlanHash: planHash, pageCount } : {}),
        densityPreset,
        status: 'generated',
        updatedAt: new Date().toISOString()
      });
      if (!updated) throw new HttpError(404, APPLICATION_NOT_FOUND_MESSAGE);
      application = applicationRepo.toDetail(updated);
    } catch (error) {
      await Promise.all([deleteArtifact(docxPath), deleteArtifact(pdfPath)]);
      throw error;
    }

    await Promise.all([deleteArtifact(row.docxPath), pdfPath ? deleteArtifact(row.pdfPath) : null]);
    return {
      application,
      finalEvent: {
        stage: 'completed',
        densityPreset,
        pageCount: pageCount ?? undefined,
        message: pdfPath ? 'Currículo Word e PDF prontos.' : 'Currículo Word pronto.',
        application
      }
    };
  }

  /** Renders the Word file in one layout and converts it to PDF; a failed PDF is null. */
  private async renderDocuments(
    data: TailoredResumeData,
    densityPreset: DensityPreset,
    sectionOrder: ResumeSectionKey[],
    onProgress?: (event: GenerateProgressEvent) => void
  ): Promise<RenderedDocuments> {
    onProgress?.({ stage: 'rendering', densityPreset, message: 'Gerando o documento Word…' });
    const docx = renderResumeDocx(data, densityPreset, sectionOrder);
    const { pdfExporter } = this.deps;
    if (!pdfExporter) return { docx, pdf: null };
    try {
      onProgress?.({ stage: 'compiling', densityPreset, message: 'Exportando a prévia em PDF…' });
      const pdf = await pdfExporter(docx);
      return { docx, pdf: { buffer: pdf.buffer, pageCount: pdf.pageCount } };
    } catch {
      return { docx, pdf: null };
    }
  }

  /**
   * Moves generated files no application points to, such as those a crash left
   * between writing a file and storing its path, into the artifacts trash folder.
   * Meant for startup, when nothing generates. See `sweepOrphanArtifacts` for the safeguards.
   */
  async sweepOrphans(): Promise<SweepResult> {
    const { db, config } = this.deps;
    return sweepOrphanArtifacts(config.artifactsDir, await applicationRepo.listArtifactPaths(db), {
      hasApplications: await applicationRepo.hasAny(db)
    });
  }

  async getDocxDownload(id: string): Promise<ResumeDownload> {
    const row = await requireApplicationRow(this.deps.db, id);
    const buffer = row.docxPath ? await readArtifact(row.docxPath) : null;
    if (!buffer) {
      throw new HttpError(404, 'Documento Word ainda não foi gerado.');
    }
    return { fileName: downloadFileName(row, 'docx'), buffer };
  }

  async getPdfDownload(id: string): Promise<ResumeDownload> {
    const row = await requireApplicationRow(this.deps.db, id);
    if (!row.pdfPath) {
      throw new HttpError(404, 'PDF ainda não foi gerado.');
    }
    const buffer = await readArtifact(row.pdfPath);
    if (!buffer) {
      throw new HttpError(404, 'Arquivo PDF não encontrado em disco.');
    }
    return { fileName: downloadFileName(row, 'pdf'), buffer };
  }
}
