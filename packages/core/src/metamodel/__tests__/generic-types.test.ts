import { describe, expect, it } from 'vitest';
import { EAttributeImpl } from '../impl/EAttributeImpl.js';
import { EClassImpl } from '../impl/EClassImpl.js';
import { EDataTypeImpl } from '../impl/EDataTypeImpl.js';
import { EGenericTypeImpl } from '../impl/EGenericTypeImpl.js';
import { ETypeParameterImpl } from '../impl/ETypeParameterImpl.js';
import { EOperationImpl } from '../impl/EOperationImpl.js';
import { EReferenceImpl } from '../impl/EReferenceImpl.js';
import { EClassifier } from '../types/EClassifier.js';
import { EObject } from '../types/EObject.js';
import { EStructuralFeature } from '../types/EStructuralFeature.js';
import { ETypedElement } from '../types/ETypedElement.js';
import { EcorePackageImpl } from '../impl/EcorePackageImpl.js';
import { createProxy } from '../../resource/proxy.js';
import { URI } from '../../resource/uri.js';
// Ecore must be initialized before metaclass instances can be created.
void EcorePackageImpl.eINSTANCE;

function feature(owner: EObject, name: string): EStructuralFeature {
  const found = owner.eClass().getEStructuralFeature(name);
  if (!found) throw new Error(`No real feature named '${name}' on ${owner.eClass().getName()}.`);
  return found;
}

function genericClassifier() {
  const javaClass = new EDataTypeImpl();
  javaClass.setName('EJavaClass');
  const t = new ETypeParameterImpl();
  t.setName('T');
  javaClass.getETypeParameters().add(t);
  return { javaClass, t };
}

describe('type parameters and generic types', () => {
  it('a classifier has no type parameters by default', () => {
    expect(new EDataTypeImpl().getETypeParameters().size()).toBe(0);
    const { javaClass, t } = genericClassifier();
    expect(javaClass.getETypeParameters().size()).toBe(1);
    expect(javaClass.getETypeParameters().get(0)).toBe(t);
    expect(t.getName()).toBe('T');
  });

  it('an EGenericType holds a classifier and type arguments', () => {
    const { javaClass } = genericClassifier();
    const bound = new EDataTypeImpl();
    bound.setName('EString');
    const arg = new EGenericTypeImpl();
    arg.setEClassifier(bound);
    const unbound = new EGenericTypeImpl();
    const gt = new EGenericTypeImpl();
    gt.setEClassifier(javaClass);
    gt.getETypeArguments().add(arg);
    gt.getETypeArguments().add(unbound);
    expect(gt.getETypeArguments().get(0).getEClassifier()).toBe(bound);
    expect(gt.getETypeArguments().get(1).getEClassifier()).toBeUndefined();
    expect(gt.getETypeArguments().get(1).getETypeParameter()).toBeUndefined();
  });

  it("setEGenericType() sets eType to the generic type's classifier", () => {
    const { javaClass } = genericClassifier();
    const gt = new EGenericTypeImpl();
    gt.setEClassifier(javaClass);
    const attr = new EAttributeImpl();
    attr.setEGenericType(gt);
    expect(attr.getEGenericType()).toBe(gt);
    expect(attr.getEType()).toBe(javaClass);
  });

  it('getERawType() returns the classifier', () => {
    const { javaClass } = genericClassifier();
    const gt = new EGenericTypeImpl();
    gt.setEClassifier(javaClass);
    expect(gt.getERawType()).toBe(javaClass);
  });

  it('getERawType() returns EJavaObject for an unbounded type parameter', () => {
    const param = new ETypeParameterImpl();
    param.setName('T');
    const gt = new EGenericTypeImpl();
    gt.setETypeParameter(param);
    expect(gt.getERawType()?.getName()).toBe('EJavaObject');
  });

  it('setEGenericType() with an unbounded type parameter sets eType to EJavaObject', () => {
    const param = new ETypeParameterImpl();
    param.setName('T');
    const gt = new EGenericTypeImpl();
    gt.setETypeParameter(param);
    const attr = new EAttributeImpl();
    attr.setEGenericType(gt);
    expect(attr.getEGenericType()).toBe(gt);
    expect(attr.getEType()?.getName()).toBe('EJavaObject');
  });

  it('setEType() clears the generic type', () => {
    const { javaClass } = genericClassifier();
    const gt = new EGenericTypeImpl();
    gt.setEClassifier(javaClass);
    const attr = new EAttributeImpl();
    attr.setEGenericType(gt);
    const other = new EDataTypeImpl();
    attr.setEType(other);
    expect(attr.getEType()).toBe(other);
    expect(attr.getEGenericType()).toBeUndefined();
  });

  it('eTypeParameters, eGenericType and the EGenericType features are reachable reflectively', () => {
    const { javaClass, t } = genericClassifier();
    expect(javaClass.eGet(feature(javaClass, 'eTypeParameters'))).toBe(javaClass.getETypeParameters());
    expect(javaClass.eIsSet(feature(javaClass, 'eTypeParameters'))).toBe(true);
    javaClass.eUnset(feature(javaClass, 'eTypeParameters'));
    expect(javaClass.getETypeParameters().size()).toBe(0);
    javaClass.eSet(feature(javaClass, 'eTypeParameters'), [t]);
    expect(javaClass.getETypeParameters().get(0)).toBe(t);

    const gt = new EGenericTypeImpl();
    const attr = new EAttributeImpl();
    attr.eSet(feature(attr, 'eGenericType'), gt);
    expect(attr.eGet(feature(attr, 'eGenericType'))).toBe(gt);
    gt.setETypeParameter(t);
    expect(attr.eIsSet(feature(attr, 'eGenericType'))).toBe(true);
    attr.eUnset(feature(attr, 'eGenericType'));
    expect(attr.getEGenericType()).toBeUndefined();

    gt.eSet(feature(gt, 'eClassifier'), javaClass);
    expect(gt.eGet(feature(gt, 'eClassifier'))).toBe(javaClass);
    gt.eSet(feature(gt, 'eTypeParameter'), t);
    expect(gt.eGet(feature(gt, 'eTypeParameter'))).toBe(t);
    expect(gt.eIsSet(feature(gt, 'eTypeArguments'))).toBe(false);
  });
});

