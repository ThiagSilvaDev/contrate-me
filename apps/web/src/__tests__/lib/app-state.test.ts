import { describe, expect, it, vi } from 'vitest';
import type { SettingsResponse } from '@contrate-me/shared';

vi.mock('../../lib/api/index.js', () => ({
  api: { getSettings: vi.fn(), getHealth: vi.fn() }
}));

import { api } from '../../lib/api/index.js';

describe('shared snapshots', () => {
  it('coalesces reads and keeps a newer saved snapshot when an older read completes', async () => {
    vi.stubGlobal('$state', (value: unknown) => value);
    vi.stubGlobal('$derived', (value: unknown) => value);
    const { appState } = await import('../../lib/app-state.svelte.js');
    let resolve!: (settings: SettingsResponse) => void;
    const pending = new Promise<SettingsResponse>((done) => (resolve = done));
    vi.mocked(api.getSettings).mockReturnValueOnce(pending);
    const old = { defaultModel: 'deepseek-flash' } as SettingsResponse;
    const saved = { defaultModel: 'deepseek-flash', defaultReasoning: 'high' } as SettingsResponse;

    const first = appState.loadSettings();
    const second = appState.loadSettings();
    expect(api.getSettings).toHaveBeenCalledTimes(1);
    appState.setSettings(saved);
    resolve(old);

    expect(await first).toEqual(saved);
    expect(await second).toEqual(saved);
    expect(appState.settings).toEqual(saved);
  });

  it('forgets the system status when the server does not answer', async () => {
    vi.stubGlobal('$state', (value: unknown) => value);
    vi.stubGlobal('$derived', (value: unknown) => value);
    const { appState } = await import('../../lib/app-state.svelte.js');
    const healthy = { ok: true, database: { ok: true }, pdfExport: { ok: true } };
    vi.mocked(api.getHealth).mockResolvedValueOnce(healthy);
    await appState.loadHealth();
    expect(appState.health).toEqual(healthy);

    vi.mocked(api.getHealth).mockRejectedValueOnce(new Error('offline'));
    await expect(appState.loadHealth()).rejects.toThrow('offline');

    // Unknown is not the same as broken: the settings must not report a database failure.
    expect(appState.health).toBeNull();
  });
});
