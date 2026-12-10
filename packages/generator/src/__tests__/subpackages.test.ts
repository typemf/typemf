import { ResourceSetImpl, URI } from '@typemf/core';
import { registerXmiFormat } from '@typemf/xmi';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEcorePackage } from '../ecore-loader.js';
import { generate } from '../generate.js';
import { typescriptTemplateSet } from '../typescript-template-set.js';
import { loadEcoreText } from './generated-module.js';
import {
  ecoreFile,
  EINT,
  ESTRING,
  generatedModule,
  generatePackages,
  makeTestDir,
  packageOf,
  removeTestDir,
  same,
  testNsURI,
} from './generated-packages.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- the generated packages are loaded at run time */

const outer = ecoreFile(
  'outer',
  `  <eClassifiers xsi:type="ecore:EClass" name="Run">
    <eStructuralFeatures xsi:type="ecore:EReference" name="records" upperBound="-1" eType="#//memory/Record" containment="true"/>
  </eClassifiers>
  <eSubpackages name="memory" nsURI="https://typemf.dev/test/outer/memory" nsPrefix="memory">
    <eClassifiers xsi:type="ecore:EClass" name="Record">
      <eStructuralFeatures xsi:type="ecore:EAttribute" name="id" eType="${EINT}"/>
      <eStructuralFeatures xsi:type="ecore:EAttribute" name="kind" eType="#//memory/Kind"/>
      <eStructuralFeatures xsi:type="ecore:EReference" name="run" eType="#//Run"/>
    </eClassifiers>
    <eClassifiers xsi:type="ecore:EEnum" name="Kind">
      <eLiterals name="Parent"/>
      <eLiterals name="Child" value="1"/>
    </eClassifiers>
  </eSubpackages>`
);

describe('subpackages (#35)', () => {
  let dir: string;
  let copies: string[];

  beforeAll(async () => {
    dir = await makeTestDir('.tmp-generated-');
    copies = await generatePackages(dir, { outer }, ['outerFirst', 'memoryFirst']);
  }, 60_000);

  afterAll(() => removeTestDir(dir));

  it('generates a subpackage into a folder of its own, typed from its parent', async () => {
    const run = await readFile(join(dir, 'ts', 'outer', 'types', 'Run.ts'), 'utf-8');
    expect(run).toMatch(/getRecords\(\): EList<Record>/);
    expect(run).toMatch(/from '\.\.\/memory\/types\/Record\.js'/);
    const record = await readFile(join(dir, 'ts', 'outer', 'memory', 'types', 'Record.ts'), 'utf-8');
    expect(record).toMatch(/getRun\(\): Run \| undefined/);
  });

  it.each([
    ['outerFirst', 'outer'],
    ['memoryFirst', 'memory'],
  ])('links the packages whichever is used first (%s)', async (copy) => {
    const folder = copies.find((c) => c.endsWith(copy))!;
    const memoryModule = await generatedModule(folder, 'outer', 'memory/impl/MemoryPackageImpl');
    const first = copy === 'outerFirst' ? await packageOf(folder, 'outer') : memoryModule.MemoryPackageImpl;
    void first.eINSTANCE;
    const outerPkg = (await packageOf(folder, 'outer')).eINSTANCE;
    const memoryPkg = memoryModule.MemoryPackageImpl.eINSTANCE;
    same(memoryPkg.getESuperPackage(), outerPkg, 'eSuperPackage');
    expect(outerPkg.getESubpackages().toArray()).toHaveLength(1);
    same(outerPkg.getESubpackages().get(0), memoryPkg, 'eSubpackages');
    same(outerPkg.getRun_Records().getEType(), memoryPkg.getRecord(), 'Run.records type');
    same(memoryPkg.getRecord_Run().getEType(), outerPkg.getRun(), 'Record.run type');
    expect(outerPkg.getRun().getClassifierID()).toBe(0);
    expect(memoryPkg.getRecord().getClassifierID()).toBe(0);
    expect(memoryPkg.getKind().getClassifierID()).toBe(1);
    const record: any = memoryPkg.getEFactoryInstance().create(memoryPkg.getRecord());
    const { Kind } = await generatedModule(folder, 'outer', 'memory/types/Kind');
    expect(record.getKind()).toBe(Kind.Parent);
    const runObj: any = outerPkg.getEFactoryInstance().create(outerPkg.getRun());
    runObj.getRecords().add(record);
    same(record.eContainer(), runObj, 'container');
  });
});

