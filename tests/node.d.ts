// The two Node calls the tests use, so the project needs no extra type package.
declare module 'node:fs/promises' { export function readFile(path: string): Promise<Uint8Array> }
declare module 'node:path' { export function join(...parts: string[]): string }
declare const __dirname: string;
declare const process: { env: Record<string, string | undefined> };
