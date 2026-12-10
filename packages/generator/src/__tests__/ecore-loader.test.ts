import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EClass, EcorePackageImpl, EDataType, EReference } from '@typemf/core';
import { loadEcorePackage } from '../ecore-loader.js';
import { generate } from '../generate.js';
import { typescriptTemplateSet } from '../typescript-template-set.js';
import { generateModule } from './generated-module.js';

/** A small .ecore file in EMF's XMI conventions (name-based fragments, xsi:type). */
const SAMPLE_ECORE = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0"
    xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="library" nsURI="https://typemf.dev/test/library" nsPrefix="lib">
  <eClassifiers xsi:type="ecore:EDataType" name="EString"/>
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="title" eType="#//EString"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="AudioBook" eSuperTypes="#//Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="narrator" eType="#//EString"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Library">
    <eStructuralFeatures xsi:type="ecore:EReference" name="books" upperBound="-1"
        eType="#//Book" containment="true"/>
  </eClassifiers>
</ecore:EPackage>
`;

describe('loadEcorePackage', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'typemf-ecore-loader-test-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('loads package properties, classes, inheritance and containment references', async () => {
    const path = join(dir, 'library.ecore');
    await writeFile(path, SAMPLE_ECORE, 'utf-8');

    const pkg = await loadEcorePackage(path);

    expect(pkg.getName()).toBe('library');
    expect(pkg.getNsURI()).toBe('https://typemf.dev/test/library');
    expect(pkg.getNsPrefix()).toBe('lib');

    const book = pkg.getEClassifier('Book')!;
    expect(book.getName()).toBe('Book');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bookClass = book as any;
    expect(
      bookClass
        .getEStructuralFeatures()
        .toArray()
        .map((f: { getName(): string }) => f.getName())
    ).toContain('title');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const audioBook = pkg.getEClassifier('AudioBook') as any;
    expect(audioBook.getESuperTypes().toArray()).toContain(book);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const library = pkg.getEClassifier('Library') as any;
    const booksRef = library
      .getEStructuralFeatures()
      .toArray()
      .find((f: { getName(): string }) => f.getName() === 'books');
    expect(booksRef.isMany()).toBe(true);
    expect(booksRef.isContainment()).toBe(true);
    expect(booksRef.getEType()).toBe(book);
  });

  it("gives features and data types that leave out a flag Ecore's default value (#51)", async () => {
    const path = join(dir, 'library.ecore');
    await writeFile(path, SAMPLE_ECORE, 'utf-8');

    const pkg = await loadEcorePackage(path);

    const title = (pkg.getEClassifier('Book') as EClass).getEStructuralFeature('title')!;
    expect(title.isChangeable()).toBe(true);
    expect(title.isOrdered()).toBe(true);
    expect(title.isUnique()).toBe(true);
    expect(title.getUpperBound()).toBe(1);
    const books = (pkg.getEClassifier('Library') as EClass).getEReferences().get(0);
    expect(books.isResolveProxies()).toBe(true);
    expect(books.isChangeable()).toBe(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((pkg.getEClassifier('EString') as any).isSerializable()).toBe(true);
  });

  it('throws for a missing file', async () => {
    await expect(loadEcorePackage(join(dir, 'does-not-exist.ecore'))).rejects.toThrow();
  });
});

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

describe('loadEcorePackage - unique and ordered (#34)', () => {
  it('keeps unique="false" and ordered="false" of features', async () => {
    const pkg = await loadEcorePackage(join(FIXTURES, 'lists.ecore'));

    const expression = pkg.getEClassifier('Expression') as EClass;
    const operators = expression.getEStructuralFeature('operators')!;
    const tags = expression.getEStructuralFeature('tags')!;
    expect(operators.isUnique()).toBe(false);
    expect(operators.isOrdered()).toBe(true);
    expect(tags.isUnique()).toBe(true);
    expect(tags.isOrdered()).toBe(false);
  });

  it('keeps unique="false" and ordered="false" of operations and parameters', async () => {
    const pkg = await loadEcorePackage(join(FIXTURES, 'flags.ecore'));

    const find = (pkg.getEClassifier('Node') as EClass).getEOperations().get(0);
    expect(find.isUnique()).toBe(false);
    expect(find.isOrdered()).toBe(false);
    expect(find.getLowerBound()).toBe(1);
    expect(find.getUpperBound()).toBe(-1);
    const keys = find.getEParameters().get(0);
    expect(keys.isUnique()).toBe(false);
    expect(keys.isOrdered()).toBe(false);
  });

  it('keeps serializable="false", interface="true", resolveProxies="false" and eKeys', async () => {
    const pkg = await loadEcorePackage(join(FIXTURES, 'flags.ecore'));

    expect((pkg.getEClassifier('Blob') as EDataType).isSerializable()).toBe(false);
    expect((pkg.getEClassifier('Color') as EDataType).isSerializable()).toBe(false);
    const named = pkg.getEClassifier('Named') as EClass;
    expect(named.isInterface()).toBe(true);
    expect(named.isAbstract()).toBe(true);
    const node = pkg.getEClassifier('Node') as EClass;
    expect(node.isInterface()).toBe(false);
    const children = node.getEStructuralFeature('children') as EReference;
    const links = node.getEStructuralFeature('links') as EReference;
    expect(children.isResolveProxies()).toBe(false);
    expect(children.getEKeys().toArray()).toEqual([named.getEStructuralFeature('name')]);
    expect(links.isResolveProxies()).toBe(false);
    expect(links.isUnique()).toBe(false);
    expect(links.isOrdered()).toBe(false);
    expect(links.getEKeys().isEmpty()).toBe(true);
  });
});

const ECORE_TYPES_ECORE = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0"
    xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="library" nsURI="https://typemf.dev/test/library" nsPrefix="lib">
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="title" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="pages">
      <eType xsi:type="ecore:EDataType" href="http://www.eclipse.org/emf/2002/Ecore#//EInt"/>
    </eStructuralFeatures>
  </eClassifiers>
</ecore:EPackage>
`;

