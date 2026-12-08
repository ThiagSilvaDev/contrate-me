import type { DeepSeekModel } from '@contrate-me/shared';
import type { ExtensionConfig } from './config.js';

export interface DuplicateMatch {
  id: string;
  jobTitle: string;
  companyName: string;
  createdAt: string;
}

export type ExtensionRequest =
  | {
      type: 'CHECK_STATUS';
      jobUrl?: string;
    }
  | {
      type: 'SUBMIT_APPLICATION';
      jobUrl: string;
      rawJobText: string;
      model?: DeepSeekModel;
    }
  | {
      type: 'OPEN_APPLICATION';
      applicationId: string;
    }
  | {
      type: 'SAVE_CONFIG';
      config: ExtensionConfig;
    };

export type CheckStatusResponse =
  | {
      ok: true;
      config: ExtensionConfig;
      apiOnline: boolean;
      duplicate: DuplicateMatch | null;
    }
  | {
      ok: false;
      error: string;
    };

export type SubmitApplicationResponse =
  | {
      ok: true;
      id: string;
      applicationUrl: string;
    }
  | {
      ok: false;
      error: string;
    };

export type SimpleResponse = { ok: true; config?: ExtensionConfig } | { ok: false; error: string };
