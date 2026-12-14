import type { OrganizationStructurePayload } from '@features/organizations/contracts';

// Project paths, notes, prompts, credentials and message contents stay local.
export function planningContext(
  map: OrganizationStructurePayload | undefined,
  models: string[]
): string | undefined {
  const lines: string[] = [];
  if (map) {
    const names = new Map(map.units.map((u) => [u.id, u.label]));
    for (const unit of map.units)
      lines.push(
        [unit.kind, unit.label, unit.parentId ? names.get(unit.parentId) : null].join(' | ')
      );
    for (const edge of map.relations)
      lines.push(
        [names.get(edge.sourceNodeId), edge.kind, names.get(edge.targetNodeId)].join(' | ')
      );
    for (const team of map.availableTeams) lines.push('Team | ' + team.displayName);
  }
  for (const model of models) lines.push('Model | ' + model);
  const value = lines.join('\n');
  return value.length > 9900 ? value.slice(0, 9900) + '\n[Partial inventory]' : value || undefined;
}
