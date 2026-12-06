import { describe, expect, it, vi } from 'vitest';
import { resolveAgainstPackage } from '../../resource/resource-set-impl.js';
import { Ids } from '../EcorePackage.js';
import { DynamicEFactoryImpl } from '../impl/DynamicEFactoryImpl.js';
import { EClassImpl } from '../impl/EClassImpl.js';
import { EcoreFactoryImpl } from '../impl/EcoreFactoryImpl.js';
import { EcorePackageImpl } from '../impl/EcorePackageImpl.js';
import { EPackageImpl } from '../impl/EPackageImpl.js';
import { createInstanceOf } from '../impl/metamodel-helpers.js';
import { EObject } from '../types/EObject.js';
import { EOperation } from '../types/EOperation.js';
import { EcoreSwitch } from '../util/EcoreSwitch.js';
import { buildSampleMetamodel } from './sample-metamodel.js';

const ecore = EcorePackageImpl.eINSTANCE;

/** `name(parameter:Type, ...): Type throws Type`, as the EMF run for #87 prints an operation. */
function signature(op: EOperation): string {
  const parameters = op.getEParameters().map((p) => `${p.getName()}:${p.getEType()?.getName()}`);
  const exceptions = op.getEExceptions().map((e) => e.getName());
  const type = op.getEType()?.getName() ?? 'void';
  return `${op.getName()}(${parameters.join(', ')}): ${type}${exceptions.length > 0 ? ` throws ${exceptions.join(', ')}` : ''}`;
}

/** The expected values are those of EMF 2.42's `EcorePackage`, run for #87. */
describe("Ecore's EObject classifier", () => {
  it('is a concrete class at its place in the package, without supertypes and features', () => {
    const eObject = ecore.getEObject();
    expect(ecore.getEClassifier('EObject')).toBe(eObject);
    expect(eObject.eClass()).toBe(ecore.getEClass());
    expect(eObject.getEPackage()).toBe(ecore);
    expect(ecore.getEClassifiers().size()).toBe(53);
    expect(ecore.getEClassifiers().get(10)).toBe(eObject);
    expect(eObject.getClassifierID()).toBe(10);
    expect(Ids.EObject.self).toBe(10);
    expect(eObject.isAbstract()).toBe(false);
    expect(eObject.isInterface()).toBe(false);
    expect(eObject.getESuperTypes().isEmpty()).toBe(true);
    expect(eObject.getEAllStructuralFeatures().isEmpty()).toBe(true);
  });

  it("gives the classes after it EMF's IDs", () => {
    expect(
      [
        ecore.getEOperation(),
        ecore.getEPackage(),
        ecore.getEParameter(),
        ecore.getEReference(),
        ecore.getEStructuralFeature(),
        ecore.getETypedElement(),
      ].map((c) => c.getClassifierID())
    ).toEqual([11, 12, 13, 14, 15, 16]);
  });

  it("has EMF's operations", () => {
    const operations = ecore.getEObject().getEOperations().toArray();
    expect(operations.map((op) => op.getOperationID())).toEqual([...operations.keys()]);
    expect(operations.map(signature)).toEqual([
      'eClass(): EClass',
      'eIsProxy(): EBoolean',
      'eResource(): EResource',
      'eContainer(): EObject',
      'eContainingFeature(): EStructuralFeature',
      'eContainmentFeature(): EReference',
      'eContents(): EEList',
      'eAllContents(): ETreeIterator',
      'eCrossReferences(): EEList',
      'eGet(feature:EStructuralFeature): EJavaObject',
      'eGet(feature:EStructuralFeature, resolve:EBoolean): EJavaObject',
      'eSet(feature:EStructuralFeature, newValue:EJavaObject): void',
      'eIsSet(feature:EStructuralFeature): EBoolean',
      'eUnset(feature:EStructuralFeature): void',
      'eInvoke(operation:EOperation, arguments:EEList): EJavaObject throws EInvocationTargetException',
    ]);
  });

  it("is the type of an annotation's contents and references and of EFactory.create", () => {
    expect(ecore.getEAnnotation_Contents().getEType()).toBe(ecore.getEObject());
    expect(ecore.getEAnnotation_References().getEType()).toBe(ecore.getEObject());
    const create = ecore
      .getEFactory()
      .getEOperations()
      .find((op) => op.getName() === 'create')!;
    expect(create.getEType()).toBe(ecore.getEObject());
  });

  it('is no supertype of other classes in the metamodel', () => {
    expect(ecore.getEClass().getEAllSuperTypes().contains(ecore.getEObject())).toBe(false);
    expect(ecore.getEObject().isSuperTypeOf(ecore.getEClass())).toBe(false);
    expect(ecore.getEModelElement().isSuperTypeOf(ecore.getEObject())).toBe(false);
    expect(ecore.getEObject().isSuperTypeOf(ecore.getEObject())).toBe(true);
  });

  it('has every object as an instance', () => {
    const eObject = ecore.getEObject();
    const { bookClass } = buildSampleMetamodel();
    expect(eObject.isInstance(EcoreFactoryImpl.eINSTANCE.createEClass())).toBe(true);
    expect(eObject.isInstance(createInstanceOf(bookClass))).toBe(true);
    expect(eObject.isInstance(EcoreFactoryImpl.eINSTANCE.createEObject())).toBe(true);
    expect(eObject.isInstance('x')).toBe(false);
    expect(eObject.isInstance(undefined)).toBe(false);
    expect(eObject.isInstance(null)).toBe(false);
    expect(ecore.getEClass().isInstance(EcoreFactoryImpl.eINSTANCE.createEObject())).toBe(false);
  });

  it('is created by the factory, without a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const created = EcoreFactoryImpl.eINSTANCE.createEObject();
      expect(created.eClass()).toBe(ecore.getEObject());
      expect(created.eContents().isEmpty()).toBe(true);
      expect(EcoreFactoryImpl.eINSTANCE.create(ecore.getEObject()).eClass()).toBe(ecore.getEObject());
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('reaches the default case of the Switch', () => {
    class Recorder extends EcoreSwitch<string> {
      override caseEModelElement(): string {
        return 'caseEModelElement';
      }
      override defaultCase(_object: EObject): string {
        return 'defaultCase';
      }
    }
    expect(new Recorder().doSwitch(EcoreFactoryImpl.eINSTANCE.createEObject())).toBe('defaultCase');
    expect(new Recorder().doSwitch(ecore.getEObject())).toBe('caseEModelElement');
  });

  it('is found by its fragment', () => {
    expect(resolveAgainstPackage(ecore, '//EObject')).toBe(ecore.getEObject());
  });
});

describe("a user's class named EObject", () => {
  it('has only its own instances', () => {
    const own = new EClassImpl();
    own.setName('EObject');
    const other = new EClassImpl();
    other.setName('Other');
    const pkg = new EPackageImpl();
    pkg.setName('user');
    pkg.setNsURI('https://example.org/user');
    pkg.getEClassifiers().addAll([own, other]);
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());

    expect(own.isInstance(createInstanceOf(own))).toBe(true);
    expect(own.isInstance(createInstanceOf(other))).toBe(false);
    expect(own.isInstance(ecore.getEClass())).toBe(false);
  });
});
