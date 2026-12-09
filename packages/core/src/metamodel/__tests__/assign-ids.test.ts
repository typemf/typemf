import { EAttributeImpl } from '../impl/EAttributeImpl.js';
import { EClassImpl } from '../impl/EClassImpl.js';
import { EOperationImpl } from '../impl/EOperationImpl.js';
import { EPackageImpl } from '../impl/EPackageImpl.js';
import { assignFreshIds } from '../util/assign-ids.js';
import { describe, expect, it } from 'vitest';
import { buildSampleMetamodel } from './sample-metamodel.js';

describe('assignFreshIds', () => {
  it('assigns classifierID in declaration order across the whole package', () => {
    const { libraryPackage, bookClass, audioBookClass, libraryClass } = buildSampleMetamodel();
    assignFreshIds(libraryPackage);

    const classifiers = libraryPackage.getEClassifiers().toArray();
    expect(classifiers.map((c) => c.getClassifierID())).toEqual(classifiers.map((_, i) => i));
    expect(bookClass.getClassifierID()).toBeLessThan(audioBookClass.getClassifierID());
    expect(audioBookClass.getClassifierID()).toBeLessThan(libraryClass.getClassifierID());
  });

  it("continues a subclass's featureIDs after the inherited ones", () => {
    const { libraryPackage, bookClass, audioBookClass, titleAttr, pageCountAttr, narratorAttr } =
      buildSampleMetamodel();
    assignFreshIds(libraryPackage);

    expect(titleAttr.getFeatureID()).toBe(0);
    expect(pageCountAttr.getFeatureID()).toBe(1);
    // AudioBook's narrator continues after Book's two features.
    expect(narratorAttr.getFeatureID()).toBe(2);
    expect(bookClass.getEStructuralFeatures().size()).toBe(2);
    expect(audioBookClass.getEStructuralFeatures().size()).toBe(1);
  });

  it('keeps getEAllStructuralFeatures() in inherited-then-own order', () => {
    const { libraryPackage, audioBookClass, titleAttr, pageCountAttr, narratorAttr } = buildSampleMetamodel();
    assignFreshIds(libraryPackage);

    expect([...audioBookClass.getEAllStructuralFeatures()]).toEqual([titleAttr, pageCountAttr, narratorAttr]);
  });

  it('gives the same result when called twice', () => {
    const { libraryPackage, bookClass } = buildSampleMetamodel();
    assignFreshIds(libraryPackage);
    const firstId = bookClass.getClassifierID();
    assignFreshIds(libraryPackage);
    expect(bookClass.getClassifierID()).toBe(firstId);
  });
});

describe('assignFreshIds with several supertypes (#29)', () => {
  /** shapes2.ecore of the EMF check: `Scaled extends Sized` with `doubled()`, `Shape extends Named, Scaled`. */
  function shapes() {
    const eClass = (name: string, ...superTypes: EClassImpl[]) => {
      const c = new EClassImpl();
      c.setName(name);
      for (const superType of superTypes) c.getESuperTypes().add(superType);
      return c;
    };
    const feature = (owner: EClassImpl, name: string) => {
      const a = new EAttributeImpl();
      a.setName(name);
      owner.getEStructuralFeatures().add(a);
      return a;
    };
    const operation = (owner: EClassImpl, name: string) => {
      const op = new EOperationImpl();
      op.setName(name);
      owner.getEOperations().add(op);
      return op;
    };
    const named = eClass('Named');
    const name = feature(named, 'name');
    const describeOp = operation(named, 'describe');
    const sized = eClass('Sized');
    const size = feature(sized, 'size');
    const scaled = eClass('Scaled', sized);
    const scale = feature(scaled, 'scale');
    const doubled = operation(scaled, 'doubled');
    const shape = eClass('Shape', named, scaled);
    const pkg = new EPackageImpl();
    pkg.setName('shapes');
    for (const c of [named, sized, scaled, shape]) pkg.getEClassifiers().add(c);
    return { pkg, shape, name, describeOp, size, scale, doubled };
  }

  it("gives a feature and an operation their index in the class declaring them, as EMF's EClassImpl", () => {
    const { pkg, name, describeOp, size, scale, doubled } = shapes();
    assignFreshIds(pkg);
    expect([name, size, scale].map((f) => f.getFeatureID())).toEqual([0, 0, 1]);
    expect([describeOp, doubled].map((op) => op.getOperationID())).toEqual([0, 0]);
  });

  it('leaves the IDs in a class with several supertypes to EClass.getFeatureID() and getOperationID()', () => {
    const { pkg, shape, name, describeOp, size, scale, doubled } = shapes();
    assignFreshIds(pkg);
    expect([name, size, scale].map((f) => shape.getFeatureID(f))).toEqual([0, 1, 2]);
    expect([describeOp, doubled].map((op) => shape.getOperationID(op))).toEqual([0, 1]);
    expect(shape.getEOperation(1)).toBe(doubled);
  });
});
