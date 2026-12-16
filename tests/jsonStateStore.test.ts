import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { readJsonState, writeJsonState } from '../src/jsonStateStore';

const temporaryDirectories: string[] = [];

function createStatePath(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'civicloop-state-test-'));
  temporaryDirectories.push(directory);
  return path.join(directory, 'state.json');
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

function isTestState(value: unknown): value is { version: number } {
  return typeof value === 'object'
    && value !== null
    && !Array.isArray(value)
    && 'version' in value
    && typeof value.version === 'number';
}

test('writes state atomically and reads the replaced state', () => {
  const filePath = createStatePath();
  writeJsonState(filePath, { version: 1 });
  writeJsonState(filePath, { version: 2 });

  assert.deepEqual(readJsonState(filePath, isTestState), { version: 2 });
});

test('rejects corrupt state without replacing its contents', () => {
  const filePath = createStatePath();
  const corruptContents = '{"version":';
  fs.writeFileSync(filePath, corruptContents);

  assert.throws(() => readJsonState(filePath, isTestState), SyntaxError);
  assert.equal(fs.readFileSync(filePath, 'utf-8'), corruptContents);
});

test('rejects valid JSON with an invalid state shape', () => {
  const filePath = createStatePath();
  fs.writeFileSync(filePath, JSON.stringify({ complaints: 'not-an-array' }));

  assert.throws(
    () => readJsonState(filePath, isTestState),
    /invalid structure/
  );
});