const sub = (name: string, nsURI: string, body: string) =>
  `<eSubpackages name="${name}" nsURI="${nsURI}" nsPrefix="${name}">\n${body}\n</eSubpackages>`;

/** A tree with nested subpackages, one without classifiers, and references in every direction. */
const lang = ecoreFile(
  'lang',
  `  <eClassifiers xsi:type="ecore:EClass" name="Program">
    <eStructuralFeatures xsi:type="ecore:EReference" name="statements" upperBound="-1" eType="#//syntax/Statement" containment="true"/>
  </eClassifiers>
  ${sub(
    'syntax',
    'https://typemf.dev/test/lang/syntax',
    `<eClassifiers xsi:type="ecore:EClass" name="Statement">
      <eStructuralFeatures xsi:type="ecore:EReference" name="leaf" eType="#//syntax/deep/Leaf"/>
    </eClassifiers>
    <eClassifiers xsi:type="ecore:EClass" name="Loop" eSuperTypes="#//syntax/Statement"/>
    ${sub(
      'deep',
      'https://typemf.dev/test/lang/syntax/deep',
      `<eClassifiers xsi:type="ecore:EClass" name="Leaf">
        <eStructuralFeatures xsi:type="ecore:EReference" name="program" eType="#//Program"/>
        <eStructuralFeatures xsi:type="ecore:EReference" name="module" eType="base.ecore#//Module"/>
      </eClassifiers>`
    )}`
  )}
  ${sub(
    'empty',
    'https://typemf.dev/test/lang/empty',
    sub(
      'inner',
      'https://typemf.dev/test/lang/empty/inner',
      `<eClassifiers xsi:type="ecore:EClass" name="Inner">
        <eStructuralFeatures xsi:type="ecore:EReference" name="statement" eType="#//syntax/Statement"/>
      </eClassifiers>`
    )
  )}`
);

/** Another file that refers into a subpackage of `lang`. */
const base = ecoreFile(
  'base',
  `  <eClassifiers xsi:type="ecore:EClass" name="Module">
    <eStructuralFeatures xsi:type="ecore:EReference" name="statement" eType="lang.ecore#//syntax/Statement"/>
  </eClassifiers>`
);

/** A root without classifiers. */
const top = ecoreFile(
  'top',
  `  ${sub(
    'a',
    'https://typemf.dev/test/top/a',
    `<eClassifiers xsi:type="ecore:EClass" name="A">
      <eStructuralFeatures xsi:type="ecore:EReference" name="b" eType="#//b/B"/>
    </eClassifiers>`
  )}
  ${sub('b', 'https://typemf.dev/test/top/b', '<eClassifiers xsi:type="ecore:EClass" name="B"/>')}`
);

