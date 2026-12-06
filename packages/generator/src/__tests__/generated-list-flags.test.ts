import { EClass, EcorePackageImpl, EPackage } from '@typemf/core';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEcorePackage } from '../ecore-loader.js';
import { generate } from '../generate.js';
import { typescriptTemplateSet } from '../typescript-template-set.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

void EcorePackageImpl.eINSTANCE;

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

/** Generates `pkg` into `dir`, transpiles every file and returns the paths of the JavaScript files by generated path. */
async function emit(pkg: EPackage, dir: string): Promise<Map<string, string>> {
  const jsPaths = new Map<string, string>();
  for (const file of generate(pkg, typescriptTemplateSet, {})) {
    const tsPath = join(dir, file.path);
    const jsPath = tsPath.replace(/\.ts$/, '.js');
    const { outputText } = ts.transpileModule(file.content, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    await mkdir(dirname(jsPath), { recursive: true });
    await writeFile(tsPath, file.content, 'utf-8');
    await writeFile(jsPath, outputText, 'utf-8');
    jsPaths.set(file.path, jsPath);
  }
  return jsPaths;
}

describe('generated code for a .ecore file with unique="false" and ordered="false" (#34)', () => {
  let dir: string;
  let lists: Map<string, string>;
  let flags: Map<string, string>;

  beforeAll(async () => {
    dir = await mkdtemp(join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), '.tmp-generated-'));
    lists = await emit(await loadEcorePackage(join(FIXTURES, 'lists.ecore')), join(dir, 'lists'));
    flags = await emit(await loadEcorePackage(join(FIXTURES, 'flags.ecore')), join(dir, 'flags'));
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const listsPackage = async (): Promise<any> =>
    (await import(lists.get('impl/ListsPackageImpl.ts')!)).ListsPackageImpl.eINSTANCE;
  const flagsPackage = async (): Promise<any> =>
    (await import(flags.get('impl/FlagsPackageImpl.ts')!)).FlagsPackageImpl.eINSTANCE;

  it('type-checks', () => {
    const tsFiles = [...lists.values(), ...flags.values()].map((p) => p.replace(/\.js$/, '.ts'));
    const program = ts.createProgram(tsFiles, {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      strict: true,
      skipLibCheck: true,
      noEmit: true,
    });
    const diagnostics = ts.getPreEmitDiagnostics(program);
    const formatted = ts.formatDiagnostics(diagnostics, {
      getCurrentDirectory: () => dir,
      getCanonicalFileName: (f) => f,
      getNewLine: () => '\n',
    });
    expect(diagnostics, formatted).toHaveLength(0);
  });

  it('reports the flags of the features in the generated package', async () => {
    const pkg = await listsPackage();
    expect(pkg.getExpression_Operators().isUnique()).toBe(false);
    expect(pkg.getExpression_Operators().isOrdered()).toBe(true);
    expect(pkg.getExpression_Tags().isUnique()).toBe(true);
    expect(pkg.getExpression_Tags().isOrdered()).toBe(false);
  });

  it('accepts duplicates in the list of a unique="false" attribute', async () => {
    const pkg = await listsPackage();
    const expression = pkg.getEFactoryInstance().createExpression();
    const operators = expression.getOperators();

    expect(operators.add('+')).toBe(true);
    expect(operators.add('+')).toBe(true);
    expect(operators.toArray()).toEqual(['+', '+']);
    operators.addAt(0, '+');
    expect(operators.toArray()).toEqual(['+', '+', '+']);

    expression.eSet(pkg.getExpression_Operators(), ['-', '-', '*']);
    expect(expression.getOperators().toArray()).toEqual(['-', '-', '*']);
  });

  it('still rejects duplicates in the list of a unique attribute', async () => {
    const expression = (await listsPackage()).getEFactoryInstance().createExpression();
    const tags = expression.getTags();

    expect(tags.add('a')).toBe(true);
    expect(tags.add('a')).toBe(false);
    expect(tags.toArray()).toEqual(['a']);
  });

  it('reports the flags and bounds of operations and parameters in the generated package', async () => {
    const find = (await flagsPackage()).getNode().getEOperations().get(0);
    expect(find.isUnique()).toBe(false);
    expect(find.isOrdered()).toBe(false);
    expect(find.getLowerBound()).toBe(1);
    expect(find.getUpperBound()).toBe(-1);
    const keys = find.getEParameters().get(0);
    expect(keys.isUnique()).toBe(false);
    expect(keys.isOrdered()).toBe(false);
    expect(keys.getUpperBound()).toBe(-1);
  });

  it('reports serializable, interface, resolveProxies and eKeys in the generated package', async () => {
    const pkg = await flagsPackage();
    expect(pkg.getBlob().isSerializable()).toBe(false);
    expect(pkg.getColor().isSerializable()).toBe(false);
    expect(pkg.getNamed().isInterface()).toBe(true);
    expect(pkg.getNamed().isAbstract()).toBe(true);
    expect(pkg.getNode().isInterface()).toBe(false);
    expect(pkg.getNode_Children().isResolveProxies()).toBe(false);
    expect(pkg.getNode_Children().getEKeys().toArray()).toEqual([pkg.getNamed_Name()]);
    expect(pkg.getNode_Links().isResolveProxies()).toBe(false);
    expect(pkg.getNode_Links().isUnique()).toBe(false);
    expect(pkg.getNode_Links().isOrdered()).toBe(false);
    expect(pkg.getNode_Links().getEKeys().isEmpty()).toBe(true);
  });
});

describe('generated code for an interface that is not abstract (#34)', () => {
  // EMF's Diagnostician rejects such a class in a .ecore file, so the flag is changed after loading.
  it('makes the class abstract and gives the factory no create method for it, as EMF', async () => {
    const pkg = await loadEcorePackage(join(FIXTURES, 'flags.ecore'));
    (pkg.getEClassifier('Named') as EClass).setAbstract(false);

    const files = generate(pkg, typescriptTemplateSet, {});
    const content = (name: string) => files.find((f) => f.path === name)!.content;
    expect(content('impl/FlagsPackageImpl.ts')).toMatch(
      /this\._Named\.setAbstract\(true\);\s*this\._Named\.setInterface\(true\);/
    );
    expect(content('impl/FlagsFactoryImpl.ts')).not.toContain('createNamed');
    expect(content('impl/FlagsFactoryImpl.ts')).toContain('createNode');
  });
});