describe('loadEcorePackage - references to Ecore classifiers', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'typemf-ecore-loader-test-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("resolves Ecore's data types in attribute and element notation, and generates their TypeScript types", async () => {
    const path = join(dir, 'library.ecore');
    await writeFile(path, ECORE_TYPES_ECORE, 'utf-8');

    const pkg = await loadEcorePackage(path);
    const book = pkg.getEClassifier('Book') as EClass;

    expect(book.getEStructuralFeature('title')!.getEType()).toBe(EcorePackageImpl.eINSTANCE.getEString());
    expect(book.getEStructuralFeature('pages')!.getEType()).toBe(EcorePackageImpl.eINSTANCE.getEInt());

    const files = generate(pkg, typescriptTemplateSet, {});
    const content = (name: string) => files.find((f) => f.path.endsWith(name))!.content;
    expect(content('types/Book.ts')).toContain('getTitle(): string | undefined;');
    expect(content('types/Book.ts')).toContain('getPages(): number;');
    expect(content('impl/LibraryPackageImpl.ts')).toContain('setEType(EcorePackageImpl.eINSTANCE.getEString())');
  });

  it("keeps Ecore's EObject as the type of a reference (#87)", async () => {
    const path = join(dir, 'anyref.ecore');
    await writeFile(
      path,
      `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="anyref" nsURI="https://example.org/anyref" nsPrefix="anyref">
  <eClassifiers xsi:type="ecore:EClass" name="Holder">
    <eStructuralFeatures xsi:type="ecore:EReference" name="anything" upperBound="-1"
        eType="ecore:EClass http://www.eclipse.org/emf/2002/Ecore#//EObject"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="owned" containment="true">
      <eType xsi:type="ecore:EClass" href="http://www.eclipse.org/emf/2002/Ecore#//EObject"/>
    </eStructuralFeatures>
  </eClassifiers>
</ecore:EPackage>`,
      'utf-8'
    );

    const holder = (await loadEcorePackage(path)).getEClassifier('Holder') as EClass;

    expect(holder.getEStructuralFeature('anything')!.getEType()).toBe(EcorePackageImpl.eINSTANCE.getEObject());
    expect(holder.getEStructuralFeature('owned')!.getEType()).toBe(EcorePackageImpl.eINSTANCE.getEObject());
  });

  it('throws for a reference to a classifier outside this package and Ecore', async () => {
    const path = join(dir, 'library.ecore');
    await writeFile(
      path,
      ECORE_TYPES_ECORE.replace('http://www.eclipse.org/emf/2002/Ecore#//EString', 'https://example.org/other#//Text'),
      'utf-8'
    );

    await expect(loadEcorePackage(path)).rejects.toThrow(/https:\/\/example\.org\/other: Cannot be read/);
  });
});

