import { EPackage, ResourceSetImpl, URI } from '@typemf/core';
import { registerXmiFormat } from '@typemf/xmi';
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadEcorePackage } from '../ecore-loader.js';
import { generate } from '../generate.js';
import { summarizeModel } from '../model-summary.js';
import { typescriptTemplateSet } from '../typescript-template-set.js';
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

/** The issue's base.ecore: an abstract `Module` with a `name`. */
const BASE = ecoreFile(
  'base',
  `  <eClassifiers xsi:type="ecore:EClass" name="Module" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="name" eType="${ESTRING}"/>
  </eClassifiers>`
);

/** The issue's lang.ecore: `Program extends base::Module` with a `version`. */
const LANG = ecoreFile(
  'lang',
  `  <eClassifiers xsi:type="ecore:EClass" name="Program" eSuperTypes="base.ecore#//Module">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="version" eType="${EINT}"/>
  </eClassifiers>`
);

/** A Switch of the generated package that records the cases it calls. */
async function recordingSwitch(folder: string, name: string, className: string) {
  const Switch = (await generatedModule(folder, name, `util/${className}`))[className];
  const calls: string[] = [];
  const recorder = new Switch();
  for (const method of Object.getOwnPropertyNames(Switch.prototype)) {
    if (!method.startsWith('case') && method !== 'defaultCase') continue;
    recorder[method] = () => {
      calls.push(method);
      return undefined;
    };
  }
  return { recorder, calls };
}

const names = (list: any) => list.toArray().map((e: any) => e.getName());

const ECORE = 'http://www.eclipse.org/emf/2002/Ecore';

/** Saves `root` with the packages `packages` registered, and loads the text back. */
async function xmiRoundTrip(root: any, packages: EPackage[]): Promise<{ text: string; copy: any }> {
  const resourceSet = new ResourceSetImpl();
  for (const pkg of packages) resourceSet.getPackageRegistry().register(pkg);
  registerXmiFormat(resourceSet.getResourceFactoryRegistry());
  const resource = resourceSet.createResource(URI.parse('mem:/model.xmi'));
  resource.getContents().add(root);
  const bytes = await resource.getSerializer().serialize([root], resource);
  const loaded = resourceSet.createResource(URI.parse('mem:/loaded.xmi'));
  const [copy] = await loaded.getSerializer().deserialize(bytes, loaded);
  return { text: new TextDecoder().decode(bytes), copy };
}

/** EMF's check's model b: `BNamed` and `BScaled` (with an operation) in base, mixed into shapes. */
const MIX_BASE = ecoreFile(
  'base',
  `  <eClassifiers xsi:type="ecore:EClass" name="BNamed" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="name" eType="${ESTRING}"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="BScaled" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="scale" eType="${EINT}" defaultValueLiteral="1"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="parts" upperBound="-1" eType="#//Part" containment="true"/>
    <eOperations name="grow" eType="${EINT}"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Part"/>`
);

const MIX_SHAPES = ecoreFile(
  'shapes',
  `  <eClassifiers xsi:type="ecore:EClass" name="Named" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="label" eType="${ESTRING}"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Scaled" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="factor" eType="${EINT}"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Shape" eSuperTypes="#//Named base.ecore#//BScaled">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="area" eType="${EINT}"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Shape2" eSuperTypes="base.ecore#//BNamed #//Scaled">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="area" eType="${EINT}"/>
  </eClassifiers>`
);

/** A hierarchy inside base, and base and lang refer to each other. */
const CYCLE_BASE = ecoreFile(
  'base',
  `  <eClassifiers xsi:type="ecore:EClass" name="NamedElement" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="name" eType="${ESTRING}"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Module" abstract="true" eSuperTypes="#//NamedElement">
    <eStructuralFeatures xsi:type="ecore:EReference" name="main" eType="ecore:EClass lang.ecore#//Program"/>
  </eClassifiers>`
);

