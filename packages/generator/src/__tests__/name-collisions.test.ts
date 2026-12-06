import { EClassImpl, EPackage, EPackageImpl, EReferenceImpl } from '@typemf/core';
import { basename } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GeneratedModule, generateModule, loadEcoreText, recordingSwitch } from './generated-module.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** A package `names` with the given classifiers. */
function ecore(classifiers: string): Promise<EPackage> {
  return loadEcoreText(`<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="names" nsURI="https://typemf.dev/test/names" nsPrefix="nms">
  ${classifiers}
</ecore:EPackage>
`);
}

const eClass = (name: string, ...members: string[]) =>
  `<eClassifiers xsi:type="ecore:EClass" name="${name}">${members.join('')}</eClassifiers>`;
const attribute = (name: string, type = 'EString') =>
  `<eStructuralFeatures xsi:type="ecore:EAttribute" name="${name}" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//${type}"/>`;
const operation = (name: string, ...parameters: string[]) =>
  `<eOperations name="${name}">${parameters
    .map((p) => `<eParameters name="${p}" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString"/>`)
    .join('')}</eOperations>`;

describe('names that collide with names of the generated code (#32)', () => {
  const modules: GeneratedModule[] = [];

  afterEach(async () => {
    for (const module of modules.splice(0)) await module.dispose();
  });

  /** The generated package and its `Ids`, after checking that the generated code has no type errors. */
  async function generated(pkg: EPackage, options: Record<string, unknown> = {}) {
    const module = await generateModule(pkg, options);
    modules.push(module);
    expect(module.typeErrors()).toBe('');
    const root = await module.load('NamesPackage.ts');
    const instance = (await module.load('impl/NamesPackageImpl.ts')).NamesPackageImpl.eINSTANCE;
    const create = (name: string): any => instance.getEFactoryInstance().create(instance.getEClassifier(name));
    return { module, root, instance, create };
  }

  const nameOf = (element: { getName(): string | undefined }) => element.getName();

  /** Sets and reads the feature `name` of `object`, reflectively. */
  function expectFeatureWorks(object: any, name: string) {
    const feature = object.eClass().getEStructuralFeature(name);
    expect(object.eIsSet(feature)).toBe(false);
    object.eSet(feature, 'x');
    expect(object.eGet(feature)).toBe('x');
    object.eUnset(feature);
    expect(object.eIsSet(feature)).toBe(false);
  }

  describe('the keys of Ids', () => {
    it('of a feature `self` is `self_`, next to the classifier ID', async () => {
      const { root, instance, create } = await generated(
        await ecore(eClass('Reference', attribute('name'), attribute('self', 'EBoolean')) + eClass('Book'))
      );
      expect(root.Ids).toEqual({ Reference: { self: 0, name: 0, self_: 1 }, Book: { self: 1 } });
      expect(instance.getReference().getClassifierID()).toBe(0);
      expect(instance.getBook().getClassifierID()).toBe(1);
      expect(create('Book').eClass().getName()).toBe('Book');

      const self = instance.getReference_Self();
      expect([self.getName(), self.getFeatureID()]).toEqual(['self', 1]);
      const reference = create('Reference');
      reference.eSet(self, true);
      expect(reference.isSelf()).toBe(true);
      expect(reference.eGet(self)).toBe(true);
      expect(reference.getName()).toBeUndefined();
    });

    it('of features `op0` and `op0_p0` stay apart from those of operations and parameters', async () => {
      const { root, instance, create } = await generated(
        await ecore(eClass('Shape', operation('run', 'x'), attribute('op0'), attribute('op0_p0')))
      );
      expect(root.Ids).toEqual({ Shape: { self: 0, op0_: 0, op0_p0: 1, op0: 0 } });
      expect(instance.getShape_Op0().getName()).toBe('op0');
      expect(instance.getShape_Op0_p0().getName()).toBe('op0_p0');
      const run = instance.getShape().getEOperations().get(0);
      expect([run.getName(), run.getOperationID()]).toEqual(['run', 0]);
      expect([...run.getEParameters()].map(nameOf)).toEqual(['x']);
      for (const name of ['op0', 'op0_p0']) expectFeatureWorks(create('Shape'), name);
    });

    it('of features `self` and `self_` in one class differ', async () => {
      const { root } = await generated(
        await ecore(eClass('A', attribute('self_'), attribute('self'), attribute('self__')))
      );
      expect(root.Ids).toEqual({ A: { self: 0, self__: 0, self_: 1, self___: 2 } });
    });

    it('of a feature `op0` in a class without operations is `op0_`', async () => {
      const { root } = await generated(await ecore(eClass('A', attribute('op0'), attribute('op'), attribute('op0a'))));
      expect(root.Ids).toEqual({ A: { self: 0, op0_: 0, op: 1, op0a: 2 } });
    });

    it('of a feature `__proto__` is a key', async () => {
      const { root, instance, create } = await generated(
        await ecore(eClass('A', attribute('x'), attribute('__proto__')))
      );
      expect(root.Ids).toEqual({ A: { self: 0, x: 0, __proto___: 1 } });
      expect(instance.getA().getEStructuralFeature('__proto__').getFeatureID()).toBe(1);
      expectFeatureWorks(create('A'), '__proto__');
    });
  });

  it('opposites and keys of features with such names are set', async () => {
    const { instance, create } = await generated(
      await ecore(
        eClass(
          'Owner',
          operation('run', 'x'),
          '<eStructuralFeatures xsi:type="ecore:EReference" name="op0" upperBound="-1" eType="#//Part" containment="true" eOpposite="#//Part/self" eKeys="#//Part/op0_p0"/>'
        ) +
          eClass(
            'Part',
            operation('run', 'x'),
            '<eStructuralFeatures xsi:type="ecore:EReference" name="self" eType="#//Owner" eOpposite="#//Owner/op0"/>',
            attribute('op0_p0')
          )
      )
    );
    expect(instance.getOwner_Op0().getEOpposite()).toBe(instance.getPart_Self());
    expect(instance.getPart_Self().getEOpposite()).toBe(instance.getOwner_Op0());
    expect([...instance.getOwner_Op0().getEKeys()]).toEqual([instance.getPart_Op0_p0()]);
    const owner = create('Owner');
    const part = create('Part');
    owner.getOp0().add(part);
    expect(part.getSelf()).toBe(owner);
  });

  describe('the fields of the package', () => {
    it('of a class `A_b` and a feature `A.b` differ', async () => {
      const { instance } = await generated(await ecore(eClass('A', attribute('b')) + eClass('A_b') + eClass('A_b_')));
      expect([...instance.getEClassifiers()].map(nameOf)).toEqual(['A', 'A_b', 'A_b_']);
      expect(instance.getA_b()).toBe(instance.getEClassifier('A_b'));
      expect(instance.getA_b_()).toBe(instance.getEClassifier('A_b_'));
      expect(instance.getA_B()).toBe(instance.getA().getEStructuralFeature('b'));
    });

    it('of a class `Shape_op0` and the first operation of `Shape` differ', async () => {
      const { instance } = await generated(
        await ecore(eClass('Shape', operation('run', 'x')) + eClass('Shape_op0') + eClass('Shape_op0_p0'))
      );
      expect([...instance.getEClassifiers()].map(nameOf)).toEqual(['Shape', 'Shape_op0', 'Shape_op0_p0']);
      const run = instance.getShape().getEOperations().get(0);
      expect(run.getName()).toBe('run');
      expect([...run.getEParameters()].map(nameOf)).toEqual(['x']);
    });

    it("are not those of core's EPackageImpl", async () => {
      const { instance } = await generated(await ecore(eClass('name') + eClass('eProxy') + eClass('eClassifiers')));
      expect(instance.getName()).toBe('names');
      expect(instance.eIsProxy()).toBe(false);
      expect([...instance.getEClassifiers()]).toEqual([
        instance.getname(),
        instance.geteProxy(),
        instance.geteClassifiers(),
      ]);
    });
  });

  it('a class `Ids` is generated, and the object is called `Ids_`', async () => {
    const { module, root, create } = await generated(await ecore(eClass('Ids', attribute('self')) + eClass('B')));
    expect(root.Ids_).toEqual({ Ids: { self: 0, self_: 0 }, B: { self: 1 } });
    expect(create('Ids').eClass().getName()).toBe('Ids');
    const { recorder, calls } = await recordingSwitch(module, 'util/NamesSwitch.ts', 'NamesSwitch');
    recorder.doSwitch(create('Ids'));
    expect(calls).toEqual(['caseIds', 'defaultCase']);
  });

  it('of classes `Ids` and `Ids_`, the object is called `Ids__`', async () => {
    const { root } = await generated(await ecore(eClass('Ids') + eClass('Ids_')));
    expect(root.Ids__).toEqual({ Ids: { self: 0 }, Ids_: { self: 1 } });
  });

  describe('the accessor of a class', () => {
    it("named as an accessor of core's EPackage gets a `_`", async () => {
      const names = ['Name', 'NsURI', 'NsPrefix', 'EFactoryInstance', 'EClassifiers', 'EAnnotations', 'ESubpackages'];
      const { module, instance, create } = await generated(
        await ecore(names.map((n) => eClass(n, attribute('x'))).join(''))
      );
      for (const name of names) {
        expect(instance[`get${name}_`]()).toBe(instance.getEClassifier(name));
        expect(create(name).eClass()).toBe(instance.getEClassifier(name));
      }
      expect(instance.getName()).toBe('names');
      expect(instance.getNsURI()).toBe('https://typemf.dev/test/names');
      expect(instance.getNsPrefix()).toBe('nms');
      expect(instance.getName_X().getName()).toBe('x');
      const { isName } = await module.load('util/NamesTypeGuards.ts');
      expect(isName(create('Name'))).toBe(true);
      expect(isName(create('NsURI'))).toBe(false);
    });

    it('named `EClassifier` leaves the lookup by name alone', async () => {
      const { instance } = await generated(await ecore(eClass('EClassifier') + eClass('Other')));
      expect(instance.getEClassifier('Other').getName()).toBe('Other');
      expect(instance.getEClassifier('EClassifier')).toBe(instance.getEClassifier_());
    });

    it('gets a `_` in a package with a class `EPackage` too', async () => {
      const { instance } = await generated(
        await ecore(
          eClass('EPackage', operation('getEClassifier', 'name'), attribute('name')) +
            eClass('EClassifier') +
            eClass('Name')
        )
      );
      expect(instance.getEClassifier('EPackage')).toBe(instance.getEPackage());
      expect(instance.getEClassifier('EClassifier')).toBe(instance.getEClassifier_());
      expect(instance.getEClassifier('Name')).toBe(instance.getName_());
    });

    it('of another package is used by its name', async () => {
      const other = await ecore(eClass('Name'));
      const otherModule = await generateModule(other);
      modules.push(otherModule);

      const pkg = new EPackageImpl();
      pkg.setName('users');
      pkg.setNsURI('https://typemf.dev/test/users');
      pkg.setNsPrefix('usr');
      const user = new EClassImpl();
      user.setName('User');
      const reference = new EReferenceImpl();
      reference.setName('called');
      reference.setEType(other.getEClassifier('Name'));
      user.getEStructuralFeatures().add(reference);
      pkg.getEClassifiers().add(user);

      const module = await generateModule(pkg, {
        'package-imports': { 'https://typemf.dev/test/names': `../${basename(otherModule.dir)}` },
      });
      modules.push(module);
      expect(module.typeErrors()).toBe('');
      const users = (await module.load('impl/UsersPackageImpl.ts')).UsersPackageImpl.eINSTANCE;
      expect(users.getUser_Called().getEType().getName()).toBe('Name');
    });
  });
});
