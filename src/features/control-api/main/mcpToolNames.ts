import agentTeamsController from 'agent-teams-controller';

/** Every tool the MCP server registers, from the controller's own catalog. */
export function readRegisteredMcpToolNames(): string[] {
  const names = (agentTeamsController as unknown as { AGENT_TEAMS_REGISTERED_TOOL_NAMES?: unknown })
    .AGENT_TEAMS_REGISTERED_TOOL_NAMES;
  return Array.isArray(names) ? names.filter((n): n is string => typeof n === 'string') : [];
}
