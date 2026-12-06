import {
  DynamicEObjectImpl,
  EClass,
  EClassImpl,
  EcorePackageImpl,
  EPackage,
  EPackageImpl,
  ResourceSetImpl,
  URI,
} from '@typemf/core';
import { registerXmiFormat } from '@typemf/xmi';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEcorePackage } from '../ecore-loader.js';
import { generate } from '../generate.js';
import { typescriptTemplateSet } from '../typescript-template-set.js';
import { generateModule, GeneratedModule, recordingSwitch } from './generated-module.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * The model of the EMF check of #29 (fixtures/several-supertypes.ecore; the operation bodies in
 * TypeScript): `Named` with `describe()`, `Sized`, `Scaled extends Sized` with `doubled()`,
 * `Valued extends Named`, `Shape extends Named, Scaled`, `Attribute extends Named, Valued`,
 * `Circle extends Shape`, an `interface="true"` `IScalable`, `Widget extends IScalable, Named`,
 * `Labeled` with `name`, `Tag extends Named, Labeled`, `Pair extends Attribute, Shape`. The expected
 * values come from EMF 2.42 and its generator 2.46, run on the same model.
 */
const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

/** The model without `Tag`, whose two features named `name` stop the generation. */
async function loadWithoutTag(): Promise<EPackage> {
  const pkg = await loadEcorePackage(join(fixtures, 'several-supertypes.ecore'));
  pkg.getEClassifiers().remove(pkg.getEClassifier('Tag')!);
  return pkg;
}