describe('a tree of subpackages (#35)', () => {
  let dir: string;
  let folder: string;
  let deepFirst: string;

  beforeAll(async () => {
    dir = await makeTestDir('.tmp-generated-');
    const folders = await generatePackages(dir, { lang, base, top }, ['js', 'deepFirst'], {
      base: { 'https://typemf.dev/test/lang/syntax': '../lang/syntax' },
    });
    folder = folders[0]!;
    deepFirst = folders[1]!;
  }, 60_000);

  afterAll(() => removeTestDir(dir));

  const load = async (copy: string) => ({
    lang: (await packageOf(copy, 'lang')).eINSTANCE,
    syntax: (await generatedModule(copy, 'lang', 'syntax/impl/SyntaxPackageImpl')).SyntaxPackageImpl.eINSTANCE,
    deep: (await generatedModule(copy, 'lang', 'syntax/deep/impl/DeepPackageImpl')).DeepPackageImpl.eINSTANCE,
    empty: (await generatedModule(copy, 'lang', 'empty/impl/EmptyPackageImpl')).EmptyPackageImpl.eINSTANCE,
    inner: (await generatedModule(copy, 'lang', 'empty/inner/impl/InnerPackageImpl')).InnerPackageImpl.eINSTANCE,
    base: (await packageOf(copy, 'base')).eINSTANCE,
  });

  it('builds the tree as in the file, also from a package deep down', async () => {
    const deep = (await generatedModule(deepFirst, 'lang', 'syntax/deep/impl/DeepPackageImpl')).DeepPackageImpl
      .eINSTANCE;
    const p = await load(deepFirst);
    same(deep, p.deep, 'the same deep package');
    expect(p.lang.getESubpackages().toArray()).toEqual([p.syntax, p.empty]);
    expect(p.syntax.getESubpackages().toArray()).toEqual([p.deep]);
    expect(p.empty.getESubpackages().toArray()).toEqual([p.inner]);
    same(p.deep.getESuperPackage(), p.syntax, 'deep in syntax');
    same(p.inner.getESuperPackage(), p.empty, 'inner in empty');
    same(p.empty.getESuperPackage(), p.lang, 'empty in lang');
    expect(p.empty.getEClassifiers().size()).toBe(0);
    expect(p.inner.getNsURI()).toBe('https://typemf.dev/test/lang/empty/inner');
  });

  it('types the references between the packages, and from and to another file', async () => {
    const p = await load(folder);
    same(p.lang.getProgram_Statements().getEType(), p.syntax.getStatement(), 'Program.statements');
    same(p.syntax.getStatement_Leaf().getEType(), p.deep.getLeaf(), 'Statement.leaf');
    same(p.deep.getLeaf_Program().getEType(), p.lang.getProgram(), 'Leaf.program');
    same(p.deep.getLeaf_Module().getEType(), p.base.getModule(), 'Leaf.module');
    same(p.inner.getInner_Statement().getEType(), p.syntax.getStatement(), 'Inner.statement');
    same(p.base.getModule_Statement().getEType(), p.syntax.getStatement(), 'Module.statement');
    same(p.syntax.getLoop().getESuperTypes().get(0), p.syntax.getStatement(), 'Loop extends Statement');
    const leaf = await readFile(join(dir, 'ts', 'lang', 'syntax', 'deep', 'types', 'Leaf.ts'), 'utf-8');
    expect(leaf).toMatch(/from '\.\.\/\.\.\/\.\.\/\.\.\/base\/types\/Module\.js'/);
    expect(leaf).toMatch(/from '\.\.\/\.\.\/\.\.\/types\/Program\.js'/);
  });

  it('saves and loads objects of a subpackage through XMI', async () => {
    const p = await load(folder);
    const program: any = p.lang.getEFactoryInstance().create(p.lang.getProgram());
    program.getStatements().add(p.syntax.getEFactoryInstance().create(p.syntax.getLoop()));
    const resourceSet = new ResourceSetImpl();
    for (const pkg of [p.lang, p.syntax]) resourceSet.getPackageRegistry().register(pkg);
    registerXmiFormat(resourceSet.getResourceFactoryRegistry());
    const resource = resourceSet.createResource(URI.parse('mem:/model.xmi'));
    resource.getContents().add(program);
    const bytes = await resource.getSerializer().serialize([program], resource);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('xmlns:syntax="https://typemf.dev/test/lang/syntax"');
    expect(text).toContain('xsi:type="syntax:Loop"');
    const loaded = resourceSet.createResource(URI.parse('mem:/loaded.xmi'));
    const [copy] = (await loaded.getSerializer().deserialize(bytes, loaded)) as any[];
    same(copy.getStatements().get(0).eClass(), p.syntax.getLoop(), 'loaded Loop');
  });

  it('generates a root without classifiers', async () => {
    const topPkg = (await packageOf(folder, 'top')).eINSTANCE;
    const a = (await generatedModule(folder, 'top', 'a/impl/APackageImpl')).APackageImpl.eINSTANCE;
    const b = (await generatedModule(folder, 'top', 'b/impl/BPackageImpl')).BPackageImpl.eINSTANCE;
    expect(topPkg.getEClassifiers().size()).toBe(0);
    expect(topPkg.getESubpackages().toArray()).toEqual([a, b]);
    same(a.getA_B().getEType(), b.getB(), 'A.b');
  });
});

