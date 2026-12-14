import type { RuntimeProviderDirectoryEntryDto } from '../contracts';

export function findDirectoryEntry(
  entries: readonly RuntimeProviderDirectoryEntryDto[],
  providerId: string
): RuntimeProviderDirectoryEntryDto | null {
  const normalizedProviderId = providerId.trim().toLowerCase();
  return (
    entries.find((entry) => entry.providerId.trim().toLowerCase() === normalizedProviderId) ?? null
  );
}
