import {
  modelProviders,
  type AiProvider,
  type ApplicationSummary,
  type ApplicationTracking,
  type ApplicationTrackingStatus,
  type FullProfile,
  type HealthResponse,
  type ModelOption,
  type SettingsResponse
} from '@contrate-me/shared';
import { api } from './api/index.js';
import { session } from './session.svelte.js';
import { evaluateProfileReadiness } from './readiness.js';

class AppStateStore {
  applications = $state<ApplicationSummary[]>([]);
  health = $state<HealthResponse | null>(null);
  settings = $state<SettingsResponse | null>(null);
  profile = $state<FullProfile | null>(null);
  profileMutating = $state(false);
  checkingSetup = $state(true);

  profileReadiness = $derived(evaluateProfileReadiness(this.profile));
  /** Whether the default model can run; null until the settings load. */
  apiKeyConfigured = $derived(
    this.settings ? this.missingKeys(this.settings.defaultModel).length === 0 : null
  );
  profileLoaded = $derived(this.profile !== null);

  /** Providers the model needs that have no key; empty until the settings load. */
  missingKeys(model: ModelOption): AiProvider[] {
    const configured = this.settings?.providers;
    return configured ? modelProviders(model).filter((provider) => !configured[provider]) : [];
  }

  /** Where a missing key can be solved: only an admin may add one. */
  get apiKeyPath(): string {
    return session.isAdmin ? '/settings/admin' : '/settings/ai';
  }

  private profileRevision = 0;
  private settingsRevision = 0;
  private healthRevision = 0;
  private profileRequest: Promise<FullProfile> | null = null;
  private settingsRequest: Promise<SettingsResponse> | null = null;
  private healthRequest: Promise<HealthResponse> | null = null;

  private applicationsRequest: Promise<void> | null = null;

  loadApplications(refresh = false): Promise<void> {
    if (!refresh && this.applicationsRequest) return this.applicationsRequest;
    const request = api
      .listApplications()
      .then((applications) => {
        if (this.applicationsRequest === request) this.applications = applications;
      })
      .finally(() => {
        if (this.applicationsRequest === request) this.applicationsRequest = null;
      });
    this.applicationsRequest = request;
    return request;
  }

  async updateApplicationTracking(id: string, status: ApplicationTrackingStatus): Promise<void> {
    const tracking = await api.updateApplicationTracking(id, status);
    this.setApplicationTracking(id, tracking);
  }

  setApplicationTracking(id: string, tracking: ApplicationTracking): void {
    this.applicationsRequest = null;
    this.applications = this.applications.map((item) =>
      item.id === id ? { ...item, tracking } : item
    );
  }

  removeApplication(id: string): void {
    this.applicationsRequest = null;
    this.applications = this.applications.filter((application) => application.id !== id);
  }

  async loadProfile(): Promise<FullProfile> {
    if (this.profileRequest) return this.profileRequest;
    const revision = this.profileRevision;
    const request = api.getProfile().then((profile) => {
      if (revision === this.profileRevision) this.profile = profile;
      return this.profile ?? profile;
    });
    this.profileRequest = request;
    try {
      return await request;
    } finally {
      if (this.profileRequest === request) this.profileRequest = null;
    }
  }

  async loadSettings(): Promise<SettingsResponse> {
    if (this.settingsRequest) return this.settingsRequest;
    const revision = this.settingsRevision;
    const request = api.getSettings().then((settings) => {
      if (revision === this.settingsRevision) this.settings = settings;
      return this.settings ?? settings;
    });
    this.settingsRequest = request;
    try {
      return await request;
    } finally {
      if (this.settingsRequest === request) this.settingsRequest = null;
    }
  }

  async loadHealth(): Promise<HealthResponse> {
    if (this.healthRequest) return this.healthRequest;
    const revision = this.healthRevision;
    const request = api.getHealth().then((health) => {
      if (revision === this.healthRevision) this.health = health;
      return this.health ?? health;
    });
    this.healthRequest = request;
    try {
      return await request;
    } finally {
      if (this.healthRequest === request) this.healthRequest = null;
    }
  }

  async refresh(): Promise<void> {
    this.checkingSetup = true;
    const healthRevision = this.healthRevision;
    const [healthRes] = await Promise.allSettled([
      this.loadHealth(),
      this.loadSettings(),
      this.loadProfile()
    ]);

    if (healthRes.status === 'rejected' && healthRevision === this.healthRevision) {
      this.health = {
        ok: false,
        database: { ok: false },
        pdfExport: { ok: false }
      };
    }
    this.checkingSetup = false;
  }

  setProfile(profile: FullProfile): void {
    this.profileRevision++;
    this.profile = profile;
  }

  setSettings(settings: SettingsResponse): void {
    this.settingsRevision++;
    this.settings = settings;
  }

  setHealth(health: HealthResponse): void {
    this.healthRevision++;
    this.health = health;
  }
}

export const appState = new AppStateStore();
