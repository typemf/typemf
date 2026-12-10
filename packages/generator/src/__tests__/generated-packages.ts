import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect } from 'vitest';
import { loadEcorePackage } from '../ecore-loader.js';
import { generate } from '../generate.js';
import { GeneratedFile } from '../generated-file.js';
import { typescriptTemplateSet } from '../typescript-template-set.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- the generated packages are loaded at run time */

/** The nsURI of the test package `name`. */
export const testNsURI = (name: string) => `https://typemf.dev/test/${name}`;

/** A `.ecore` document of the package `name` with the classifiers `body`. */
export const ecoreFile = (name: string, body: string) => `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="${name}" nsURI="${testNsURI(name)}" nsPrefix="${name}">
${body}
</ecore:EPackage>
`;

export const ESTRING = 'ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString';
export const EINT = 'ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EInt';

/** A temporary folder inside packages/generator, so that the generated imports resolve `@typemf/core`. */
export const makeTestDir = (prefix: string) =>
  mkdtemp(join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), prefix));

export const removeTestDir = (dir: string) => rm(dir, { recursive: true, force: true });

/**
 * Writes the `.ecore` files `models` (name → content) into `dir`, generates each one with a
 * `package-imports` entry for every other, type-checks the TypeScript and writes the transpiled
 * JavaScript into `copies` folders, so that each copy has its own module instances. Returns the
 * copies' folders. `moreImports` adds `package-imports` entries per model, such as one for a
 * subpackage of another model.
 */
export async function generatePackages(
  dir: string,
  models: Record<string, string>,
  copies: string[],
  moreImports: Record<string, Record<string, string>> = {}
): Promise<string[]> {
  const names = Object.keys(models);
  for (const name of names) await writeFile(join(dir, `${name}.ecore`), models[name]!, 'utf-8');
  const tsPaths: string[] = [];
  const generated = new Map<string, GeneratedFile[]>();
  for (const name of names) {
    const imports = {
      ...Object.fromEntries(names.filter((other) => other !== name).map((other) => [testNsURI(other), `../${other}`])),
      ...moreImports[name],
    };
    const files = generate(await loadEcorePackage(join(dir, `${name}.ecore`)), typescriptTemplateSet, {
      'package-imports': imports,
    });
    generated.set(name, files);
    for (const file of files) {
      const path = join(dir, 'ts', name, file.path);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, file.content, 'utf-8');
      tsPaths.push(path);
    }
  }
  const program = ts.createProgram(tsPaths, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    noUncheckedIndexedAccess: true,
    skipLibCheck: true,
    noEmit: true,
  });
  expect(ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))).toEqual(
    []
  );
  for (const copy of copies) {
    for (const [name, files] of generated) {
      for (const file of files) {
        const path = join(dir, copy, name, file.path.replace(/\.ts$/, '.js'));
        await mkdir(dirname(path), { recursive: true });
        const { outputText } = ts.transpileModule(file.content, {
          compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
        });
        await writeFile(path, outputText, 'utf-8');
      }
    }
  }
  return copies.map((copy) => join(dir, copy));
}

const ucfirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The generated module `file` (a path without extension inside the package) of package `name` in `folder`. */
export const generatedModule = (folder: string, name: string, file: string): Promise<any> =>
  import(join(folder, name, `${file}.js`));

/** The generated package class of package `name` in `folder`. */
export const packageOf = async (folder: string, name: string): Promise<any> => {
  const className = `${ucfirst(name)}PackageImpl`;
  return (await generatedModule(folder, name, `impl/${className}`))[className];
};

/** `toBe` for Ecore objects: a failure names the check instead of printing the metamodel. */
export const same = (actual: unknown, expected: unknown, what: string) => expect(actual === expected, what).toBe(true);
