import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(root, 'scripts', 'import-json-state.ts');
const tsx = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const cli = path.join(root, 'tests', 'fixtures', 'json-state-valid.json');
const malformed = path.join(root, 'tests', 'fixtures', 'json-state-invalid-links.json');
const shortClusterLink = path.join(root, 'tests', 'fixtures', 'json-state-short-cluster-link.json');

function validate(file: string, extraArgs: string[] = []) {
  return spawnSync(process.execPath, [tsx, script, '--file', file, '--validate-only', ...extraArgs], {
    cwd: root,
    encoding: 'utf8',
  });
}

test('validates a sanitized JSON snapshot without connecting to PostgreSQL', () => {
  const result = validate(cli);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /validation passed; database not accessed/);
  assert.match(result.stdout, /"complaints": 1/);
  assert.match(result.stdout, /"clusters": 1/);
  assert.match(result.stdout, /"inspection_tasks": 1/);
});

test('reports duplicate identifiers and unresolved links without discarding records', () => {
  const result = validate(malformed);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Duplicate complaints id/);
  assert.match(result.stderr, /refers to missing cluster/);
});

test('repairs only an unambiguous legacy cluster link when explicitly requested without changing its source', () => {
  const sourceBefore = fs.readFileSync(shortClusterLink, 'utf8');
  const strictResult = validate(shortClusterLink);
  assert.equal(strictResult.status, 2);
  assert.match(strictResult.stderr, /refers to missing complaint COMP-CHN-001/);

  const repaired = validate(shortClusterLink, ['--repair-legacy-cluster-links']);
  assert.equal(repaired.status, 0, repaired.stderr);
  assert.match(repaired.stdout, /"status": "validation passed; database not accessed"/);
  assert.match(repaired.stdout, /"from": "COMP-CHN-001"/);
  assert.match(repaired.stdout, /"to": "COMP-CHN-2026-001"/);
  assert.equal(fs.readFileSync(shortClusterLink, 'utf8'), sourceBefore);
});
