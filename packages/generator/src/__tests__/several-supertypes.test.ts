import {
  EAttributeImpl,
  EClassImpl,
  EcorePackageImpl,
  EDataType,
  EPackageImpl,
  ResourceSetImpl,
  URI,
} from '@typemf/core';
import { registerXmiFormat } from '@typemf/xmi';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateModule, GeneratedModule, loadEcoreText, recordingSwitch } from './generated-module.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

const ecore = EcorePackageImpl.eINSTANCE;

function eClass(pkg: EPackageImpl, name: string, superTypes: EClassImpl[] = [], abstract = false): EClassImpl {
  const c = new EClassImpl();
  c.setName(name);
  c.setAbstract(abstract);
  for (const superType of superTypes) c.getESuperTypes().add(superType);
  pkg.getEClassifiers().add(c);
  return c;
}

function attribute(owner: EClassImpl, name: string, type: EDataType): EAttributeImpl {
  const a = new EAttributeImpl();
  a.setName(name);
  a.setEType(type);
  owner.getEStructuralFeatures().add(a);
  return a;
}

/** The issue's shapes.ecore: `Shape extends Named, Scaled`, `Attribute extends Named, Valued`, `Valued extends Named`. */
function buildShapes(): EPackageImpl {
  const pkg = new EPackageImpl();
  pkg.setName('shapes');
  pkg.setNsURI('https://example.org/shapes');
  pkg.setNsPrefix('shapes');
  const named = eClass(pkg, 'Named', [], true);
  attribute(named, 'name', ecore.getEString());
  const scaled = eClass(pkg, 'Scaled', [], true);
  attribute(scaled, 'scale', ecore.getEInt());
  const valued = eClass(pkg, 'Valued', [named], true);
  eClass(pkg, 'Shape', [named, scaled]);
  eClass(pkg, 'Attribute', [named, valued]);
  return pkg;
}

