/**
 * Non-sensitive build-time status indicating whether an offline raw-data rebuild
 * can run with the currently available private input files (default: `./data/raw`).
 *
 * Exposes ONLY boolean availability and missing schema filenames — never absolute
 * filesystem paths, raw file contents, or secret credentials.
 */
export interface RawRebuildStatus {
  available: boolean;
  missingFiles: string[];
  usingDefaultDir: boolean;
}

declare const __RAW_REBUILD_STATUS__: RawRebuildStatus | undefined;

const FALLBACK_STATUS: RawRebuildStatus = {
  available: false,
  missingFiles: ['orders.csv'],
  usingDefaultDir: true,
};

export const RAW_REBUILD_STATUS: RawRebuildStatus =
  typeof __RAW_REBUILD_STATUS__ !== 'undefined' ? __RAW_REBUILD_STATUS__ : FALLBACK_STATUS;