describe('eType of an element with a generic type (#28)', () => {
  const ecore = EcorePackageImpl.eINSTANCE;
  const generic = (init: (g: EGenericTypeImpl) => void) => {
    const g = new EGenericTypeImpl();
    init(g);
    return g;
  };
  /** A type parameter with the given bounds. */
  const parameter = (...bounds: EClassifier[]) => {
    const t = new ETypeParameterImpl();
    for (const bound of bounds) t.getEBounds().add(generic((g) => g.setEClassifier(bound)));
    return t;
  };
  const typeOf = (element: ETypedElement, t: ETypeParameterImpl) => {
    element.setEGenericType(generic((g) => g.setETypeParameter(t)));
    return element.getEType();
  };

  it('follows the classifier of the generic type', () => {
    const attr = new EAttributeImpl();
    const gt = new EGenericTypeImpl();
    attr.setEGenericType(gt);
    expect(attr.getEType()).toBe(ecore.getEJavaObject());
    gt.setEClassifier(ecore.getEString());
    expect(attr.getEType()).toBe(ecore.getEString());
    expect(attr.eGet(feature(attr, 'eType'))).toBe(ecore.getEString());
  });

  it('is set unless the generic type has type arguments or a type parameter, as in EMF; eGenericType the other way round', () => {
    const attr = new EAttributeImpl();
    const isSet = () => ['eType', 'eGenericType'].map((name) => attr.eIsSet(feature(attr, name)));
    expect(isSet()).toEqual([false, false]);
    attr.setEType(ecore.getEString());
    expect(isSet()).toEqual([true, false]);
    const gt = generic((g) => g.setEClassifier(ecore.getEJavaClass()));
    attr.setEGenericType(gt);
    expect(isSet()).toEqual([true, false]);
    gt.getETypeArguments().add(new EGenericTypeImpl());
    expect(isSet()).toEqual([false, true]);
    attr.setEGenericType(generic((g) => g.setETypeParameter(new ETypeParameterImpl())));
    expect(isSet()).toEqual([false, true]);
    attr.setEType(undefined);
    expect(isSet()).toEqual([false, false]);
  });

  it('notifies the types before and after', () => {
    const attr = new EAttributeImpl();
    attr.setEType(ecore.getEString());
    const seen: unknown[] = [];
    attr.onDidChange((n) => seen.push([n.oldValue, n.newValue, n.wasSet]), feature(attr, 'eType'));
    attr.setEGenericType(generic((g) => g.setEClassifier(ecore.getEInt())));
    attr.setEType(ecore.getEDate());
    expect(seen).toEqual([
      [ecore.getEString(), ecore.getEInt(), true],
      [ecore.getEInt(), ecore.getEDate(), true],
    ]);
  });

  it('is notified when the classifier or type parameter of the generic type changes, as in EMF', () => {
    const ref = new EReferenceImpl();
    const gt = new EGenericTypeImpl();
    ref.setEGenericType(gt);
    const target = new EClassImpl();
    const seen: unknown[] = [];
    ref.onDidChange((n) => seen.push([n.oldValue, n.newValue]), feature(ref, 'eType'));
    gt.setEClassifier(target);
    gt.setEClassifier(undefined);
    gt.setETypeParameter(parameter(target));
    expect(seen).toEqual([
      [ecore.getEJavaObject(), target],
      [target, ecore.getEJavaObject()],
      [ecore.getEJavaObject(), target],
    ]);
    // A type argument is no generic type of the reference.
    const argument = new EGenericTypeImpl();
    gt.getETypeArguments().add(argument);
    argument.setEClassifier(ecore.getEString());
    expect(seen).toHaveLength(3);
  });

  it('forgets the target found for a proxy once the classifier of the generic type changes', () => {
    const ref = new EReferenceImpl();
    const gt = new EGenericTypeImpl();
    ref.setEGenericType(gt);
    gt.setEClassifier(createProxy(ecore.getEClass(), URI.parse('other.ecore#//A')) as EClassifier);
    const a = new EClassImpl();
    // What ResourceSet.resolveFeature stores.
    ref.eBasicSetValue(feature(ref, 'eType'), a);
    expect(ref.getEType()).toBe(a);
    const proxyB = createProxy(ecore.getEClass(), URI.parse('other.ecore#//B')) as EClassifier;
    gt.setEClassifier(proxyB);
    expect(ref.getEType()).toBe(proxyB);
  });

  it('of a type parameter is a class for a reference and a data type for an attribute, as in EMF', () => {
    const port = new EClassImpl();
    const name = ecore.getEString();
    expect(typeOf(new EReferenceImpl(), parameter())).toBe(ecore.getEObject());
    expect(typeOf(new EReferenceImpl(), parameter(name))).toBe(ecore.getEObject());
    expect(typeOf(new EReferenceImpl(), parameter(name, port))).toBe(port);
    expect(typeOf(new EAttributeImpl(), parameter())).toBe(ecore.getEJavaObject());
    expect(typeOf(new EAttributeImpl(), parameter(port))).toBe(ecore.getEJavaObject());
    expect(typeOf(new EAttributeImpl(), parameter(port, name))).toBe(name);
    expect(typeOf(new EOperationImpl(), parameter(port, name))).toBe(port);
    expect(typeOf(new EOperationImpl(), parameter())).toBe(ecore.getEJavaObject());
  });

  it('of a supertype that is a type parameter is a class', () => {
    const c = new EClassImpl();
    const superType = generic((g) => g.setETypeParameter(parameter()));
    c.getEGenericSuperTypes().add(superType);
    expect(superType.getERawType()).toBe(ecore.getEObject());
  });
});

describe('EClass.eGenericSuperTypes', () => {
  it('is empty by default and reachable reflectively', () => {
    const c = new EClassImpl();
    expect(c.getEGenericSuperTypes().size()).toBe(0);
    const gt = new EGenericTypeImpl();
    c.getEGenericSuperTypes().add(gt);
    expect(c.getEGenericSuperTypes().get(0)).toBe(gt);

    const f = feature(c, 'eGenericSuperTypes');
    expect(c.eGet(f)).toBe(c.getEGenericSuperTypes());
    expect(c.eIsSet(f)).toBe(true);
    c.eUnset(f);
    expect(c.getEGenericSuperTypes().size()).toBe(0);
    c.eSet(f, [gt]);
    expect(c.getEGenericSuperTypes().get(0)).toBe(gt);
  });

  it('is independent of eSuperTypes', () => {
    const c = new EClassImpl();
    const base = new EClassImpl();
    c.getESuperTypes().add(base);
    c.getEGenericSuperTypes().add(new EGenericTypeImpl());
    expect(c.getESuperTypes().size()).toBe(1);
    expect(c.getEGenericSuperTypes().size()).toBe(1);
  });
});