describe('subpackages that cannot be generated (#35)', () => {
  const generateText = async (body: string, name = 'model') =>
    generate(await loadEcoreText(ecoreFile(name, body)), typescriptTemplateSet);

  it.each([
    ['without nsURI', '<eSubpackages name="s" nsPrefix="s"/>', 'model/s: a subpackage needs an nsURI'],
    [
      'without nsPrefix',
      '<eSubpackages name="s" nsURI="https://typemf.dev/test/s"/>',
      'model/s: a subpackage needs an nsPrefix',
    ],
    [
      'with the same name',
      `${sub('s', 'https://typemf.dev/test/s1', '')}${sub('s', 'https://typemf.dev/test/s2', '')}`,
      "model: two subpackages are named 's'",
    ],
    [
      'with the same nsURI',
      `${sub('s', 'https://typemf.dev/test/model', '')}`,
      "model/s: the nsURI 'https://typemf.dev/test/model' is also the nsURI of model",
    ],
    [
      'with the package class of another',
      `${sub('model', 'https://typemf.dev/test/model/model', '')}`,
      'model/model: the package class ModelPackage has the name of the one of model, which is not supported yet',
    ],
  ])('stops for a subpackage %s', async (_, body, message) => {
    await expect(generateText(body)).rejects.toThrow(message);
  });

  it('stops for a subpackage without a name', async () => {
    await expect(generateText('<eSubpackages nsURI="https://typemf.dev/test/n" nsPrefix="n"/>')).rejects.toThrow(
      'a package with no name'
    );
  });

  it('stops when two files would have the same path but for case', async () => {
    await expect(
      generateText(
        `<eClassifiers xsi:type="ecore:EClass" name="TypesPackage"/>${sub('Types', 'https://typemf.dev/test/t', '')}`
      )
    ).rejects.toThrow(/two generated files would be '(T|t)ypes\/TypesPackage\.ts'/);
  });

  it('stops when two files would have the same path', async () => {
    await expect(
      generateText(
        `<eClassifiers xsi:type="ecore:EClass" name="TypesPackage"/>${sub('types', 'https://typemf.dev/test/t', '')}`
      )
    ).rejects.toThrow("two generated files would be 'types/TypesPackage.ts'");
  });
});

const IMPORT = 'https://typemf.dev/generator/import';
const GENERATOR = 'https://typemf.dev/generator';
const importOf = (type: string, from: string, internalFrom: string) =>
  `<eAnnotations source="${IMPORT}"><details key="type" value="${type}"/><details key="from" value="${from}"/><details key="internal-from" value="${internalFrom}"/></eAnnotations>`;

/** Supertypes, an opposite and classes of the same name between the packages of one file. */
const tree = ecoreFile(
  'tree',
  `  <eClassifiers xsi:type="ecore:EClass" name="Node">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="label" eType="${ESTRING}"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Top" eSuperTypes="#//s/Leaf">
    <eStructuralFeatures xsi:type="ecore:EReference" name="items" upperBound="-1" eType="#//s/Item" containment="true" eOpposite="#//s/Item/owner"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="record" eType="#//s/Record"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Record"/>
  ${sub(
    's',
    'https://typemf.dev/test/tree/s',
    `<eClassifiers xsi:type="ecore:EClass" name="Leaf" eSuperTypes="#//Node"/>
    <eClassifiers xsi:type="ecore:EClass" name="Item">
      <eStructuralFeatures xsi:type="ecore:EReference" name="owner" eType="#//Top" eOpposite="#//Top/items"/>
    </eClassifiers>
    <eClassifiers xsi:type="ecore:EClass" name="Record">
      <eStructuralFeatures xsi:type="ecore:EReference" name="other" eType="#//Record"/>
    </eClassifiers>`
  )}`
);

describe('classes across the packages of one file (#35)', () => {
  let dir: string;
  let copies: string[];

  beforeAll(async () => {
    dir = await makeTestDir('.tmp-generated-');
    copies = await generatePackages(dir, { tree }, ['treeFirst', 'sFirst']);
  }, 60_000);

  afterAll(() => removeTestDir(dir));

  it.each([['treeFirst'], ['sFirst']])(
    'extends classes of the parent and of a subpackage, with an opposite between them (%s)',
    async (copy) => {
      const folder = copies.find((c) => c.endsWith(copy))!;
      const sModule = await generatedModule(folder, 'tree', 's/impl/SPackageImpl');
      if (copy === 'sFirst') void sModule.SPackageImpl.eINSTANCE;
      const treePkg = (await packageOf(folder, 'tree')).eINSTANCE;
      const sPkg = sModule.SPackageImpl.eINSTANCE;
      same(sPkg.getLeaf().getESuperTypes().get(0), treePkg.getNode(), 'Leaf extends Node');
      same(treePkg.getTop().getESuperTypes().get(0), sPkg.getLeaf(), 'Top extends Leaf');
      same(treePkg.getTop_Items().getEOpposite(), sPkg.getItem_Owner(), 'Top.items opposite');
      same(treePkg.getTop_Record().getEType(), sPkg.getRecord(), 'Top.record');
      same(sPkg.getRecord_Other().getEType(), treePkg.getRecord(), 'Record.other');
      const top: any = treePkg.getEFactoryInstance().create(treePkg.getTop());
      top.setLabel('top');
      expect(top.getLabel()).toBe('top');
      const item: any = sPkg.getEFactoryInstance().create(sPkg.getItem());
      top.getItems().add(item);
      same(item.getOwner(), top, 'Item.owner');
    }
  );
});