describe('a supertype from another package (#36)', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await makeTestDir('.tmp-cross-package-');
  });

  afterEach(async () => {
    await removeTestDir(dir);
  });

  it('generates a class extending a class of another package', async () => {
    const [folder] = await generatePackages(dir, { base: BASE, lang: LANG }, ['js']);
    const base = (await packageOf(folder!, 'base')).eINSTANCE;
    const lang = (await packageOf(folder!, 'lang')).eINSTANCE;

    same(lang.getProgram().getESuperTypes().get(0), base.getModule(), 'supertype of Program');
    expect(names(lang.getProgram().getEAllStructuralFeatures())).toEqual(['name', 'version']);

    const program = lang.getEFactoryInstance().create(lang.getProgram());
    const { ModuleImpl } = await generatedModule(folder!, 'base', 'impl/ModuleImpl');
    expect(program).toBeInstanceOf(ModuleImpl);
    program.setName('p');
    program.setVersion(2);
    expect(program.getName()).toBe('p');
    expect(program.eGet(base.getModule_Name())).toBe('p');
    expect(program.eGet(lang.getProgram_Version())).toBe(2);
    program.eSet(base.getModule_Name(), 'q');
    expect(program.getName()).toBe('q');
    expect(program.eIsSet(base.getModule_Name())).toBe(true);

    const { isModule } = await generatedModule(folder!, 'base', 'util/BaseTypeGuards');
    expect(isModule(program)).toBe(true);

    // EMF: PROGRAM__NAME = 0, PROGRAM__VERSION = 1.
    expect(lang.getProgram().getFeatureID(base.getModule_Name())).toBe(0);
    expect(lang.getProgram().getFeatureID(lang.getProgram_Version())).toBe(1);
    const { Ids } = await generatedModule(folder!, 'lang', 'LangPackage');
    expect(Ids.Program.version).toBe(1);

    const { recorder, calls } = await recordingSwitch(folder!, 'lang', 'LangSwitch');
    recorder.doSwitch(program);
    expect(calls).toEqual(['caseProgram', 'caseModule', 'defaultCase']);
  });

  it('mixes in a later supertype from another package, and extends a first one', async () => {
    const [folder] = await generatePackages(dir, { base: MIX_BASE, shapes: MIX_SHAPES }, ['js']);
    const base = (await packageOf(folder!, 'base')).eINSTANCE;
    const shapes = (await packageOf(folder!, 'shapes')).eINSTANCE;

    // EMF: SHAPE__LABEL 0, SHAPE__SCALE 1, SHAPE__PARTS 2, SHAPE__AREA 3; SHAPE2__NAME 0, SHAPE2__FACTOR 1.
    expect(names(shapes.getShape().getEAllStructuralFeatures())).toEqual(['label', 'scale', 'parts', 'area']);
    expect(names(shapes.getShape2().getEAllStructuralFeatures())).toEqual(['name', 'factor', 'area']);

    const shape = shapes.getEFactoryInstance().create(shapes.getShape());
    expect(shape.getScale()).toBe(1);
    shape.setLabel('square');
    shape.setScale(3);
    shape.setArea(9);
    expect(shape.eGet(base.getBScaled_Scale())).toBe(3);
    shape.eSet(base.getBScaled_Scale(), 4);
    expect(shape.getScale()).toBe(4);
    expect(shape.eIsSet(base.getBScaled_Scale())).toBe(true);
    shape.eUnset(base.getBScaled_Scale());
    expect(shape.getScale()).toBe(1);
    const part = base.getEFactoryInstance().create(base.getPart());
    shape.getParts().add(part);
    same(part.eContainer(), shape, 'container of the part');
    same(part.eContainingFeature(), base.getBScaled_Parts(), 'containing feature of the part');
    expect(shape.eGet(base.getBScaled_Parts()).size()).toBe(1);
    expect(() => shape.grow()).toThrow();

    const shape2 = shapes.getEFactoryInstance().create(shapes.getShape2());
    const { BNamedImpl } = await generatedModule(folder!, 'base', 'impl/BNamedImpl');
    expect(shape2).toBeInstanceOf(BNamedImpl);
    shape2.setName('s');
    shape2.setFactor(2);
    expect(shape2.eGet(base.getBNamed_Name())).toBe('s');
    expect(shape2.eGet(shapes.getScaled_Factor())).toBe(2);

    const { isBScaled } = await generatedModule(folder!, 'base', 'util/BaseTypeGuards');
    expect(isBScaled(shape)).toBe(true);
    expect(isBScaled(shape2)).toBe(false);

    const { recorder, calls } = await recordingSwitch(folder!, 'shapes', 'ShapesSwitch');
    recorder.doSwitch(shape);
    expect(calls).toEqual(['caseShape', 'caseNamed', 'caseBScaled', 'defaultCase']);
    calls.length = 0;
    recorder.doSwitch(shape2);
    expect(calls).toEqual(['caseShape2', 'caseBNamed', 'caseScaled', 'defaultCase']);
  });

  it('generates a supertype of a file that refers back, usable in either order', async () => {
    const lang = ecoreFile(
      'lang',
      `  <eClassifiers xsi:type="ecore:EClass" name="Program" eSuperTypes="base.ecore#//Module">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="version" eType="${EINT}"/>
  </eClassifiers>`
    );
    const folders = await generatePackages(dir, { base: CYCLE_BASE, lang }, ['js-base-first', 'js-lang-first']);
    for (const [folder, first] of [
      [folders[0]!, 'base'],
      [folders[1]!, 'lang'],
    ] as const) {
      void (await packageOf(folder, first)).eINSTANCE;
      const base = (await packageOf(folder, 'base')).eINSTANCE;
      const langPkg = (await packageOf(folder, 'lang')).eINSTANCE;
      expect(names(langPkg.getProgram().getEAllStructuralFeatures()), first).toEqual(['name', 'main', 'version']);
      same(base.getModule_Main().getEType(), langPkg.getProgram(), 'type of main');
      const program = langPkg.getEFactoryInstance().create(langPkg.getProgram());
      program.setName('p');
      program.setMain(program);
      program.setVersion(2);
      expect(program.eGet(base.getNamedElement_Name())).toBe('p');
      same(program.eGet(base.getModule_Main()), program, 'main');
      expect(program.eGet(langPkg.getProgram_Version())).toBe(2);

      // EMF saves it as <lang:Program … name="p" main="/" version="2"/>.
      const { text, copy } = await xmiRoundTrip(program, [base, langPkg]);
      expect(text).toContain('name="p" main="/" version="2"');
      same(copy.getMain(), copy, 'main of the copy');
      expect(copy.getVersion()).toBe(2);
    }
  });

  it('saves a Program as EMF does and loads it back', async () => {
    const [folder] = await generatePackages(dir, { base: BASE, lang: LANG }, ['js']);
    const base = (await packageOf(folder!, 'base')).eINSTANCE;
    const lang = (await packageOf(folder!, 'lang')).eINSTANCE;
    const program = lang.getEFactoryInstance().create(lang.getProgram());
    program.setName('p');
    program.setVersion(3);
    const { text, copy } = await xmiRoundTrip(program, [base, lang]);
    // EMF: <lang:Program xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:lang="…" name="p" version="3"/>
    expect(text).toContain(`xmlns:lang="${testNsURI('lang')}" name="p" version="3"/>`);
    expect(copy.getName()).toBe('p');
    expect(copy.getVersion()).toBe(3);
  });

  it('generates a class extending a class of Ecore', async () => {
    const mm = ecoreFile(
      'mm',
      `  <eClassifiers xsi:type="ecore:EClass" name="Thing" eSuperTypes="ecore:EClass ${ECORE}#//ENamedElement">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="size" eType="${EINT}"/>
  </eClassifiers>`
    );
    const [folder] = await generatePackages(dir, { mm }, ['js']);
    const pkg = (await packageOf(folder!, 'mm')).eINSTANCE;
    const { EcorePackageImpl, ENamedElementImpl } = await import('@typemf/core');
    const ecore = EcorePackageImpl.eINSTANCE;
    same(pkg.getThing().getESuperTypes().get(0), ecore.getENamedElement(), 'supertype of Thing');
    // EMF: THING__EANNOTATIONS 0, THING__NAME 1, THING__SIZE 2.
    expect(names(pkg.getThing().getEAllStructuralFeatures())).toEqual(['eAnnotations', 'name', 'size']);

    const thing = pkg.getEFactoryInstance().create(pkg.getThing());
    expect(thing).toBeInstanceOf(ENamedElementImpl);
    thing.setName('t');
    thing.setSize(4);
    expect(thing.eGet(ecore.getENamedElement_Name())).toBe('t');
    thing.eSet(ecore.getENamedElement_Name(), 'u');
    expect(thing.getName()).toBe('u');
    expect(thing.eGet(pkg.getThing_Size())).toBe(4);

    const { recorder, calls } = await recordingSwitch(folder!, 'mm', 'MmSwitch');
    recorder.doSwitch(thing);
    expect(calls).toEqual(['caseThing', 'caseENamedElement', 'caseEModelElement', 'defaultCase']);

    // EMF: <mm:Thing … name="t" size="4"/>.
    thing.setName('t');
    const { text, copy } = await xmiRoundTrip(thing, [pkg]);
    expect(text).toContain('name="t" size="4"/>');
    expect(copy.getName()).toBe('t');
    expect(copy.getSize()).toBe(4);
  });

  it("keeps Ecore's EObject as a supertype, without implementing its operations", async () => {
    const mm = ecoreFile(
      'mm',
      `  <eClassifiers xsi:type="ecore:EClass" name="Thing" eSuperTypes="ecore:EClass ${ECORE}#//EObject">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="size" eType="${EINT}"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Mixed" eSuperTypes="#//Other ecore:EClass ${ECORE}#//EObject"/>
  <eClassifiers xsi:type="ecore:EClass" name="Other"/>`
    );
    const [folder] = await generatePackages(dir, { mm }, ['js']);
    const pkg = (await packageOf(folder!, 'mm')).eINSTANCE;
    const { EcorePackageImpl } = await import('@typemf/core');
    const eObject = EcorePackageImpl.eINSTANCE.getEObject();
    same(pkg.getThing().getESuperTypes().get(0), eObject, 'supertype of Thing');
    expect(names(pkg.getMixed().getESuperTypes())).toEqual(['Other', 'EObject']);

    const mixedImpl = await readFile(join(dir, 'ts', 'mm', 'impl', 'MixedImpl.ts'), 'utf-8');
    expect(mixedImpl).toContain('export class MixedImpl extends OtherImpl implements Mixed {');
    expect(mixedImpl).not.toContain('eIsProxy');
    const thingImpl = await readFile(join(dir, 'ts', 'mm', 'impl', 'ThingImpl.ts'), 'utf-8');
    expect(thingImpl).toContain('export class ThingImpl extends EObjectImpl implements Thing {');

    const thing = pkg.getEFactoryInstance().create(pkg.getThing());
    thing.setSize(2);
    expect(thing.eGet(pkg.getThing_Size())).toBe(2);
    const { recorder, calls } = await recordingSwitch(folder!, 'mm', 'MmSwitch');
    recorder.doSwitch(pkg.getEFactoryInstance().create(pkg.getMixed()));
    expect(calls).toEqual(['caseMixed', 'caseOther', 'defaultCase']);
  });

  it("types an attribute of Ecore's EJavaClass as TypeScriptClass<unknown>", async () => {
    // The EMF check's model q3c, and the same attribute without type arguments.
    const jc = ecoreFile(
      'jc',
      `  <eClassifiers xsi:type="ecore:EClass" name="Holder">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="cls">
      <eGenericType eClassifier="ecore:EDataType ${ECORE}#//EJavaClass">
        <eTypeArguments/>
      </eGenericType>
    </eStructuralFeatures>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="plain" eType="ecore:EDataType ${ECORE}#//EJavaClass"/>
  </eClassifiers>`
    );
    const [folder] = await generatePackages(dir, { jc }, ['js']);
    const holderType = await readFile(join(dir, 'ts', 'jc', 'types', 'Holder.ts'), 'utf-8');
    expect(holderType).toContain('getCls(): TypeScriptClass<unknown> | undefined;');
    expect(holderType).toContain('getPlain(): TypeScriptClass<unknown> | undefined;');
    const pkg = (await packageOf(folder!, 'jc')).eINSTANCE;
    const holder = pkg.getEFactoryInstance().create(pkg.getHolder());
    holder.setCls(Map);
    same(holder.getCls(), Map, 'cls');
  });

  it("mixes in Ecore's classes as later supertypes", async () => {
    // The EMF check's model q3.
    const mm = ecoreFile(
      'mm',
      `  <eClassifiers xsi:type="ecore:EClass" name="Other">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="label" eType="${ESTRING}"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Thing" eSuperTypes="#//Other ${ECORE}#//ENamedElement"/>
  <eClassifiers xsi:type="ecore:EClass" name="Kind" eSuperTypes="#//Other ${ECORE}#//EClassifier"/>
  <eClassifiers xsi:type="ecore:EClass" name="Typed" eSuperTypes="#//Other ${ECORE}#//ETypedElement"/>`
    );
    const [folder] = await generatePackages(dir, { mm }, ['js']);
    const pkg = (await packageOf(folder!, 'mm')).eINSTANCE;
    const kind = pkg.getEFactoryInstance().create(pkg.getKind());
    kind.setLabel('k');
    kind.setName('K');
    expect(kind.getName()).toBe('K');
    expect(kind.getInstanceClass()).toBeUndefined();
  });

  it('does not take two enums of the same name in two packages for one return type (#130)', async () => {
    const status = '<eClassifiers xsi:type="ecore:EEnum" name="Status"><eLiterals name="Draft"/></eClassifiers>';
    const base = ecoreFile(
      'base',
      `${status}<eClassifiers xsi:type="ecore:EClass" name="A"><eOperations name="d" lowerBound="1" eType="#//Status"/></eClassifiers>`
    );
    const lang = ecoreFile(
      'lang',
      `${status}<eClassifiers xsi:type="ecore:EClass" name="B" eSuperTypes="base.ecore#//A"><eOperations name="d" lowerBound="1" eType="#//Status"/></eClassifiers>`
    );
    await rm(join(dir, 'base.ecore'), { force: true });
    await generatePackages(dir, { base }, []);
    await writeFile(join(dir, 'lang.ecore'), lang, 'utf-8');
    const pkg = await loadEcorePackage(join(dir, 'lang.ecore'));
    expect(() =>
      generate(pkg, typescriptTemplateSet, { 'package-imports': { [testNsURI('base')]: '../base' } })
    ).toThrow(
      'B.d: the return type lang.Status of the B.d operation does not fit the return type base.Status of the A.d operation'
    );
  });

  it('fails when the option has no entry for the package of a supertype', async () => {
    await rm(join(dir, 'base.ecore'), { force: true });
    await generatePackages(dir, { base: BASE }, []);
    await writeFile(join(dir, 'lang.ecore'), LANG, 'utf-8');
    const pkg = await loadEcorePackage(join(dir, 'lang.ecore'));
    expect(() => generate(pkg, typescriptTemplateSet, {})).toThrow(
      `The package '${testNsURI('base')}' is referenced, but the "package-imports" option has no entry for it.`
    );
  });

  it('throws when a package was generated against another version of the package of a supertype', async () => {
    const [folder] = await generatePackages(dir, { base: BASE, lang: LANG }, ['js']);
    // base gets a feature after `name` and is generated again, lang is not.
    const newerBase = BASE.replace(
      `name="name" eType="${ESTRING}"/>`,
      `name="name" eType="${ESTRING}"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="kind" eType="${ESTRING}"/>`
    );
    const [newer] = await generatePackages(dir, { base: newerBase, lang: LANG }, ['js-newer']);
    await rm(join(folder!, 'base'), { recursive: true });
    await cp(join(newer!, 'base'), join(folder!, 'base'), { recursive: true });

    const Lang = await packageOf(folder!, 'lang');
    const message =
      'LangPackage was generated against another version of BasePackage: Program has the features name, kind, ' +
      'version instead of name, version. Generate LangPackage again.';
    expect(() => Lang.eINSTANCE).toThrow(message);
    expect(() => Lang.eINSTANCE).toThrow(message);
  });

  it('checks a package of a cycle once the other one is built', async () => {
    const lang = ecoreFile(
      'lang',
      `  <eClassifiers xsi:type="ecore:EClass" name="Program" eSuperTypes="base.ecore#//Module">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="version" eType="${EINT}"/>
  </eClassifiers>`
    );
    const [folder] = await generatePackages(dir, { base: CYCLE_BASE, lang }, ['js']);
    const newerBase = CYCLE_BASE.replace(
      `name="name" eType="${ESTRING}"/>`,
      `name="name" eType="${ESTRING}"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="kind" eType="${ESTRING}"/>`
    );
    const [newer] = await generatePackages(dir, { base: newerBase, lang }, ['js-newer']);
    await rm(join(folder!, 'base'), { recursive: true });
    await cp(join(newer!, 'base'), join(folder!, 'base'), { recursive: true });

    // Building base builds lang, whose check waits until base is built. Both are dropped again, so
    // every use of either throws (Q-36-7 b).
    const Base = await packageOf(folder!, 'base');
    const message = /Program has the features name, kind, main, version instead of name, main, version/;
    expect(() => Base.eINSTANCE).toThrow(message);
    expect(() => Base.eINSTANCE).toThrow(message);
    const Lang = await packageOf(folder!, 'lang');
    expect(() => Lang.eINSTANCE).toThrow(message);
    expect(() => Lang.eINSTANCE).toThrow(message);
  });

  it('checks every package waiting for the other one, also after one check fails', async () => {
    const base = ecoreFile(
      'base',
      `  <eClassifiers xsi:type="ecore:EClass" name="Module" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="name" eType="${ESTRING}"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="first" eType="ecore:EClass lang1.ecore#//Program1"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="second" eType="ecore:EClass lang2.ecore#//Program2"/>
  </eClassifiers>`
    );
    const program = (n: number) =>
      ecoreFile(
        `lang${n}`,
        `  <eClassifiers xsi:type="ecore:EClass" name="Program${n}" eSuperTypes="base.ecore#//Module"/>`
      );
    const models = { base, lang1: program(1), lang2: program(2) };
    const [folder] = await generatePackages(dir, models, ['js']);
    const newerBase = base.replace(
      `name="name" eType="${ESTRING}"/>`,
      `name="name" eType="${ESTRING}"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="kind" eType="${ESTRING}"/>`
    );
    const [newer] = await generatePackages(dir, { ...models, base: newerBase }, ['js-newer']);
    await rm(join(folder!, 'base'), { recursive: true });
    await cp(join(newer!, 'base'), join(folder!, 'base'), { recursive: true });

    // Building base builds lang1 and lang2, whose checks both wait until base is built; the first
    // failure is thrown, and base is dropped again (Q-36-7 b).
    const Base = await packageOf(folder!, 'base');
    const lang1Failed = /^Lang1Package was generated against another version of BasePackage/;
    expect(() => Base.eINSTANCE).toThrow(lang1Failed);
    expect(() => Base.eINSTANCE).toThrow(lang1Failed);
    // lang2 was checked too and dropped, so it is built again, which builds base and lang1 again.
    const Lang2 = await packageOf(folder!, 'lang2');
    expect(() => Lang2.eINSTANCE).toThrow(lang1Failed);
  });

  it('skips the check when the other package of a cycle was generated before it (#36)', async () => {
    const lang = ecoreFile(
      'lang',
      `  <eClassifiers xsi:type="ecore:EClass" name="Program" eSuperTypes="base.ecore#//Module">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="version" eType="${EINT}"/>
  </eClassifiers>`
    );
    const [folder] = await generatePackages(dir, { base: CYCLE_BASE, lang }, ['js']);
    // base as generated before the check: without `_whenBuilt`, so lang can't tell that it is half-built.
    const basePath = join(folder!, 'base', 'impl', 'BasePackageImpl.js');
    const baseCode = await readFile(basePath, 'utf-8');
    expect(baseCode).toContain('_whenBuilt');
    await writeFile(basePath, baseCode.replaceAll('_whenBuilt', '_olderField'), 'utf-8');

    const base = (await packageOf(folder!, 'base')).eINSTANCE;
    const langPkg = (await packageOf(folder!, 'lang')).eINSTANCE;
    same(langPkg.getProgram().getESuperTypes().get(0), base.getModule(), 'supertype of Program');
    expect(names(langPkg.getProgram().getEAllStructuralFeatures())).toEqual(['name', 'main', 'version']);
  });

  it('needs an entry for the package of an indirect supertype, and lists it in the summary', async () => {
    const third = ecoreFile(
      'third',
      `  <eClassifiers xsi:type="ecore:EClass" name="Named" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="name" eType="${ESTRING}"/>
  </eClassifiers>`
    );
    const base = ecoreFile(
      'base',
      `  <eClassifiers xsi:type="ecore:EClass" name="Module" abstract="true" eSuperTypes="third.ecore#//Named"/>`
    );
    const lang = ecoreFile(
      'lang',
      `  <eClassifiers xsi:type="ecore:EClass" name="Program" eSuperTypes="base.ecore#//Module"/>`
    );
    const [folder] = await generatePackages(dir, { third, base, lang }, ['js']);
    const langPkg = (await packageOf(folder!, 'lang')).eINSTANCE;
    const { recorder, calls } = await recordingSwitch(folder!, 'lang', 'LangSwitch');
    recorder.doSwitch(langPkg.getEFactoryInstance().create(langPkg.getProgram()));
    expect(calls).toEqual(['caseProgram', 'caseModule', 'caseNamed', 'defaultCase']);

    const loaded = await loadEcorePackage(join(dir, 'lang.ecore'));
    expect(summarizeModel(loaded).referencedPackages).toEqual([testNsURI('base'), testNsURI('third')]);
    expect(() =>
      generate(loaded, typescriptTemplateSet, { 'package-imports': { [testNsURI('base')]: '../base' } })
    ).toThrow(
      `The package '${testNsURI('third')}' is referenced, but the "package-imports" option has no entry for it.`
    );
  });

  it('lists the packages of the types of mixed-in features in the summary', async () => {
    const third = ecoreFile('third', `  <eClassifiers xsi:type="ecore:EClass" name="Part"/>`);
    const base = ecoreFile(
      'base',
      `  <eClassifiers xsi:type="ecore:EClass" name="Named"/>
  <eClassifiers xsi:type="ecore:EClass" name="Holder" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EReference" name="part" eType="ecore:EClass third.ecore#//Part"/>
  </eClassifiers>`
    );
    const lang = ecoreFile(
      'lang',
      `  <eClassifiers xsi:type="ecore:EClass" name="Named"/>
  <eClassifiers xsi:type="ecore:EClass" name="Program" eSuperTypes="#//Named base.ecore#//Holder"/>`
    );
    await generatePackages(dir, { third, base, lang }, []);
    const loaded = await loadEcorePackage(join(dir, 'lang.ecore'));
    expect(summarizeModel(loaded).referencedPackages).toEqual([testNsURI('base'), testNsURI('third')]);
  });

  it('imports the body of a mixed-in operation of another package from `from`', async () => {
    const IMPORT = 'https://typemf.dev/generator/import';
    const base = ecoreFile(
      'base',
      `  <eClassifiers xsi:type="ecore:EClass" name="BScaled" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="scale" eType="${EINT}"/>
    <eOperations name="grow" eType="${EINT}">
      <eAnnotations source="https://typemf.dev/generator"><details key="body" value="return helper(this.getScale());"/></eAnnotations>
      <eAnnotations source="${IMPORT}"><details key="type" value="helper"/><details key="from" value="@acme/helpers"/><details key="internal-from" value="./helpers.js"/></eAnnotations>
    </eOperations>
  </eClassifiers>`
    );
    const shapes = ecoreFile(
      'shapes',
      `  <eClassifiers xsi:type="ecore:EClass" name="Named"/>
  <eClassifiers xsi:type="ecore:EClass" name="Shape" eSuperTypes="#//Named base.ecore#//BScaled"/>`
    );
    await writeFile(join(dir, 'base.ecore'), base, 'utf-8');
    await writeFile(join(dir, 'shapes.ecore'), shapes, 'utf-8');
    const files = generate(await loadEcorePackage(join(dir, 'shapes.ecore')), typescriptTemplateSet, {
      'package-imports': { [testNsURI('base')]: '../base' },
    });
    const shapeImpl = files.find((f) => f.path === 'impl/ShapeImpl.ts')!.content;
    expect(shapeImpl).toContain('return helper(this.getScale());');
    expect(shapeImpl).toContain("import { helper } from '@acme/helpers';");
  });
});

