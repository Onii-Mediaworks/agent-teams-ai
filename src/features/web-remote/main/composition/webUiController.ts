/** Keeps the running server in step with the settings. */
import { webUiProblem } from '../../core/domain/authSettings';
import {
  applyUpdate,
  loadSettings,
  saveSettings,
  withoutSecrets,
} from '../infrastructure/settingsStore';

import type { WebUiSettingsUpdate, WebUiSettingsView } from '../../contracts/settings';
import type { WebRemoteConfig } from '../infrastructure/webRemoteConfig';

export interface RunningServer {
  address: string;
  close(): Promise<void>;
}

export interface WebUiControllerDeps {
  settingsFile: () => string;
  /** Set when environment variables configure the web UI; they win. */
  environment: WebRemoteConfig | null;
  start: (config: WebRemoteConfig) => Promise<RunningServer>;
  log: (message: string) => void;
}

export function createWebUiController(deps: WebUiControllerDeps) {
  let running: RunningServer | null = null;
  let automaticPaidActivation = false;
  let error: string | null = null;
  // One change at a time, so two saves cannot leave two servers.
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task);
    queue = result.catch(() => undefined);
    return result;
  };

  const stop = async (): Promise<void> => {
    const server = running;
    running = null;
    await server?.close();
  };

  const restart = async (): Promise<void> => {
    await stop();
    error = null;
    try {
      const settings = await loadSettings(deps.settingsFile());
      automaticPaidActivation = settings.allowAutomatedPaidActivation;
      let config = deps.environment;
      if (!config) {
        if (!settings.enabled) return;
        const problem = webUiProblem(settings);
        if (problem) throw new Error(problem);
        const { host, port, allowedHosts } = settings;
        config = { host, port, allowedHosts, settings };
      }
      running = await deps.start(config);
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure);
      deps.log(`Web UI not started: ${error}`);
    }
  };

  const view = async (): Promise<WebUiSettingsView> => ({
    settings: withoutSecrets(await loadSettings(deps.settingsFile())),
    managedByEnvironment: deps.environment !== null,
    address: running?.address ?? null,
    error,
  });

  return {
    paidActivation: () => automaticPaidActivation,
    setPaidActivation: (enabled: boolean) =>
      inTurn(async () => {
        if (typeof enabled !== 'boolean') throw new Error('Expected a boolean.');
        const file = deps.settingsFile();
        const saved = await loadSettings(file);
        await saveSettings(file, { ...saved, allowAutomatedPaidActivation: enabled });
        automaticPaidActivation = enabled;
        return enabled;
      }),
    apply: () => inTurn(restart),
    view: () => inTurn(view),
    stop: () => inTurn(stop),
    save: (update: WebUiSettingsUpdate) =>
      inTurn(async () => {
        if (deps.environment) throw new Error('The web UI is set up by environment variables.');
        const file = deps.settingsFile();
        const saved = await loadSettings(file);
        const next = await applyUpdate(saved, update);
        // Sign-in forms can be older than a change made from another client.
        next.allowAutomatedPaidActivation = saved.allowAutomatedPaidActivation;
        const problem = next.enabled ? webUiProblem(next) : null;
        if (problem) throw new Error(problem);
        await saveSettings(file, next);
        await restart();
        return view();
      }),
  };
}
