import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SettingsResponse } from '@vitfolio/shared';
import { MAX_WAIT_MS, needsWelcome } from '../../features/welcome/needs-welcome.js';
import { api } from '../../lib/api/index.js';
import { appState } from '../../lib/app-state.svelte.js';
import { buildApplicationDetail, buildSettings } from '../fixtures.js';
import { buildFilledProfile, buildProfile } from '../profile/import/import-fixtures.js';

const never = () => new Promise<never>(() => {});

beforeEach(() => {
  appState.settings = null;
  appState.profile = null;
  appState.applications = [];
  vi.spyOn(api, 'getSettings').mockResolvedValue(buildSettings());
  vi.spyOn(api, 'getProfile').mockResolvedValue(buildProfile());
  vi.spyOn(api, 'listApplications').mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('needsWelcome', () => {
  it('is for someone who never saw it and has nothing yet', async () => {
    expect(await needsWelcome()).toBe(true);
  });

  it('counts a profile with only a name as empty', async () => {
    const profile = buildProfile();
    profile.basics.fullName = 'Ana';
    vi.mocked(api.getProfile).mockResolvedValue(profile);
    expect(await needsWelcome()).toBe(true);
  });

  it('is never for someone who saw it, and does not wait for anything else', async () => {
    vi.mocked(api.getSettings).mockResolvedValue(
      buildSettings({ welcomeSeenAt: '2026-12-24T10:00:00.000Z' })
    );
    vi.mocked(api.getProfile).mockImplementation(never);
    expect(await needsWelcome()).toBe(false);
  });

  it('is never for people who already used the app, whose settings say nothing', async () => {
    vi.mocked(api.getProfile).mockResolvedValue(buildFilledProfile());
    expect(await needsWelcome()).toBe(false);

    appState.profile = null;
    vi.mocked(api.getProfile).mockResolvedValue(buildProfile());
    vi.mocked(api.listApplications).mockResolvedValue([buildApplicationDetail()]);
    expect(await needsWelcome()).toBe(false);
  });

  it.each(['getSettings', 'getProfile', 'listApplications'] as const)(
    'gives way to the app when %s fails',
    async (read) => {
      vi.mocked(api[read]).mockRejectedValue(new Error('offline'));
      expect(await needsWelcome()).toBe(false);
    }
  );

  it('gives way to the app when the server is from an older version', async () => {
    const { welcomeSeenAt: _missing, ...older } = buildSettings();
    vi.mocked(api.getSettings).mockResolvedValue(older as SettingsResponse);
    expect(await needsWelcome()).toBe(false);
  });

  it('gives way to the app when the server does not answer', async () => {
    vi.useFakeTimers();
    vi.mocked(api.getSettings).mockImplementation(never);
    const answer = needsWelcome();
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS);
    expect(await answer).toBe(false);
  });
});