describe('classes of other packages with the same name (#36)', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await makeTestDir('.tmp-cross-package-names-');
  });

  afterEach(async () => {
    await removeTestDir(dir);
  });

  const MODULE = (name: string, feature: string) =>
    ecoreFile(
      name,
      `  <eClassifiers xsi:type="ecore:EClass" name="Module" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="${feature}" eType="${ESTRING}"/>
  </eClassifiers>`
    );

  it("names them as EMF's Switch does, keeping the names of the package's own classes", async () => {
    // EMF's check's model f, with a reference to base's Module (model i).
    const lang = ecoreFile(
      'lang',
      `  <eClassifiers xsi:type="ecore:EClass" name="Module">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="local" eType="${ESTRING}"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="base" eType="ecore:EClass base.ecore#//Module"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="self" eType="#//Module"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Program" eSuperTypes="base.ecore#//Module"/>
  <eClassifiers xsi:type="ecore:EClass" name="Both" eSuperTypes="base.ecore#//Module other.ecore#//Module"/>`
    );
    const [folder] = await generatePackages(dir, { base: MODULE('base', 'name'), other: MODULE('other', 'id'), lang }, [
      'js',
    ]);
    const programImpl = await readFile(join(dir, 'ts', 'lang', 'impl', 'ProgramImpl.ts'), 'utf-8');
    expect(programImpl).toContain("import { ModuleImpl as Base_ModuleImpl } from '../../base/impl/ModuleImpl.js';");
    expect(programImpl).toContain('export class ProgramImpl extends Base_ModuleImpl implements Program {');
    const moduleType = await readFile(join(dir, 'ts', 'lang', 'types', 'Module.ts'), 'utf-8');
    expect(moduleType).toContain("import { Module as Base_Module } from '../../base/types/Module.js';");
    expect(moduleType).toContain('getBase(): Base_Module | undefined;');
    expect(moduleType).toContain('getSelf(): Module | undefined;');

    const langPkg = (await packageOf(folder!, 'lang')).eINSTANCE;
    const base = (await packageOf(folder!, 'base')).eINSTANCE;
    const other = (await packageOf(folder!, 'other')).eINSTANCE;
    const factory = langPkg.getEFactoryInstance();
    const both = factory.create(langPkg.getBoth());
    both.setName('n');
    both.setId('i');
    expect(both.eGet(base.getModule_Name())).toBe('n');
    expect(both.eGet(other.getModule_Id())).toBe('i');
    const module = factory.create(langPkg.getModule());
    const program = factory.create(langPkg.getProgram());
    module.setBase(program);
    same(module.getBase(), program, 'base of the module');

    const { recorder, calls } = await recordingSwitch(folder!, 'lang', 'LangSwitch');
    recorder.doSwitch(module);
    recorder.doSwitch(program);
    recorder.doSwitch(both);
    expect(calls).toEqual([
      'caseModule',
      'defaultCase',
      'caseProgram',
      'caseBase_Module',
      'defaultCase',
      'caseBoth',
      'caseBase_Module',
      'caseOther_Module',
      'defaultCase',
    ]);
  });

  it('gives the plain name to the first of them when the package has no class of the name', async () => {
    const lang = ecoreFile(
      'lang',
      `  <eClassifiers xsi:type="ecore:EClass" name="Both" eSuperTypes="base.ecore#//Module other.ecore#//Module"/>`
    );
    const [folder] = await generatePackages(dir, { base: MODULE('base', 'name'), other: MODULE('other', 'id'), lang }, [
      'js',
    ]);
    const langPkg = (await packageOf(folder!, 'lang')).eINSTANCE;
    const { recorder, calls } = await recordingSwitch(folder!, 'lang', 'LangSwitch');
    recorder.doSwitch(langPkg.getEFactoryInstance().create(langPkg.getBoth()));
    expect(calls).toEqual(['caseBoth', 'caseModule', 'caseOther_Module', 'defaultCase']);
  });

  it('numbers the name when it and the alternate are both taken, as EMF', async () => {
    // EMF's check's model j: LangSwitch has caseModule, caseBase_Module and caseModule_1.
    const lang = ecoreFile(
      'lang',
      `  <eClassifiers xsi:type="ecore:EClass" name="Module"/>
  <eClassifiers xsi:type="ecore:EClass" name="Base_Module"/>
  <eClassifiers xsi:type="ecore:EClass" name="Program" eSuperTypes="base.ecore#//Module"/>`
    );
    const [folder] = await generatePackages(dir, { base: MODULE('base', 'name'), lang }, ['js']);
    const programType = await readFile(join(dir, 'ts', 'lang', 'types', 'Program.ts'), 'utf-8');
    expect(programType).toContain("import { Module as Module_1 } from '../../base/types/Module.js';");
    expect(programType).toContain('export interface Program extends Module_1 {');
    const programImpl = await readFile(join(dir, 'ts', 'lang', 'impl', 'ProgramImpl.ts'), 'utf-8');
    expect(programImpl).toContain("import { ModuleImpl as Module_1Impl } from '../../base/impl/ModuleImpl.js';");

    const langPkg = (await packageOf(folder!, 'lang')).eINSTANCE;
    const program = langPkg.getEFactoryInstance().create(langPkg.getProgram());
    program.setName('p');
    expect(program.getName()).toBe('p');
    const { recorder, calls } = await recordingSwitch(folder!, 'lang', 'LangSwitch');
    recorder.doSwitch(program);
    expect(calls).toEqual(['caseProgram', 'caseModule_1', 'defaultCase']);
  });
});
