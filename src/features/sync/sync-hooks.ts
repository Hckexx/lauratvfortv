/**
 * Tiny bridge so the storage modules can tell the sync service about changes without importing it
 * (the sync service imports the storage modules, so a direct import would be circular).
 */
export const syncHooks: {
  changed: () => void;
  deleted: (kind: 'cw' | 'list', key: string) => void;
} = {
  changed: () => {},
  deleted: () => {},
};
