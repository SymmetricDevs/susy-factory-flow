/**
 * Reads a browser storage key under the current `susy-factory-flow` namespace,
 * migrating any value left under its legacy `gtnh-factory-flow` key once.
 */
export function readMigratedStorageItem(
  storage: Storage,
  key: string,
  legacyKey: string,
): string | null {
  const current = storage.getItem(key);
  if (current !== null) {
    return current;
  }
  const legacy = storage.getItem(legacyKey);
  if (legacy !== null) {
    try {
      storage.setItem(key, legacy);
    } catch {
      // Quota or private mode: still return the migrated read value.
    }
  }
  return legacy;
}
