import type { TeamControlsApi } from '@features/team-controls/contracts';
import type { TeamLifecycleApi } from '@features/team-lifecycle/contracts';
import type { TeamSetupApi } from '@features/team-setup/contracts';
import type { ApiTokensApi } from '@features/web-remote/contracts';

/** Desktop-only methods the browser client does not have; all optional. */
export type DesktopControlApis = TeamSetupApi & TeamControlsApi & TeamLifecycleApi & ApiTokensApi;