describe('loadEcorePackage - what it passes on to the generator (#28)', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'typemf-ecore-loader-test-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /** Writes the package `name` to `<name>.ecore` and returns the path. */
  async function write(name: string, content: string): Promise<string> {
    const path = join(dir, `${name}.ecore`);
    await writeFile(
      path,
      `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="${name}" nsURI="https://example.org/${name}" nsPrefix="${name}">${content}</ecore:EPackage>`,
      'utf-8'
    );
    return path;
  }

  it('names every problem, with its file', async () => {
    await write('b', `<eClassifiers xsi:type="ecore:EClass" name="B" eSuperTypes="#//Nope"/>`);
    const path = await write(
      'a',
      `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="b.ecore#//B missing.ecore#//M"/>`
    );

    await expect(loadEcorePackage(path)).rejects.toThrow(
      /^Cannot load '.*a\.ecore':\n(?=[^]*- file:.*missing\.ecore: Cannot be read)(?=[^]*- file:.*b\.ecore: .*#\/\/Nope)/
    );
  });

  it('loads files that refer to each other (#37)', async () => {
    const path = await write('a', `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="b.ecore#//B"/>`);
    await write(
      'b',
      `<eClassifiers xsi:type="ecore:EClass" name="B"><eStructuralFeatures xsi:type="ecore:EReference" name="a" eType="ecore:EClass a.ecore#//A"/></eClassifiers>`
    );

    const pkg = await loadEcorePackage(path);

    const a = pkg.getEClassifier('A') as EClass;
    const b = a.getESuperTypes().get(0)!;
    expect(b.getName()).toBe('B');
    expect(b.getEStructuralFeature('a')!.getEType() === a).toBe(true);
  });

  it('accepts two files that refer to the same one', async () => {
    await write('c', `<eClassifiers xsi:type="ecore:EClass" name="C"/>`);
    await write('b', `<eClassifiers xsi:type="ecore:EClass" name="B" eSuperTypes="c.ecore#//C"/>`);
    const path = await write(
      'a',
      `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="b.ecore#//B c.ecore#//C"/>`
    );

    const a = (await loadEcorePackage(path)).getEClassifier('A') as EClass;

    expect(a.getESuperTypes().map((c) => c.getName())).toEqual(['B', 'C']);
  });

  it('keeps exceptions, bounds of type parameters and subpackages', async () => {
    const path = await write(
      'a',
      `<eClassifiers xsi:type="ecore:EClass" name="A">
        <eTypeParameters name="T"><eBounds eClassifier="#//A"/></eTypeParameters>
        <eOperations name="run" eExceptions="#//Failure"/>
      </eClassifiers>
      <eClassifiers xsi:type="ecore:EDataType" name="Failure" instanceClassName="java.lang.Exception"/>
      <eSubpackages name="sub" nsURI="https://example.org/sub" nsPrefix="sub"/>`
    );

    const pkg = await loadEcorePackage(path);

    const a = pkg.getEClassifier('A') as EClass;
    expect(a.getEOperations().get(0).getEExceptions().toArray()).toEqual([pkg.getEClassifier('Failure')]);
    expect(a.getETypeParameters().get(0).getEBounds().get(0).getEClassifier()).toBe(a);
    expect(pkg.getESubpackages().map((p) => p.getName())).toEqual(['sub']);
  });

  it('generates a class with a generic supertype as a subclass', async () => {
    const path = await write(
      'a',
      `<eClassifiers xsi:type="ecore:EClass" name="Component"/>
      <eClassifiers xsi:type="ecore:EClass" name="Function"><eGenericSuperTypes eClassifier="#//Component"/></eClassifiers>`
    );

    const files = generate(await loadEcorePackage(path), typescriptTemplateSet, {});

    const content = (name: string) => files.find((f) => f.path.endsWith(name))!.content;
    expect(content('types/Function.ts')).toContain('export interface Function extends Component');
    expect(content('impl/FunctionImpl.ts')).toContain('extends ComponentImpl');
  });

  it("keeps Ecore's EObject as a generic supertype, as EMF (#36)", async () => {
    const path = await write(
      'a',
      `<eClassifiers xsi:type="ecore:EClass" name="A"><eGenericSuperTypes eClassifier="ecore:EClass http://www.eclipse.org/emf/2002/Ecore#//EObject"/></eClassifiers>`
    );

    const pkg = await loadEcorePackage(path);

    const a = pkg.getEClassifier('A') as EClass;
    expect(
      a
        .getESuperTypes()
        .toArray()
        .map((c) => c.getName())
    ).toEqual(['EObject']);
    const files = generate(pkg, typescriptTemplateSet, {});
    const content = (name: string) => files.find((f) => f.path.endsWith(name))!.content;
    expect(content('types/A.ts')).toContain('export interface A extends EObject {');
    expect(content('impl/AImpl.ts')).toContain('export class AImpl extends EObjectImpl implements A {');
  });

  it('generates code that compiles for a type parameter bound by a class with type parameters', async () => {
    const path = await write(
      'a',
      `<eClassifiers xsi:type="ecore:EClass" name="Component">
        <eTypeParameters name="T"><eBounds eClassifier="#//Component"><eTypeArguments eTypeParameter="#//Component/T"/></eBounds></eTypeParameters>
        <eStructuralFeatures xsi:type="ecore:EReference" name="next"><eGenericType eTypeParameter="#//Component/T"/></eStructuralFeatures>
        <eStructuralFeatures xsi:type="ecore:EReference" name="all" upperBound="-1"><eGenericType eTypeParameter="#//Component/T"/></eStructuralFeatures>
        <eOperations name="init">
          <eGenericType eTypeParameter="#//Component/T"/>
          <eParameters name="p"><eGenericType eTypeParameter="#//Component/T"/></eParameters>
        </eOperations>
      </eClassifiers>`
    );

    const generated = await generateModule(await loadEcorePackage(path));
    try {
      expect(generated.content('types/Component.ts')).toContain('getNext(): Component | undefined;');
      expect(generated.typeErrors()).toBe('');
    } finally {
      await generated.dispose();
    }
  });

  it('generates a reference typed by a type parameter as one to EObject', async () => {
    const path = await write(
      'a',
      `<eClassifiers xsi:type="ecore:EClass" name="Box"><eTypeParameters name="T"/>
        <eStructuralFeatures xsi:type="ecore:EReference" name="content"><eGenericType eTypeParameter="#//Box/T"/></eStructuralFeatures>
      </eClassifiers>`
    );

    const files = generate(await loadEcorePackage(path), typescriptTemplateSet, {});

    expect(files.find((f) => f.path.endsWith('types/Box.ts'))!.content).toContain('getContent(): EObject | undefined;');
  });
});
