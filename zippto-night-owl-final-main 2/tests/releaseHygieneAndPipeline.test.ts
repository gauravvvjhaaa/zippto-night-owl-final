import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, it } from 'node:test';
import {
  APPROVED_PUBLIC_DATA_FILES,
  runPublicReleaseCheck,
} from '../scripts/checkPublicRelease.ts';
import { inspectRequiredInputs, validateRequiredInputs } from '../scripts/buildData.ts';

const ROOT_DIR = process.cwd();
const FIXTURE_DIR = path.join(ROOT_DIR, 'tests/fixtures/sample_raw');
const TSX_BIN = path.join(ROOT_DIR, 'node_modules/.bin/tsx');

describe('Public release hygiene check', () => {
  it('passes cleanly on the current project public/ and dist/ artifacts', () => {
    const res = runPublicReleaseCheck(ROOT_DIR);
    assert.equal(res.ok, true, `Release check failed: ${res.errors.join('; ')}`);
    assert.equal(res.errors.length, 0);
  });

  it('fails if an individual-level file or PII CSV header appears in public/data/', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zippto-release-fail-'));
    try {
      const pubData = path.join(tmpRoot, 'public/data');
      fs.mkdirSync(pubData, { recursive: true });
      for (const f of APPROVED_PUBLIC_DATA_FILES) {
        fs.writeFileSync(path.join(pubData, f), f.endsWith('.json') ? '{}' : 'col_a,col_b\n1,2\n');
      }
      // Inject forbidden customer file and PII header into an approved file
      fs.writeFileSync(path.join(pubData, 'customers.csv'), 'customer_id,city\nC1,Mumbai\n');
      fs.writeFileSync(path.join(pubData, 'daily_store.csv'), 'order_id,city\nO1,Mumbai\n');

      const res = runPublicReleaseCheck(tmpRoot);
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.includes('customers.csv')));
      assert.ok(res.errors.some((e) => e.includes('order_id')));
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

describe('Hardened data pipeline pre-flight checks & synthetic fixture run', () => {
  it('fails clearly when required orders.csv is missing and preserves existing aggregates', () => {
    const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'zippto-preserve-'));
    try {
      const sentinel = path.join(tmpOut, 'daily_store.csv');
      fs.writeFileSync(sentinel, 'sentinel_keep_intact\n');

      const status = inspectRequiredInputs(path.join(ROOT_DIR, 'data/raw'));
      assert.equal(status.available, false);
      assert.equal(status.directoryExists, true);
      assert.deepEqual(status.missingFiles, ['orders.csv']);

      // data/raw/ in public workspace lacks orders.csv
      assert.throws(
        () => validateRequiredInputs(path.join(ROOT_DIR, 'data/raw')),
        /Raw-data rebuild unavailable.*orders\.csv/s
      );

      // Default ./data/raw check mode fails cleanly without needing ZIPPTO_RAW_DATA_DIR set
      let checkThrew = false;
      try {
        const cleanEnv = { ...process.env };
        delete cleanEnv.ZIPPTO_RAW_DATA_DIR;
        execFileSync(TSX_BIN, ['scripts/buildData.ts', '--check'], {
          cwd: ROOT_DIR,
          env: cleanEnv,
          stdio: 'pipe',
          encoding: 'utf8',
        });
      } catch (err) {
        checkThrew = true;
        const stderr = (err as { stderr?: string }).stderr ?? '';
        assert.ok(stderr.includes('Raw-data rebuild unavailable'));
        assert.ok(stderr.includes('orders.csv'));
        assert.ok(stderr.includes('NOT modified'));
      }
      assert.equal(checkThrew, true);

      let threw = false;
      try {
        execFileSync(
          TSX_BIN,
          [
            'scripts/buildData.ts',
            `--raw-dir=${path.join(ROOT_DIR, 'data/raw')}`,
            `--out-dir=${tmpOut}`,
          ],
          { cwd: ROOT_DIR, stdio: 'pipe', encoding: 'utf8' }
        );
      } catch (err) {
        threw = true;
        const stderr = (err as { stderr?: string }).stderr ?? '';
        assert.ok(stderr.includes('orders.csv'));
        assert.ok(stderr.includes('ZIPPTO_RAW_DATA_DIR'));
        assert.ok(stderr.includes('No data was fabricated'));
      }
      assert.equal(threw, true);
      assert.equal(fs.readFileSync(sentinel, 'utf8'), 'sentinel_keep_intact\n');
    } finally {
      fs.rmSync(tmpOut, { recursive: true, force: true });
    }
  });

  it('refuses to write synthetic fixture output into public/data/', () => {
    let threw = false;
    try {
      execFileSync(
        TSX_BIN,
        ['scripts/buildData.ts', `--raw-dir=${FIXTURE_DIR}`, '--fixture'],
        { cwd: ROOT_DIR, stdio: 'pipe', encoding: 'utf8' }
      );
    } catch (err) {
      threw = true;
      const stderr = (err as { stderr?: string }).stderr ?? '';
      assert.ok(stderr.includes('Refusing to write synthetic fixture output into public/data/'));
    }
    assert.equal(threw, true);
  });

  it('runs end-to-end on synthetic fixture and applies every cleaning rule accurately', () => {
    const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'zippto-fixture-out-'));
    try {
      execFileSync(
        TSX_BIN,
        [
          'scripts/buildData.ts',
          `--raw-dir=${FIXTURE_DIR}`,
          `--out-dir=${tmpOut}`,
          '--fixture',
        ],
        { cwd: ROOT_DIR, stdio: 'pipe', encoding: 'utf8' }
      );

      for (const approved of APPROVED_PUBLIC_DATA_FILES) {
        assert.equal(
          fs.existsSync(path.join(tmpOut, approved)),
          true,
          `Missing generated fixture output: ${approved}`
        );
      }

      const audit = JSON.parse(
        fs.readFileSync(path.join(tmpOut, 'audit_summary.json'), 'utf8')
      ) as {
        rawRows: number;
        duplicateRowsRemoved: number;
        utcRowsConvertedToIst: number;
        cityAliasRepairs: number;
        testRowsExcluded: number;
        cancelledRowsExcluded: number;
        linkedRefundCount: number;
        deliveredOrders16Weeks: number;
        experimentAssignedUsers: number;
      };

      assert.equal(audit.rawRows, 10);
      assert.equal(audit.duplicateRowsRemoved, 1);
      assert.equal(audit.utcRowsConvertedToIst, 1); // 2026-09-29T19:45:00Z -> 2026-09-30 01:15 IST (night!)
      assert.equal(audit.cityAliasRepairs, 3); // Bangalore, Bombay, Gurgaon
      assert.equal(audit.testRowsExcluded, 1);
      assert.equal(audit.cancelledRowsExcluded, 1);
      assert.equal(audit.linkedRefundCount, 1);
      assert.equal(audit.deliveredOrders16Weeks, 6);
      assert.equal(audit.experimentAssignedUsers, 4);

      // Verify zero PII columns in generated CSVs
      const dailyHeader = fs.readFileSync(path.join(tmpOut, 'daily_store.csv'), 'utf8').split('\n')[0];
      assert.equal(dailyHeader.includes('customer_id'), false);
      assert.equal(dailyHeader.includes('order_id'), false);
      assert.equal(dailyHeader.includes('rider_id'), false);
    } finally {
      fs.rmSync(tmpOut, { recursive: true, force: true });
    }
  });
});