describe("the EMF check's model of several supertypes (#29)", () => {
  let generated: GeneratedModule;

  beforeAll(async () => {
    generated = await generateModule(await loadWithoutTag());
  });

  afterAll(async () => {
    await generated.dispose();
  });

  async function shapes() {
    const pkg = (await generated.load('impl/ShapesPackageImpl.ts')).ShapesPackageImpl.eINSTANCE;
    return { pkg, factory: pkg.getEFactoryInstance() };
  }

  it('type-checks', () => {
    expect(generated.typeErrors()).toBe('');
  });

  it('stops the generation for Tag, which has two features named name', async () => {
    const pkg = await loadEcorePackage(join(fixtures, 'several-supertypes.ecore'));
    expect(() => generate(pkg, typescriptTemplateSet)).toThrow(/Tag\.getName: name collision/);
  });

  it("gives a feature and an operation their ID in the class declaring them, as EMF's", async () => {
    const { Ids } = await generated.load('ShapesPackage.ts');
    expect(Ids.Sized.size).toBe(0);
    expect(Ids.Scaled.scale).toBe(1);
    expect(Ids.Labeled.name).toBe(0);
    expect(Ids.Named.op0).toBe(0);
    expect(Ids.Scaled.op0).toBe(0);
  });

  it('has the IDs of EMF in each class', async () => {
    const { pkg } = await shapes();
    const ids = (c: EClass, ...features: any[]) => features.map((f) => c.getFeatureID(f));
    expect(ids(pkg.getShape(), pkg.getNamed_Name(), pkg.getSized_Size(), pkg.getScaled_Scale())).toEqual([0, 1, 2]);
    expect(
      ids(pkg.getPair(), pkg.getNamed_Name(), pkg.getValued_Value(), pkg.getSized_Size(), pkg.getScaled_Scale())
    ).toEqual([0, 1, 2, 3]);
    expect(ids(pkg.getWidget(), pkg.getIScalable_Factor(), pkg.getNamed_Name())).toEqual([0, 1]);
    const doubled = pkg.getScaled().getEOperations().get(0);
    expect(pkg.getShape().getOperationID(doubled)).toBe(1);
    expect(pkg.getShape().getEOperation(1)).toBe(doubled);
  });

  it('implements in Pair the features and operations of Shape, not those of Named', () => {
    const pair = generated.content('impl/PairImpl.ts');
    expect(pair).toContain('export class PairImpl extends AttributeImpl implements Pair');
    expect(pair).toContain('getSize(): number');
    expect(pair).toContain('getScale(): number');
    expect(pair).toContain('doubled(): number');
    expect(pair).not.toContain('getName()');
    expect(pair).not.toContain('getValue()');
    expect(pair).not.toContain('describe()');
  });

  it('reads and writes every feature of Pair', async () => {
    const { pkg, factory } = await shapes();
    const pair = factory.create(pkg.getPair());
    pair.setName('n');
    pair.setValue('v');
    pair.setSize(2);
    pair.setScale(3);
    expect(pair.eGet(pkg.getNamed_Name())).toBe('n');
    expect(pair.eGet(pkg.getValued_Value())).toBe('v');
    expect(pair.eGet(pkg.getSized_Size())).toBe(2);
    expect(pair.eGet(pkg.getScaled_Scale())).toBe(3);
    expect(pair.doubled()).toBe(6);
    expect(pair.describe()).toBe('n');
  });

  it('implements a mix-in with a supertype of its own, and a subclass reads and writes it', async () => {
    const { pkg, factory } = await shapes();
    const shape = factory.create(pkg.getShape());
    shape.eSet(pkg.getSized_Size(), 4);
    shape.setScale(5);
    expect(shape.getSize()).toBe(4);
    expect(shape.doubled()).toBe(10);
    const circle = factory.create(pkg.getCircle());
    circle.setScale(2);
    circle.setRadius(7);
    circle.eSet(pkg.getSized_Size(), 1);
    expect(circle.eGet(pkg.getScaled_Scale())).toBe(2);
    expect(circle.eGet(pkg.getCircle_Radius())).toBe(7);
    expect(circle.getSize()).toBe(1);
    expect(circle.eIsSet(pkg.getScaled_Scale())).toBe(true);
    circle.eUnset(pkg.getScaled_Scale());
    expect(circle.getScale()).toBe(0);
  });

  it('gives Widget, whose first supertype is an interface, factor and name', async () => {
    expect(generated.content('impl/WidgetImpl.ts')).toContain('export class WidgetImpl extends IScalableImpl');
    const { pkg, factory } = await shapes();
    const widget = factory.create(pkg.getWidget());
    widget.setFactor(3);
    widget.setName('w');
    expect(widget.eGet(pkg.getIScalable_Factor())).toBe(3);
    expect(widget.eGet(pkg.getNamed_Name())).toBe('w');
    expect(widget.describe()).toBe('w');
  });

  it("calls the Switch cases in the order of EMF's generated Switch", async () => {
    const { pkg, factory } = await shapes();
    const { recorder, calls } = await recordingSwitch(generated, 'util/ShapesSwitch.ts', 'ShapesSwitch');
    const casesOf = (c: EClass) => {
      calls.length = 0;
      recorder.doSwitch(factory.create(c));
      return [...calls];
    };
    expect(casesOf(pkg.getShape())).toEqual(['caseShape', 'caseNamed', 'caseScaled', 'caseSized', 'defaultCase']);
    expect(casesOf(pkg.getAttribute())).toEqual(['caseAttribute', 'caseValued', 'caseNamed', 'defaultCase']);
    expect(casesOf(pkg.getPair())).toEqual([
      'casePair',
      'caseAttribute',
      'caseShape',
      'caseValued',
      'caseScaled',
      'caseNamed',
      'caseSized',
      'defaultCase',
    ]);
    expect(casesOf(pkg.getCircle())).toEqual([
      'caseCircle',
      'caseShape',
      'caseNamed',
      'caseScaled',
      'caseSized',
      'defaultCase',
    ]);
    expect(casesOf(pkg.getWidget())).toEqual(['caseWidget', 'caseIScalable', 'caseNamed', 'defaultCase']);
  });

  it('sends an object of another package to defaultCase', async () => {
    const { recorder, calls } = await recordingSwitch(generated, 'util/ShapesSwitch.ts', 'ShapesSwitch');
    const ecore = EcorePackageImpl.eINSTANCE;
    for (const eClass of [ecore.getEDataType(), ecore.getEAttribute(), ecore.getEClass()]) {
      calls.length = 0;
      recorder.doSwitch(ecore.getEFactoryInstance()!.create(eClass));
      expect(calls).toEqual(['defaultCase']);
    }
  });

  it("sends a subclass from another package to its supertype's cases", async () => {
    const { pkg } = await shapes();
    const other = new EPackageImpl();
    other.setName('other');
    other.setNsURI('https://example.org/other');
    const fancy = new EClassImpl();
    fancy.setName('Fancy');
    fancy.getESuperTypes().add(pkg.getNamed());
    other.getEClassifiers().add(fancy);
    const { recorder, calls } = await recordingSwitch(generated, 'util/ShapesSwitch.ts', 'ShapesSwitch');
    recorder.doSwitch(new DynamicEObjectImpl(fancy));
    expect(calls).toEqual(['caseNamed', 'defaultCase']);
  });
});

describe('the Switch order of EMF for a supertype reached again deeper (#29, switch-order.ecore)', () => {
  let generated: GeneratedModule;

  beforeAll(async () => {
    generated = await generateModule(await loadEcorePackage(join(fixtures, 'switch-order.ecore')));
  });

  afterAll(async () => {
    await generated.dispose();
  });

  it('calls the cases in the order of findMaxSuperTypeDepths, X before A', async () => {
    const pkg = (await generated.load('impl/OrderPackageImpl.ts')).OrderPackageImpl.eINSTANCE;
    const { recorder, calls } = await recordingSwitch(generated, 'util/OrderSwitch.ts', 'OrderSwitch');
    recorder.doSwitch(pkg.getEFactoryInstance().create(pkg.getD()));
    expect(calls).toEqual(['caseD', 'caseB', 'caseX', 'caseQ', 'caseA', 'defaultCase']);
    calls.length = 0;
    recorder.doSwitch(pkg.getEFactoryInstance().create(pkg.getE()));
    expect(calls).toEqual(['caseE', 'caseM', 'caseL', 'defaultCase']);
  });
});

