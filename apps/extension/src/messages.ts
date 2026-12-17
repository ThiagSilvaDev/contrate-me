import { MODEL_OPTIONS, REASONING_EFFORTS, type ModelChoice } from '@contrate-me/shared';
import type { ExtensionConfig } from './config.js';

/** Messages between the popup and the background worker. */

export interface DuplicateMatch {
  id: string;
  jobTitle: string;
  companyName: string;
  createdAt: string;
}

export interface CheckStatusRequest {
  type: 'CHECK_STATUS';
  jobUrl?: string;
}

export interface SubmitApplicationRequest {
  type: 'SUBMIT_APPLICATION';
  jobUrl: string;
  rawJobText: string;
  model?: ModelChoice;
}

export interface OpenApplicationRequest {
  type: 'OPEN_APPLICATION';
  applicationId: string;
}

export interface SaveConfigRequest {
  type: 'SAVE_CONFIG';
  config: ExtensionConfig;
}

export type ExtensionRequest =
  | CheckStatusRequest
  | SubmitApplicationRequest
  | OpenApplicationRequest
  | SaveConfigRequest;

export type FailureResponse = { ok: false; error: string };

export type CheckStatusResponse =
  | {
      ok: true;
      config: ExtensionConfig;
      apiOnline: boolean;
      duplicate: DuplicateMatch | null;
    }
  | FailureResponse;

export type SubmitApplicationResponse =
  | {
      ok: true;
      id: string;
      applicationUrl: string;
      /** Set when the application was created but its tab could not be opened. */
      warning?: string;
    }
  | FailureResponse;

export type SimpleResponse = { ok: true; config?: ExtensionConfig } | FailureResponse;

/** The response type of each request type. */
export interface ResponseMap {
  CHECK_STATUS: CheckStatusResponse;
  SUBMIT_APPLICATION: SubmitApplicationResponse;
  OPEN_APPLICATION: SimpleResponse;
  SAVE_CONFIG: SimpleResponse;
}

export type ResponseFor<R extends ExtensionRequest> = ResponseMap[R['type']];

/** Sends a request to the background worker, typed by its `type`. */
export function send<R extends ExtensionRequest>(request: R): Promise<ResponseFor<R>> {
  return chrome.runtime.sendMessage<ResponseFor<R>>(request);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isModelChoice(value: unknown): value is ModelChoice {
  return (
    isRecord(value) &&
    (MODEL_OPTIONS as readonly unknown[]).includes(value.model) &&
    (REASONING_EFFORTS as readonly unknown[]).includes(value.reasoning)
  );
}

/** Validates an incoming message; `null` when it is not a well-formed request. */
export function parseExtensionRequest(raw: unknown): ExtensionRequest | null {
  if (!isRecord(raw)) return null;

  switch (raw.type) {
    case 'CHECK_STATUS':
      if (raw.jobUrl !== undefined && typeof raw.jobUrl !== 'string') return null;
      return { type: 'CHECK_STATUS', jobUrl: raw.jobUrl };
    case 'SUBMIT_APPLICATION': {
      if (typeof raw.jobUrl !== 'string' || typeof raw.rawJobText !== 'string') return null;
      let model: ModelChoice | undefined;
      if (raw.model !== undefined) {
        if (!isModelChoice(raw.model)) return null;
        model = { model: raw.model.model, reasoning: raw.model.reasoning };
      }
      return {
        type: 'SUBMIT_APPLICATION',
        jobUrl: raw.jobUrl,
        rawJobText: raw.rawJobText,
        ...(model ? { model } : {})
      };
    }
    case 'OPEN_APPLICATION':
      if (typeof raw.applicationId !== 'string' || !raw.applicationId) return null;
      return { type: 'OPEN_APPLICATION', applicationId: raw.applicationId };
    case 'SAVE_CONFIG': {
      const config = raw.config;
      if (
        !isRecord(config) ||
        typeof config.apiBaseUrl !== 'string' ||
        typeof config.webBaseUrl !== 'string'
      ) {
        return null;
      }
      return {
        type: 'SAVE_CONFIG',
        config: { apiBaseUrl: config.apiBaseUrl, webBaseUrl: config.webBaseUrl }
      };
    }
    default:
      return null;
  }
}
