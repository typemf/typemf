import { EClass, EPackageImpl, EcorePackageImpl, URI } from '@typemf/core';
import { NodeFileUriConverter } from '@typemf/node';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { registerMappedPackages } from '../register-mapped-packages.js';
import { TypeMfRuntime } from '../typemf-runtime.js';

// Ecore must be initialized before metaclass instances can be created.
void EcorePackageImpl.eINSTANCE;

const ECORE = 'http://www.eclipse.org/emf/2002/Ecore';
const ns = (name: string) => `https://example.org/${name}`;
const NAME = `<eStructuralFeatures xsi:type="ecore:EAttribute" name="name" eType="ecore:EDataType ${ECORE}#//EString"/>`;

const ecore = (name: string, content: string) => `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="${ECORE}" name="${name}" nsURI="${ns(name)}" nsPrefix="${name}">${content}</ecore:EPackage>`;

const instance = (pkg: string, className: string) => `<?xml version="1.0" encoding="UTF-8"?>
<${pkg}:${className} xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:${pkg}="${ns(pkg)}" name="hello"/>`;

describe('registerMappedPackages', () => {
  let dir: string;
  let runtime: TypeMfRuntime;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'typemf-mappings-'));
    runtime = new TypeMfRuntime();
    runtime.uriConverterRegistry.register(new NodeFileUriConverter());
  });

  afterEach(() => rm(dir, { recursive: true, force: true }));

  async function write(file: string, text: string): Promise<void> {
    await mkdir(dirname(join(dir, file)), { recursive: true });
    await writeFile(join(dir, file), text, 'utf-8');
  }
  const uri = (file: string) => URI.createFileURI(join(dir, file));
  /** Registers the files `<name>.ecore`, each mapped for the package of that name. */
  const register = (...names: string[]) =>
    registerMappedPackages(
      names.map((name) => ({ nsURI: ns(name), uri: uri(`${name}.ecore`) })),
      runtime
    );
  /** Loads an instance of `className` with the packages of the runtime, and returns its `name`. */
  async function nameOfInstance(pkg: string, className: string): Promise<unknown> {
    await write('model.xmi', instance(pkg, className));
    const resource = (await runtime.createResourceSet().getResource(uri('model.xmi'), true))!;
    expect(resource.getWarnings()).toEqual([]);
    const root = resource.getContents().get(0);
    return root.eGet(root.eClass().getEStructuralFeature('name')!);
  }

  it('makes the instances of a mapped package loadable', async () => {
    await write(
      'library.ecore',
      ecore('library', `<eClassifiers xsi:type="ecore:EClass" name="Book">${NAME}</eClassifiers>`)
    );

    expect(await register('library')).toEqual([]);

    expect(await nameOfInstance('library', 'Book')).toBe('hello');
  });

  it('registers subpackages and the packages of files it refers to', async () => {
    await write('b.ecore', ecore('b', `<eClassifiers xsi:type="ecore:EClass" name="B">${NAME}</eClassifiers>`));
    await write(
      'a.ecore',
      ecore(
        'a',
        `<eSubpackages name="sub" nsURI="${ns('sub')}" nsPrefix="sub"><eClassifiers xsi:type="ecore:EClass" name="S" eSuperTypes="b.ecore#//B"/></eSubpackages>`
      )
    );

    expect(await register('a')).toEqual([]);

    expect(await nameOfInstance('sub', 'S')).toBe('hello');
    expect(await nameOfInstance('b', 'B')).toBe('hello');
  });

  it.each([
    ['a', 'b'],
    ['b', 'a'],
  ])('resolves references by nsURI when %s is mapped before %s', async (...names) => {
    await write('a.ecore', ecore('a', `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="${ns('b')}#//B"/>`));
    await write('b.ecore', ecore('b', `<eClassifiers xsi:type="ecore:EClass" name="B">${NAME}</eClassifiers>`));

    expect(await register(...names)).toEqual([]);

    expect(await nameOfInstance('a', 'A')).toBe('hello');
  });

  it('takes a mapped file rather than one that another file refers to', async () => {
    await write(
      'a.ecore',
      ecore('a', `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="copy/b.ecore#//B"/>`)
    );
    await write('copy/b.ecore', ecore('b', `<eClassifiers xsi:type="ecore:EClass" name="B"/>`));
    await write('b.ecore', ecore('b', `<eClassifiers xsi:type="ecore:EClass" name="B">${NAME}</eClassifiers>`));

    await register('a', 'b');

    const b = runtime.packageRegistry.getPackage(ns('b'))!.getEClassifier('B') as EClass;
    expect(b.getEStructuralFeature('name')).toBeDefined();
  });

  it('refers to a registered package by its nsURI', async () => {
    await write('b.ecore', ecore('b', `<eClassifiers xsi:type="ecore:EClass" name="B"/>`));
    await register('b');
    const b = runtime.packageRegistry.getPackage(ns('b'))!;
    await write('a.ecore', ecore('a', `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="${ns('b')}#//B"/>`));

    expect(await register('a')).toEqual([]);

    const a = runtime.packageRegistry.getPackage(ns('a'))!.getEClassifier('A') as EClass;
    expect(a.getESuperTypes().get(0)).toBe(b.getEClassifier('B'));
  });

  it('keeps a package that is already registered, with a warning', async () => {
    const generated = new EPackageImpl();
    generated.setNsURI(ns('a'));
    runtime.packageRegistry.register(generated);
    await write('a.ecore', ecore('a', ''));
    const warning = `a package is already registered for '${ns('a')}' - ignoring ${uri('a.ecore').toString()}`;

    expect(await register('a')).toEqual([warning]);
    // Also if the setting maps another nsURI than the file has.
    expect(await registerMappedPackages([{ nsURI: ns('other'), uri: uri('a.ecore') }], runtime)).toEqual([
      expect.stringContaining(`the package's nsURI is '${ns('a')}', not '${ns('other')}'`),
      warning,
    ]);

    expect(runtime.packageRegistry.getPackage(ns('a'))).toBe(generated);
  });

  it('registers a package under its own nsURI, and warns if the setting maps another', async () => {
    await write('a.ecore', ecore('a', ''));

    const warnings = await registerMappedPackages([{ nsURI: ns('other'), uri: uri('a.ecore') }], runtime);

    expect(warnings).toEqual([
      `${uri('a.ecore').toString()}: the package's nsURI is '${ns('a')}', not '${ns('other')}' as in the setting - '${ns('other')}' stays missing`,
    ]);
    expect(runtime.packageRegistry.containsPackage(ns('a'))).toBe(true);
    expect(runtime.packageRegistry.containsPackage(ns('other'))).toBe(false);
  });

  it('returns the problems, and registers what can be used', async () => {
    await write(
      'b.ecore',
      ecore('b', `<eClassifiers xsi:type="ecore:EClass" name="B" eSuperTypes="#//Nope">${NAME}</eClassifiers>`)
    );
    await write('c.ecore', ecore('c', '').replace(` nsURI="${ns('c')}"`, ''));

    const warnings = await register('missing', 'b', 'c');

    expect(warnings).toEqual([
      expect.stringContaining(`${uri('missing.ecore').toString()}: Cannot be read`),
      expect.stringContaining(`${uri('b.ecore').toString()}: Unresolved same-document reference '#//Nope'`),
      `${uri('c.ecore').toString()}: the package has no nsURI`,
    ]);
    expect(await nameOfInstance('b', 'B')).toBe('hello');
  });
});