/**
 * fixtures/interface-supertype.ecore: the interface classes (`interface="true"`) `IScalable` and
 * `ILabeled extends IScalable, Sized`, `Widget extends ILabeled, Named`, `Gadget extends Widget,
 * Valued`. A mix-in on the interface class itself, next to it, and on a subclass. IDs and Switch
 * order as EMF's.
 */
describe('mix-ins of a class whose first supertype is an interface class (#29)', () => {
  let generated: GeneratedModule;

  beforeAll(async () => {
    generated = await generateModule(await loadEcorePackage(join(fixtures, 'interface-supertype.ecore')));
  });

  afterAll(async () => {
    await generated.dispose();
  });

  /** The feature names, in the order of their IDs in EMF. */
  const WIDGET = ['factor', 'size', 'label', 'name', 'title'];
  const GADGET = [...WIDGET, 'value', 'extra'];

  it('type-checks', () => {
    expect(generated.typeErrors()).toBe('');
  });

  for (const [className, names] of [
    ['Widget', WIDGET],
    ['Gadget', GADGET],
  ] as const) {
    it(`keeps every feature of ${className} apart`, async () => {
      const pkg = (await generated.load('impl/WidgetsPackageImpl.ts')).WidgetsPackageImpl.eINSTANCE;
      const eClass = pkg.getEClassifier(className) as EClass;
      const features = eClass.getEAllStructuralFeatures().toArray();
      expect(features.map((f) => f.getName())).toEqual(names);
      expect(features.map((f) => eClass.getFeatureID(f))).toEqual(names.map((_, i) => i));

      const object = pkg.getEFactoryInstance().create(eClass);
      const number = (name: string) => name === 'factor' || name === 'size';
      const value = (name: string, i: number) => (number(name) ? i + 1 : `${name}!`);
      features.forEach((f, i) => object.eSet(f, value(f.getName()!, i)));
      features.forEach((f, i) => {
        const name = f.getName()!;
        expect(object.eGet(f)).toBe(value(name, i));
        expect(object[`get${name.charAt(0).toUpperCase()}${name.slice(1)}`]()).toBe(value(name, i));
        expect(object.eIsSet(f)).toBe(true);
      });
      for (const f of features) {
        object.eUnset(f);
        expect(object.eIsSet(f)).toBe(false);
        expect(object.eGet(f)).toBe(number(f.getName()!) ? 0 : undefined);
      }
    });
  }

  it("calls the Switch cases in EMF's order", async () => {
    const pkg = (await generated.load('impl/WidgetsPackageImpl.ts')).WidgetsPackageImpl.eINSTANCE;
    const { recorder, calls } = await recordingSwitch(generated, 'util/WidgetsSwitch.ts', 'WidgetsSwitch');
    recorder.doSwitch(pkg.getEFactoryInstance().create(pkg.getGadget()));
    const order = ['Gadget', 'Widget', 'Valued', 'ILabeled', 'Named', 'IScalable', 'Sized'];
    expect(calls).toEqual([...order.map((name) => `case${name}`), 'defaultCase']);
  });
});

describe('a dynamic object with several supertypes in XMI (#29)', () => {
  it('saves a Pair as Eclipse saves it', async () => {
    const pkg = await loadWithoutTag();
    const pair = new DynamicEObjectImpl(pkg.getEClassifier('Pair') as EClass);
    const pairClass = pair.eClass();
    pair.eSet(pairClass.getEStructuralFeature('name')!, 'n');
    pair.eSet(pairClass.getEStructuralFeature('value')!, 'v');
    pair.eSet(pairClass.getEStructuralFeature('size')!, 2);
    pair.eSet(pairClass.getEStructuralFeature('scale')!, 3);
    const resourceSet = new ResourceSetImpl();
    resourceSet.getPackageRegistry().register(pkg);
    registerXmiFormat(resourceSet.getResourceFactoryRegistry());
    const resource = resourceSet.createResource(URI.parse('mem:/pair.xmi'));
    resource.getContents().add(pair);
    const xml = new TextDecoder().decode(await resource.getSerializer().serialize([pair], resource));
    // The features in the order of pair.emf.xmi of the EMF check (TypeMF also declares xmlns:xsi,
    // a known difference).
    expect(xml).toMatch(/<shapes:Pair [^>]* name="n" value="v" size="2" scale="3"\/>/);
  });
});
