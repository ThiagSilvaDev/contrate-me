import { describe, expect, it, vi } from 'vitest';
import type { SettingsResponse } from '@contrate-me/shared';

vi.mock('../../lib/api/index.js', () => ({
  api: { getSettings: vi.fn() }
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
});
