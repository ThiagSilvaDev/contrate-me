import {
  modelProviders,
  type AiProvider,
  type ApplicationSource,
  type ApplicationSummary,
  type ApplicationTracking,
  type ApplicationTrackingInput,
  type FullProfile,
  type HealthResponse,
  type ModelOption,
  type SettingsResponse,
  type UpdateSettingsInput
} from '@vitfolio/shared';
import { api } from './api/index.js';
import { evaluateProfileReadiness } from './readiness.js';

class AppStateStore {
  applications = $state<ApplicationSummary[]>([]);
  /** The list was read at least once: before that, an empty one says nothing. */
  applicationsLoaded = $state(false);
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

  private profileRevision = 0;
  private settingsRevision = 0;
  private healthRevision = 0;
  private profileRequest: Promise<FullProfile> | null = null;
  private settingsRequest: Promise<SettingsResponse> | null = null;
  private healthRequest: Promise<HealthResponse> | null = null;

  private applicationsRequest: Promise<void> | null = null;
  /** The latest save of each job's source still under way, by application. */
  private readonly sourceSaves = new Map<string, Promise<void>>();

  loadApplications(refresh = false): Promise<void> {
    if (!refresh && this.applicationsRequest) return this.applicationsRequest;
    const request = api
      .listApplications()
      .then((applications) => {
        if (this.applicationsRequest !== request) return;
        this.applications = applications;
        this.applicationsLoaded = true;
      })
      .finally(() => {
        if (this.applicationsRequest === request) this.applicationsRequest = null;
      });
    this.applicationsRequest = request;
    return request;
  }

  updateApplicationTracking(
    id: string,
    input: ApplicationTrackingInput
  ): Promise<ApplicationTracking> {
    return this.saveTracking(id, api.updateApplicationTracking(id, input));
  }

  /** Puts back what the application had before a change. */
  restoreApplicationTracking(
    id: string,
    tracking: ApplicationTracking
  ): Promise<ApplicationTracking> {
    return this.saveTracking(id, api.restoreApplicationTracking(id, tracking));
  }

  private async saveTracking(
    id: string,
    request: Promise<ApplicationTracking>
  ): Promise<ApplicationTracking> {
    const tracking = await request;
    this.applicationsRequest = null;
    this.applications = this.applications.map((item) =>
      item.id === id ? { ...item, tracking } : item
    );
    return tracking;
  }

  /**
   * Saves of the same application go one after the other, from whichever control they come,
   * so the last choice is the one that stays.
   */
  async updateApplicationSource(id: string, source: ApplicationSource | null): Promise<void> {
    const previous = this.sourceSaves.get(id);
    const save = (async () => {
      await previous?.catch(() => {});
      await api.updateApplicationSource(id, source);
    })();
    this.sourceSaves.set(id, save);
    try {
      await save;
    } finally {
      if (this.sourceSaves.get(id) === save) this.sourceSaves.delete(id);
    }
    this.applicationsRequest = null;
    this.applications = this.applications.map((item) =>
      item.id === id ? { ...item, source } : item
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
    } catch (err) {
      // No answer says nothing about the database or the PDF export: the status is unknown.
      if (revision === this.healthRevision) this.health = null;
      throw err;
    } finally {
      if (this.healthRequest === request) this.healthRequest = null;
    }
  }

  async refresh(): Promise<void> {
    this.checkingSetup = true;
    await Promise.allSettled([this.loadHealth(), this.loadSettings(), this.loadProfile()]);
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

  /**
   * Records that the welcome was seen or the first steps were dismissed. This visit goes on as
   * if it was saved: when it was not, the only cost is seeing them again next time.
   */
  async rememberOnboarding(
    input: Pick<UpdateSettingsInput, 'welcomeSeen' | 'firstStepsDismissed'>
  ): Promise<void> {
    if (this.settings) {
      const now = new Date().toISOString();
      this.setSettings({
        ...this.settings,
        ...(input.welcomeSeen ? { welcomeSeenAt: now } : {}),
        ...(input.firstStepsDismissed ? { firstStepsDismissedAt: now } : {})
      });
    }
    try {
      this.setSettings(await api.updateSettings(input));
    } catch {
      // Nothing the person needs to act on.
    }
  }

  setHealth(health: HealthResponse): void {
    this.healthRevision++;
    this.health = health;
  }
}

export const appState = new AppStateStore();
