import {createHash} from 'node:crypto';
import {createReadStream, existsSync} from 'node:fs';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import type {ZodType, ZodTypeDef} from 'zod';
import {rel} from './paths';

export const readJson = async <T>(file: string, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> => {
  if (!existsSync(file)) throw new Error(`Không tìm thấy file: ${rel(file)}`);
  const raw = JSON.parse(await readFile(file, 'utf8'));
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.') || '(gốc)'}: ${i.message}`).join('\n');
    throw new Error(`File ${rel(file)} không hợp lệ:\n${issues}`);
  }
  return parsed.data;
};

export const writeJson = async (file: string, data: unknown) => {
  await mkdir(path.dirname(file), {recursive: true});
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
};

export const writeText = async (file: string, text: string) => {
  await mkdir(path.dirname(file), {recursive: true});
  await writeFile(file, text, 'utf8');
};

/** JSON chuẩn hóa (khóa sắp xếp) để băm ổn định. */
export const canonical = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
};

export const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');

export const sha256File = (file: string) =>
  new Promise<string>((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file)
      .on('data', (d) => h.update(d))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject);
  });

export const nowIso = () => new Date().toISOString();
