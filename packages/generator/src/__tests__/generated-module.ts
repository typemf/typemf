import { EPackage } from '@typemf/core';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { loadEcorePackage } from '../ecore-loader.js';
import type { GeneratedFile } from '../generated-file.js';
import { generate } from '../generate.js';
import { typescriptTemplateSet } from '../typescript-template-set.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** The code generated for a package, written to a temporary folder and transpiled. */
export interface GeneratedModule {
  /** The temporary folder. */
  readonly dir: string;
  readonly files: GeneratedFile[];
  /** The content of the generated file `path`. */
  content(path: string): string;
  /** Imports the transpiled generated file `path`. */
  load(path: string): Promise<any>;
  /** The type errors of the generated code, formatted; empty when there are none. */
  typeErrors(): string;
  /** Deletes the temporary folder. */
  dispose(): Promise<void>;
}

/**
 * Generates `pkg` into a temporary folder inside packages/generator, so that the generated imports
 * resolve `@typemf/core` from this package's node_modules, and transpiles every file.
 */
export async function generateModule(pkg: EPackage, options: Record<string, unknown> = {}): Promise<GeneratedModule> {
  const dir = await mkdtemp(join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), '.tmp-generated-'));
  const files = generate(pkg, typescriptTemplateSet, options);
  const jsPaths = new Map<string, string>();
  for (const file of files) {
    const tsPath = join(dir, file.path);
    await mkdir(dirname(tsPath), { recursive: true });
    await writeFile(tsPath, file.content, 'utf-8');
    const jsPath = tsPath.replace(/\.ts$/, '.js');
    const { outputText } = ts.transpileModule(file.content, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    await writeFile(jsPath, outputText, 'utf-8');
    jsPaths.set(file.path, jsPath);
  }
  return {
    dir,
    files,
    content: (path) => {
      const file = files.find((f) => f.path === path);
      if (!file) throw new Error(`No generated file ${path}`);
      return file.content;
    },
    load: (path) => import(jsPaths.get(path)!),
    typeErrors: () => {
      const program = ts.createProgram(
        files.map((f) => join(dir, f.path)),
        {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          strict: true,
          noUncheckedIndexedAccess: true,
          esModuleInterop: true,
          skipLibCheck: true,
          noEmit: true,
        }
      );
      const diagnostics = ts.getPreEmitDiagnostics(program);
      return ts.formatDiagnostics(diagnostics, {
        getCurrentDirectory: () => dir,
        getCanonicalFileName: (f) => f,
        getNewLine: () => '\n',
      });
    },
    dispose: () => rm(dir, { recursive: true, force: true }),
  };
}

/** Loads the package of the .ecore document `xml`. */
export async function loadEcoreText(xml: string): Promise<EPackage> {
  const dir = await mkdtemp(join(tmpdir(), 'typemf-ecore-'));
  try {
    const path = join(dir, 'model.ecore');
    await writeFile(path, xml, 'utf-8');
    return await loadEcorePackage(path);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** A Switch of the generated package that records the cases it calls and returns no result. */
export async function recordingSwitch(
  generated: GeneratedModule,
  switchFile: string,
  switchClass: string
): Promise<{ recorder: any; calls: string[] }> {
  const Switch = (await generated.load(switchFile))[switchClass];
  const calls: string[] = [];
  const recorder = new Switch();
  for (const name of Object.getOwnPropertyNames(Switch.prototype)) {
    if (!name.startsWith('case') && name !== 'defaultCase') continue;
    recorder[name] = () => {
      calls.push(name);
      return undefined;
    };
  }
  return { recorder, calls };
}
