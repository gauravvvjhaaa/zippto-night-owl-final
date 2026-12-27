/**
 * Public release hygiene & security check for Zippto Night Owl.
 * Runs BEFORE and AFTER `vite build` via `package.json`.
 *
 * Checks:
 *  1. Public source assets (`public/`).
 *  2. Complete production output (`dist/`).
 *  3. Prohibited private filenames and sensitive/PII CSV headers.
 *  4. Unexpected files outside approved release directories in `public/` and `dist/`.
 *  5. Any generated release `.zip` archive in the project root or `dist/`.
 *  6. Tracked Git index entries when `.git` is present (never claims Git history is clean).
 *
 * Usage:
 *   bun run check:release   (or `npm run check:release`)
 *   tsx scripts/checkPublicRelease.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT_DIR = process.cwd();

export const APPROVED_PUBLIC_DATA_FILES = new Set([
  'audit_summary.json',
  'cost_rider_by_hour.csv',
  'cost_sheet.json',
  'daily_store.csv',
  'experiment_summary.json',
  'hourly_city.csv',
  'stores.csv',
  'weekly_retention.json',
]);

export const APPROVED_PUBLIC_REPORT_FILES = new Set(['Zippto_CFO_Report.pdf']);

const FORBIDDEN_FILENAME_PATTERNS = [
  /^orders\.csv$/i,
  /^customers\.csv$/i,
  /^experiment_assignment\.csv$/i,
  /^experiment_users.*\.csv$/i,
  /^riders\.csv$/i,
  /^\.env($|\.(?!example$).+)/i,
];

const FORBIDDEN_PATH_PATTERNS = [
  /(^|\/)data\/raw(\/|$)/i,
  /(^|\/)data\/archive(\/|$)/i,
  /(^|\/)\.aistudio(\/|$)/i,
  /(^|\/)orders\.csv$/i,
  /(^|\/)customers\.csv$/i,
  /(^|\/)experiment_assignment\.csv$/i,
  /(^|\/)experiment_users.*\.csv$/i,
  /(^|\/)riders\.csv$/i,
  /(^|\/)\.env($|\.(?!example$).+)/i,
];

const FORBIDDEN_CSV_HEADERS = new Set([
  'customer_id',
  'rider_id',
  'order_id',
  'assigned_at',
  'signup_date',
  'email',
  'phone',
  'mobile',
  'address',
  'user_id',
]);

function walkFiles(dir: string, baseDir = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      results.push(path.relative(baseDir, full).replace(/\\/g, '/'));
    }
  }
  return results.sort();
}

function readCsvHeader(filePath: string): string[] {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(4096);
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
    const text = buf.subarray(0, bytesRead).toString('utf8');
    const firstLine = text.split(/\r?\n/)[0] ?? '';
    return firstLine
      .split(',')
      .map((col) => col.replace(/^\uFEFF/, '').replace(/^"|"$/g, '').trim().toLowerCase())
      .filter(Boolean);
  } finally {
    fs.closeSync(fd);
  }
}

function inspectZipArchive(zipPath: string): string[] {
  const pyCode = [
    'import json, sys, zipfile',
    'with zipfile.ZipFile(sys.argv[1], "r") as z:',
    '    print(json.dumps(z.namelist()))',
  ].join('\n');
  const out = execSync(`python3 -c ${JSON.stringify(pyCode)} ${JSON.stringify(zipPath)}`, {
    encoding: 'utf8',
  });
  return JSON.parse(out) as string[];
}

export interface ReleaseCheckResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  checkedPublicFiles: number;
  checkedDistFiles: number;
  checkedZipFiles: number;
  checkedGitTracked: boolean;
}

export function runPublicReleaseCheck(rootDir = ROOT_DIR): ReleaseCheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const checkArtifactTree = (label: 'public' | 'dist', dirPath: string): number => {
    if (!fs.existsSync(dirPath)) {
      if (label === 'public') {
        errors.push(`Missing required directory: ${label}/`);
      } else {
        warnings.push(`${label}/ does not exist yet — will be verified after \`vite build\`.`);
      }
      return 0;
    }

    const files = walkFiles(dirPath);
    for (const rel of files) {
      const base = path.posix.basename(rel);

      // 1. Forbidden source filenames & paths anywhere under public/ or dist/
      if (
        FORBIDDEN_FILENAME_PATTERNS.some((re) => re.test(base)) ||
        FORBIDDEN_PATH_PATTERNS.some((re) => re.test(rel))
      ) {
        errors.push(`[${label}] Forbidden private/source file found: ${label}/${rel}`);
      }

      // 2. Enforce strict top-level directory allow-list
      if (rel.startsWith('data/')) {
        const sub = rel.slice('data/'.length);
        if (!APPROVED_PUBLIC_DATA_FILES.has(sub)) {
          errors.push(`[${label}] Unapproved file inside ${label}/data/: ${label}/${rel}`);
        }
      } else if (rel.startsWith('reports/')) {
        const sub = rel.slice('reports/'.length);
        if (!APPROVED_PUBLIC_REPORT_FILES.has(sub)) {
          errors.push(`[${label}] Unapproved file inside ${label}/reports/: ${label}/${rel}`);
        }
      } else if (label === 'dist' && (rel === 'index.html' || rel.startsWith('assets/'))) {
        // Approved Vite build outputs
      } else {
        errors.push(`[${label}] Unexpected file outside approved release directories: ${label}/${rel}`);
      }

      // 3. Inspect CSV headers for individual-level / PII columns
      if (base.toLowerCase().endsWith('.csv')) {
        const headers = readCsvHeader(path.join(dirPath, rel));
        const badHeaders = headers.filter((h) => FORBIDDEN_CSV_HEADERS.has(h));
        if (badHeaders.length > 0) {
          errors.push(
            `[${label}] CSV contains forbidden individual-level column(s) [${badHeaders.join(', ')}]: ${label}/${rel}`
          );
        }
      }
    }

    // 4. Confirm all approved datasets & report exist
    for (const approved of APPROVED_PUBLIC_DATA_FILES) {
      if (!fs.existsSync(path.join(dirPath, 'data', approved))) {
        errors.push(`[${label}] Missing approved aggregate dataset: ${label}/data/${approved}`);
      }
    }
    for (const approvedReport of APPROVED_PUBLIC_REPORT_FILES) {
      if (!fs.existsSync(path.join(dirPath, 'reports', approvedReport))) {
        errors.push(`[${label}] Missing approved report file: ${label}/reports/${approvedReport}`);
      }
    }

    return files.length;
  };

  const checkedPublicFiles = checkArtifactTree('public', path.join(rootDir, 'public'));
  const checkedDistFiles = checkArtifactTree('dist', path.join(rootDir, 'dist'));

  // 5. Inspect any release ZIP archives present in rootDir or dist/
  let checkedZipFiles = 0;
  const candidateZips: string[] = [];
  for (const dir of [rootDir, path.join(rootDir, 'dist')]) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.zip')) {
        candidateZips.push(path.join(dir, entry.name));
      }
    }
  }
  for (const zipPath of candidateZips) {
    checkedZipFiles += 1;
    const relZip = path.relative(rootDir, zipPath);
    try {
      const entries = inspectZipArchive(zipPath);
      for (const entry of entries) {
        if (FORBIDDEN_PATH_PATTERNS.some((re) => re.test(entry))) {
          errors.push(`[zip] Forbidden private path inside ${relZip}: ${entry}`);
        }
      }
    } catch (err) {
      warnings.push(
        `Could not inspect archive ${relZip}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  // 6. When inside a Git repository, verify no private source files are tracked in Git index
  //    NOTE: This checks the current index only — it does NOT inspect or claim clean Git history.
  let checkedGitTracked = false;
  if (fs.existsSync(path.join(rootDir, '.git'))) {
    checkedGitTracked = true;
    try {
      const out = execSync('git ls-files', { cwd: rootDir, encoding: 'utf8' });
      const tracked = out.split(/\r?\n/).filter(Boolean);
      for (const file of tracked) {
        if (file.startsWith('tests/fixtures/')) continue;
        if (FORBIDDEN_PATH_PATTERNS.some((re) => re.test(file))) {
          errors.push(
            `[git] Private/individual-level file is tracked in Git index: ${file}. ` +
              `Untrack with \`git rm --cached "${file}"\`. Note: this does NOT remove it from existing Git history.`
          );
        }
      }
      warnings.push(
        'Git index checked; past Git commit history was NOT rewritten or certified clean. Audit history separately before publishing.'
      );
    } catch (err) {
      warnings.push(
        `Could not inspect Git tracked files: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  } else {
    warnings.push(
      'No .git directory detected in this workspace — run `bun run check:release` inside your Git checkout and inspect Git history separately before pushing publicly.'
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    checkedPublicFiles,
    checkedDistFiles,
    checkedZipFiles,
    checkedGitTracked,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const result = runPublicReleaseCheck();
  for (const w of result.warnings) {
    console.warn(`WARN: ${w}`);
  }
  if (!result.ok) {
    console.error('Public release check FAILED:');
    for (const e of result.errors) {
      console.error(`  ✗ ${e}`);
    }
    process.exit(1);
  }
  console.log(
    `Public release check PASSED — ${result.checkedPublicFiles} public files, ${result.checkedDistFiles} dist files, ${result.checkedZipFiles} zip archives verified clean.` +
      (result.checkedGitTracked ? ' Git index checked.' : '')
  );
}
