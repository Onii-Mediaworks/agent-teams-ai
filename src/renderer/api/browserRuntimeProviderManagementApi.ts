import type {
  RuntimeProviderCompanionActionInput,
  RuntimeProviderCompanionInput,
  RuntimeProviderCompanionStatusDto,
  RuntimeProviderManagementApi,
  RuntimeProviderManagementRuntimeId,
} from '@features/runtime-provider-management/contracts';

function createBrowserCompanionStatus(
  input: RuntimeProviderCompanionInput,
  operation: 'status' | 'install' | 'connect' | 'action'
): RuntimeProviderCompanionStatusDto {
  const cursor = input.companionId === 'cursor-agent';
  const displayName = cursor ? 'Cursor Agent CLI' : 'Kiro CLI';
  const action = operation === 'install' ? 'install and connect' : 'connect';
  return {
    companionId: input.companionId,
    displayName,
    phase: 'needs-manual-step',
    installed: false,
    authenticated: false,
    account: null,
    binaryPath: null,
    version: null,
    percent: null,
    message: `${displayName} setup is available in the desktop app.`,
    detail: `Open Agent Teams desktop to ${action} ${displayName}.`,
    error: operation === 'status' ? null : `Native CLI ${action} is not available in browser mode.`,
    manualCommand: cursor
      ? 'curl https://cursor.com/install -fsS | bash'
      : 'curl -fsSL https://cli.kiro.dev/install | bash',
    manualUrl: cursor ? 'https://cursor.com/docs/cli/installation' : 'https://kiro.dev/downloads/',
    updatedAt: new Date().toISOString(),
  };
}
function createBrowserRuntimeProviderError(
  runtimeId: RuntimeProviderManagementRuntimeId,
  code: 'runtime-unhealthy' | 'unsupported-action'
) {
  return {
    schemaVersion: 1 as const,
    runtimeId,
    error: {
      code,
      message: 'Runtime provider management is not available in browser mode.',
      recoverable: true,
    },
  };
}

export const createBrowserRuntimeProviderManagementApi = (): RuntimeProviderManagementApi => ({
  getOpenCodeGoUsage: () => Promise.resolve({ status: 'unavailable' }),
  getOpenRouterUsage: () => Promise.resolve({ status: 'unavailable' }),
  listLocalProviders: async (input) => ({
    schemaVersion: 1,
    runtimeId: input.runtimeId,
    error: {
      code: 'config-invalid',
      message: 'Local provider management is available only in the desktop app.',
      recoverable: true,
    },
  }),
  scanLocalProviders: async (input) => ({
    schemaVersion: 1,
    runtimeId: input.runtimeId,
    error: {
      code: 'endpoint-unreachable',
      message: 'Local provider discovery is available only in the desktop app.',
      recoverable: true,
    },
  }),
  probeLocalProvider: async (input) => ({
    schemaVersion: 1,
    runtimeId: input.runtimeId,
    error: {
      code: 'endpoint-unreachable',
      message: 'Local provider discovery is available only in the desktop app.',
      recoverable: true,
    },
  }),
  configureLocalProvider: async (input) => ({
    schemaVersion: 1,
    runtimeId: input.runtimeId,
    error: {
      code: 'write-failed',
      message: 'Local provider configuration is available only in the desktop app.',
      recoverable: true,
    },
  }),
  getCompanionStatus: async (input) => createBrowserCompanionStatus(input, 'status'),
  installAndConnectCompanion: async (input) => createBrowserCompanionStatus(input, 'install'),
  connectCompanion: async (input) => createBrowserCompanionStatus(input, 'connect'),
  runCompanionAction: async (input: RuntimeProviderCompanionActionInput) =>
    createBrowserCompanionStatus(input, 'action'),
  onCompanionProgress: () => () => {},
  loadView: async (input) =>
    createBrowserRuntimeProviderError(input.runtimeId, 'runtime-unhealthy'),
  loadProviderDirectory: async (input) =>
    createBrowserRuntimeProviderError(input.runtimeId, 'runtime-unhealthy'),
  loadSetupForm: async (input) =>
    createBrowserRuntimeProviderError(input.runtimeId, 'runtime-unhealthy'),
  connectProvider: async (input) =>
    createBrowserRuntimeProviderError(input.runtimeId, 'unsupported-action'),
  connectWithApiKey: async (input) =>
    createBrowserRuntimeProviderError(input.runtimeId, 'unsupported-action'),
  forgetCredential: async (input) =>
    createBrowserRuntimeProviderError(input.runtimeId, 'unsupported-action'),
  loadModels: async (input) =>
    createBrowserRuntimeProviderError(input.runtimeId, 'unsupported-action'),
  cancelModelLoad: async () => ({
    ok: false,
    error: 'Model catalog cancellation requires desktop.',
  }),
  testModel: async (input) =>
    createBrowserRuntimeProviderError(input.runtimeId, 'unsupported-action'),
  cancelModelTest: async () => ({ ok: false, error: 'Model tests require the desktop app.' }),
  setDefaultModel: async (input) =>
    createBrowserRuntimeProviderError(input.runtimeId, 'unsupported-action'),
  clearProjectDefaultModel: async (input) =>
    createBrowserRuntimeProviderError(input.runtimeId, 'unsupported-action'),
  configureModelLimits: async (input) => ({
    schemaVersion: 1,
    runtimeId: input.runtimeId,
    error: {
      code: 'unsupported-action',
      message: 'Local model context configuration is not available in browser mode.',
      recoverable: true,
    },
  }),
  submitOAuthCode: async () => ({
    ok: false,
    error: 'Runtime provider OAuth is not available in browser mode.',
  }),
  cancelOAuth: async () => ({
    ok: false,
    error: 'Runtime provider OAuth is not available in browser mode.',
  }),
  onOAuthProgress: () => () => {},
});