describe('a generated class with several supertypes (#29)', () => {
  let generated: GeneratedModule;

  beforeAll(async () => {
    generated = await generateModule(buildShapes());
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

  it('has the accessors of every supertype', async () => {
    const { pkg, factory } = await shapes();
    const shape = factory.create(pkg.getShape());
    shape.setName('square');
    shape.setScale(3);
    expect(shape.getScale()).toBe(3);
    shape.eSet(pkg.getScaled_Scale(), 2);
    expect(shape.getScale()).toBe(2);
    expect(shape.eGet(pkg.getScaled_Scale())).toBe(2);
    expect(shape.eGet(pkg.getNamed_Name())).toBe('square');
  });

  it('registers every supertype in the package', async () => {
    const { pkg } = await shapes();
    const names = (c: any) =>
      c
        .getESuperTypes()
        .toArray()
        .map((s: any) => s.getName());
    expect(names(pkg.getShape())).toEqual(['Named', 'Scaled']);
    expect(names(pkg.getAttribute())).toEqual(['Named', 'Valued']);
    const featureNames = (c: any) =>
      c
        .getEAllStructuralFeatures()
        .toArray()
        .map((f: any) => f.getName());
    expect(featureNames(pkg.getAttribute())).toEqual(['name']);
    expect(featureNames(pkg.getShape())).toEqual(['name', 'scale']);
  });

  it('accepts the object in the type guards of every supertype', async () => {
    const { pkg, factory } = await shapes();
    const guards = await generated.load('util/ShapesTypeGuards.ts');
    expect(guards.isScaled(factory.create(pkg.getShape()))).toBe(true);
    expect(guards.isValued(factory.create(pkg.getAttribute()))).toBe(true);
  });

  it('gives a feature its ID in the class declaring it', async () => {
    const { Ids } = await generated.load('ShapesPackage.ts');
    expect(Ids.Scaled.scale).toBe(0);
    expect(Ids.Named.name).toBe(0);
  });

  it('calls the cases of every supertype in the Switch', async () => {
    const { pkg, factory } = await shapes();
    const { recorder, calls } = await recordingSwitch(generated, 'util/ShapesSwitch.ts', 'ShapesSwitch');
    recorder.doSwitch(factory.create(pkg.getShape()));
    expect(calls).toEqual(['caseShape', 'caseNamed', 'caseScaled', 'defaultCase']);
    calls.length = 0;
    recorder.doSwitch(factory.create(pkg.getAttribute()));
    expect(calls).toEqual(['caseAttribute', 'caseValued', 'caseNamed', 'defaultCase']);
  });

  it('saves a Shape to XMI and loads it back', async () => {
    const { pkg, factory } = await shapes();
    const resourceSet = new ResourceSetImpl();
    resourceSet.getPackageRegistry().register(pkg);
    registerXmiFormat(resourceSet.getResourceFactoryRegistry());
    const resource = resourceSet.createResource(URI.parse('mem:/shape.xmi'));
    const shape = factory.create(pkg.getShape());
    shape.setName('square');
    shape.setScale(2);
    resource.getContents().add(shape);
    const bytes = await resource.getSerializer().serialize([shape], resource);
    expect(new TextDecoder().decode(bytes)).toContain('name="square" scale="2"');

    const loaded = resourceSet.createResource(URI.parse('mem:/loaded.xmi'));
    const [copy] = await loaded.getSerializer().deserialize(bytes, loaded);
    expect(copy!.eClass()).toBe(pkg.getShape());
    expect((copy as any).getName()).toBe('square');
    expect((copy as any).getScale()).toBe(2);
  });
});

const ECORE = 'http://www.eclipse.org/emf/2002/Ecore';
const xmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;');
const details = (source: string, entries: Record<string, string>) =>
  `<eAnnotations source="${source}">${Object.entries(entries)
    .map(([key, value]) => `<details key="${key}" value="${xmlEscape(value)}"/>`)
    .join('')}</eAnnotations>`;

/**
 * `Item extends Named, Node`, where the mix-in `Node` has a containment, a reference with an
 * opposite, a feature with custom get/set/unset, a derived feature, a primitive default and an
 * operation with a body; `SubItem extends Item` adds a feature of its own.
 */
const MIXIN_MODEL = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="${ECORE}" name="mix" nsURI="https://typemf.dev/test/mix" nsPrefix="mix">
  <eClassifiers xsi:type="ecore:EClass" name="Named" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="name" eType="ecore:EDataType ${ECORE}#//EString"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Node">
    <eOperations name="describe" eType="ecore:EDataType ${ECORE}#//EString">
      ${details('https://typemf.dev/generator', { body: 'return `${this.getLabel()}: ${this.getChildCount()}`;' })}
    </eOperations>
    <eStructuralFeatures xsi:type="ecore:EReference" name="children" upperBound="-1" eType="#//Child" containment="true"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="partner" eType="#//Partner" eOpposite="#//Partner/node"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="label" eType="ecore:EDataType ${ECORE}#//EString">
      ${details('https://typemf.dev/generator/feature', {
        get: "return this._label ?? 'none';",
        set: 'this._label = value?.toUpperCase();',
        unset: 'this._label = undefined;',
      })}
    </eStructuralFeatures>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="childCount" eType="ecore:EDataType ${ECORE}#//EInt"
        changeable="false" volatile="true" transient="true" derived="true">
      ${details('https://typemf.dev/generator/feature', { get: 'return this.getChildren().size();' })}
    </eStructuralFeatures>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="weight" eType="ecore:EDataType ${ECORE}#//EInt" defaultValueLiteral="5"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Item" eSuperTypes="#//Named #//Node"/>
  <eClassifiers xsi:type="ecore:EClass" name="SubItem" eSuperTypes="#//Item">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="extra" eType="ecore:EDataType ${ECORE}#//EString"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Child"/>
  <eClassifiers xsi:type="ecore:EClass" name="Partner">
    <eStructuralFeatures xsi:type="ecore:EReference" name="node" eType="#//Node" eOpposite="#//Node/partner"/>
  </eClassifiers>
</ecore:EPackage>`;

describe('a generated class with a mix-in (#29)', () => {
  let generated: GeneratedModule;

  beforeAll(async () => {
    generated = await generateModule(await loadEcoreText(MIXIN_MODEL));
  });

  afterAll(async () => {
    await generated.dispose();
  });

  async function mix() {
    const pkg = (await generated.load('impl/MixPackageImpl.ts')).MixPackageImpl.eINSTANCE;
    return { pkg, factory: pkg.getEFactoryInstance() };
  }

  it('type-checks', () => {
    expect(generated.typeErrors()).toBe('');
  });

  it('implements the features and operations of the mix-in in the class itself', () => {
    const item = generated.content('impl/ItemImpl.ts');
    expect(item).toContain('export class ItemImpl extends NamedImpl implements Item');
    expect(item).toContain('getPartner()');
    expect(item).toContain('describe()');
    expect(item).toContain('getMixPackageRef().getNode_Weight()');
    expect(item).not.toContain('getName()');
    expect(generated.content('types/Item.ts')).toContain('export interface Item extends Named, Node');
    expect(generated.content('impl/SubItemImpl.ts')).not.toContain('getPartner()');
  });

  for (const className of ['Node', 'Item', 'SubItem']) {
    it(`works on ${className} as on the mix-in's own class`, async () => {
      const { pkg, factory } = await mix();
      const node = factory.create(pkg.getEClassifier(className));

      // Containment.
      const child = factory.create(pkg.getChild());
      node.getChildren().add(child);
      expect(child.eContainer()).toBe(node);
      expect(child.eContainingFeature()).toBe(pkg.getNode_Children());
      expect(node.eGet(pkg.getNode_Children()).toArray()).toEqual([child]);
      expect(node.eIsSet(pkg.getNode_Children())).toBe(true);

      // Derived feature and operation with a body.
      expect(node.getChildCount()).toBe(1);
      expect(node.eGet(pkg.getNode_ChildCount())).toBe(1);
      node.eUnset(pkg.getNode_Children());
      expect(node.getChildren().size()).toBe(0);
      expect(node.eIsSet(pkg.getNode_Children())).toBe(false);
      expect(node.describe()).toBe('none: 0');

      // Reference with an opposite.
      const partner = factory.create(pkg.getPartner());
      node.setPartner(partner);
      expect(partner.getNode()).toBe(node);
      node.eUnset(pkg.getNode_Partner());
      expect(partner.getNode()).toBeUndefined();
      partner.eSet(pkg.getPartner_Node(), node);
      expect(node.eGet(pkg.getNode_Partner())).toBe(partner);

      // Custom get, set and unset.
      expect(node.getLabel()).toBe('none');
      expect(node.eIsSet(pkg.getNode_Label())).toBe(false);
      node.eSet(pkg.getNode_Label(), 'a');
      expect(node.getLabel()).toBe('A');
      expect(node.eIsSet(pkg.getNode_Label())).toBe(true);
      node.eUnset(pkg.getNode_Label());
      expect(node.eGet(pkg.getNode_Label())).toBe('none');

      // Primitive default, eIsSet, eUnset and the notification naming the mix-in's feature.
      const notifications: any[] = [];
      node.onDidChange((n: any) => notifications.push(n));
      expect(node.getWeight()).toBe(5);
      expect(node.eIsSet(pkg.getNode_Weight())).toBe(false);
      node.setWeight(7);
      expect(node.eIsSet(pkg.getNode_Weight())).toBe(true);
      node.eUnset(pkg.getNode_Weight());
      expect(node.eGet(pkg.getNode_Weight())).toBe(5);
      expect(notifications.map((n) => [n.eventType, n.feature, n.oldValue, n.newValue])).toEqual([
        ['SET', pkg.getNode_Weight(), 5, 7],
        ['SET', pkg.getNode_Weight(), 7, 5],
      ]);

      // A feature of another class.
      const foreign = pkg.getPartner_Node();
      expect(() => node.eGet(foreign)).toThrow(/The feature 'node' is not a valid feature/);
      expect(() => node.eIsSet(foreign)).toThrow(/The feature 'node' is not a valid feature/);
      expect(() => node.eSet(foreign, node)).toThrow(/The feature 'node' is not a valid changeable feature/);
      expect(() => node.eUnset(foreign)).toThrow(/The feature 'node' is not a valid changeable feature/);
    });
  }

  it('keeps the features of the first supertype and of a subclass apart from the mix-in', async () => {
    const { pkg, factory } = await mix();
    const subItem = factory.create(pkg.getSubItem());
    subItem.setName('n');
    subItem.setExtra('x');
    subItem.setWeight(9);
    expect(subItem.eGet(pkg.getNamed_Name())).toBe('n');
    expect(subItem.eGet(pkg.getSubItem_Extra())).toBe('x');
    expect(subItem.eGet(pkg.getNode_Weight())).toBe(9);
    subItem.eSet(pkg.getSubItem_Extra(), 'y');
    expect(subItem.getExtra()).toBe('y');
    expect(subItem.getName()).toBe('n');
  });
});
