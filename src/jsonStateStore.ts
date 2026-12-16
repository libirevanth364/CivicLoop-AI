import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';

export function readJsonState<T>(
  filePath: string,
  isValid: (value: unknown) => value is T
): T | undefined {
  if (!fs.existsSync(filePath)) {
    return undefined;
  }

  const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  if (!isValid(parsed)) {
    throw new Error('State file has an invalid structure.');
  }
  return parsed;
}

export function writeJsonState(filePath: string, value: unknown): void {
  const directory = path.dirname(filePath);
  const temporaryFile = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(
    temporaryFile,
    JSON.stringify(value, null, 2),
    { encoding: 'utf-8', flag: 'wx', mode: 0o600 }
  );
  fs.renameSync(temporaryFile, filePath);
}