describe('imports between the packages of one file (#35)', () => {
  let dir: string;

  beforeAll(async () => {
    dir = await makeTestDir('.tmp-subpackage-imports-');
  });

  afterAll(() => removeTestDir(dir));

  it('imports a data type and a mixed-in body of another package of the file from internal-from', async () => {
    const files = generate(
      await loadEcoreText(
        ecoreFile(
          'model',
          `  <eClassifiers xsi:type="ecore:EDataType" name="Money" instanceClassName="org.example.Money">
    <eAnnotations source="${GENERATOR}"><details key="type" value="Money"/></eAnnotations>
    ${importOf('Money', '@acme/money', './money.js')}
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Base" abstract="true">
    <eOperations name="grow" eType="${EINT}">
      <eAnnotations source="${GENERATOR}"><details key="body" value="return helper();"/></eAnnotations>
      ${importOf('helper', '@acme/helpers', './helpers.js')}
    </eOperations>
  </eClassifiers>
  ${sub(
    's',
    'https://typemf.dev/test/model/s',
    `<eClassifiers xsi:type="ecore:EClass" name="Named"/>
    <eClassifiers xsi:type="ecore:EClass" name="Rec" eSuperTypes="#//s/Named #//Base">
      <eStructuralFeatures xsi:type="ecore:EAttribute" name="price" eType="#//Money"/>
    </eClassifiers>`
  )}`
        )
      ),
      typescriptTemplateSet
    );
    const content = (path: string) => files.find((f) => f.path === path)!.content;
    expect(content('s/types/Rec.ts')).toContain("import { Money } from '../../money.js';");
    expect(content('s/impl/RecImpl.ts')).toContain('return helper();');
    expect(content('s/impl/RecImpl.ts')).toContain("import { helper } from '../../helpers.js';");
  });

  it('keeps every `..` of a package-imports entry, also in a subpackage', async () => {
    await writeFile(
      join(dir, 'other.ecore'),
      ecoreFile('other', '  <eClassifiers xsi:type="ecore:EClass" name="Thing"/>'),
      'utf-8'
    );
    await writeFile(
      join(dir, 'model.ecore'),
      ecoreFile(
        'model',
        `  <eClassifiers xsi:type="ecore:EClass" name="A">
    <eStructuralFeatures xsi:type="ecore:EReference" name="thing" eType="other.ecore#//Thing"/>
  </eClassifiers>
  ${sub(
    's',
    'https://typemf.dev/test/model/s',
    `<eClassifiers xsi:type="ecore:EClass" name="B">
      <eStructuralFeatures xsi:type="ecore:EReference" name="thing" eType="other.ecore#//Thing"/>
    </eClassifiers>`
  )}`
      ),
      'utf-8'
    );
    const files = generate(await loadEcorePackage(join(dir, 'model.ecore')), typescriptTemplateSet, {
      'package-imports': { [testNsURI('other')]: '../../lib/other' },
    });
    const content = (path: string) => files.find((f) => f.path === path)!.content;
    expect(content('types/A.ts')).toContain("from '../../../lib/other/types/Thing.js'");
    expect(content('s/types/B.ts')).toContain("from '../../../../lib/other/types/Thing.js'");
  });

  it('renders another template set once per package, into its folder', async () => {
    const folder = join(dir, 'set');
    await mkdir(folder, { recursive: true });
    await writeFile(
      join(folder, 'main.njk'),
      '{% file package.getName() + ".txt" %}{{ package.getNsURI() }}{% endfile %}',
      'utf-8'
    );
    const files = generate(
      await loadEcoreText(ecoreFile('model', `  ${sub('s', 'https://typemf.dev/test/model/s', '')}`)),
      { name: 'names', baseFolder: folder }
    );
    expect(files).toEqual([
      { path: 'model.txt', content: testNsURI('model') },
      { path: 's/s.txt', content: 'https://typemf.dev/test/model/s' },
    ]);
  });
});
