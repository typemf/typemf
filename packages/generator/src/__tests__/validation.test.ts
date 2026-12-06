import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DynamicEFactoryImpl,
  EAttributeImpl,
  EClassImpl,
  EEnumImpl,
  EEnumLiteralImpl,
  EGenericTypeImpl,
  EOperationImpl,
  EPackageImpl,
  EParameterImpl,
} from '@typemf/core';
import { loadEcorePackage } from '../ecore-loader.js';
import { generate } from '../generate.js';
import { findUnnamedElements, findUnresolvedCollisions, metaclassAccessorCollision } from '../typescript-filters.js';
import { typescriptTemplateSet } from '../typescript-template-set.js';
import { annotatedDataType } from './sample-metamodel.js';

const fixturePath = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'Ecore.ecore');

describe('generate() validation', () => {
  it('throws and names the member when an operation collides with a generated getter', () => {
    const eStringType = annotatedDataType('EString', 'string');

    const fooClass = new EClassImpl();
    fooClass.setName('Foo');

    const nameAttr = new EAttributeImpl();
    nameAttr.setName('name');
    nameAttr.setEType(eStringType);
    fooClass.getEStructuralFeatures().add(nameAttr);

    // Collides with the getter generated for the "name" attribute.
    const collidingOp = new EOperationImpl();
    collidingOp.setName('getName');
    collidingOp.setEType(eStringType);
    fooClass.getEOperations().add(collidingOp);

    const pkg = new EPackageImpl();
    pkg.setName('test');
    pkg.setNsURI('http://example.com/test');
    pkg.setNsPrefix('test');
    pkg.getEClassifiers().add(eStringType);
    pkg.getEClassifiers().add(fooClass);
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());

    expect(() => generate(pkg, typescriptTemplateSet)).toThrow(/Foo\.getName/);
  });

  it('does not throw for a package without collisions', () => {
    const eStringType = annotatedDataType('EString', 'string');

    const fooClass = new EClassImpl();
    fooClass.setName('Foo');
    const nameAttr = new EAttributeImpl();
    nameAttr.setName('name');
    nameAttr.setEType(eStringType);
    fooClass.getEStructuralFeatures().add(nameAttr);

    const pkg = new EPackageImpl();
    pkg.setName('test');
    pkg.setNsURI('http://example.com/test');
    pkg.setNsPrefix('test');
    pkg.getEClassifiers().add(eStringType);
    pkg.getEClassifiers().add(fooClass);
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());

    expect(() => generate(pkg, typescriptTemplateSet)).not.toThrow();
  });
});

describe('findUnnamedElements', () => {
  it('reports nothing for a fully-named package', () => {
    const pkg = new EPackageImpl();
    pkg.setName('lib');
    const cls = new EClassImpl();
    cls.setName('Book');
    const attr = new EAttributeImpl();
    attr.setName('title');
    cls.getEStructuralFeatures().add(attr);
    const op = new EOperationImpl();
    op.setName('describe');
    const param = new EParameterImpl();
    param.setName('verbose');
    op.getEParameters().add(param);
    cls.getEOperations().add(op);
    pkg.getEClassifiers().add(cls);
    expect(findUnnamedElements(pkg)).toEqual([]);
  });

  it('reports an unnamed classifier', () => {
    const pkg = new EPackageImpl();
    pkg.setName('lib');
    const cls = new EClassImpl();
    pkg.getEClassifiers().add(cls);
    const problems = findUnnamedElements(pkg);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/classifier with no name/);
  });

  it('reports an unnamed feature, an unnamed operation, and an unnamed parameter, each naming its containing classifier', () => {
    const pkg = new EPackageImpl();
    pkg.setName('lib');
    const cls = new EClassImpl();
    cls.setName('Book');
    cls.getEStructuralFeatures().add(new EAttributeImpl()); // no name
    const op = new EOperationImpl();
    op.setName('describe');
    op.getEParameters().add(new EParameterImpl()); // no name
    cls.getEOperations().add(op);
    const namelessOp = new EOperationImpl(); // no name
    cls.getEOperations().add(namelessOp);
    pkg.getEClassifiers().add(cls);

    const problems = findUnnamedElements(pkg);
    expect(problems.some((p) => p.includes('Book') && p.includes('feature'))).toBe(true);
    expect(problems.some((p) => p.includes('Book') && p.includes('operation'))).toBe(true);
    expect(problems.some((p) => p.includes('Book.describe') && p.includes('parameter'))).toBe(true);
  });

  it('reports an unnamed enum literal', () => {
    const pkg = new EPackageImpl();
    pkg.setName('lib');
    const genre = new EEnumImpl();
    genre.setName('Genre');
    genre.getELiterals().add(new EEnumLiteralImpl()); // no name
    pkg.getEClassifiers().add(genre);
    const problems = findUnnamedElements(pkg);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/Genre.*enum literal/);
  });
});

describe('metaclassAccessorCollision', () => {
  it('finds the inherited operations getEAnnotation and getEClassifier in Ecore', async () => {
    const pkg = await loadEcorePackage(fixturePath);
    const annotationCollision = metaclassAccessorCollision('EAnnotation', pkg);
    expect(annotationCollision?.getName()).toBe('getEAnnotation');
    const classifierCollision = metaclassAccessorCollision('EClassifier', pkg);
    expect(classifierCollision?.getName()).toBe('getEClassifier');
    for (const c of pkg.getEClassifiers()) {
      if (c.getName() === 'EAnnotation' || c.getName() === 'EClassifier') continue;
      expect(metaclassAccessorCollision(c.getName()!, pkg)).toBeUndefined();
    }
  });
});

describe('findUnresolvedCollisions', () => {
  it('finds no unresolved collisions in Ecore', async () => {
    const pkg = await loadEcorePackage(fixturePath);
    const collisions = findUnresolvedCollisions(pkg);
    expect(collisions).toEqual([]);
  });
});

describe('findUnresolvedCollisions with several supertypes (#29)', () => {
  /** `Named` with `name`, `Valued extends Named`, and `Attribute extends Named, Valued`. */
  function diamond() {
    const eStringType = annotatedDataType('EString', 'string');
    const eClass = (name: string, ...superTypes: EClassImpl[]) => {
      const c = new EClassImpl();
      c.setName(name);
      for (const superType of superTypes) c.getESuperTypes().add(superType);
      return c;
    };
    const named = eClass('Named');
    const nameAttr = new EAttributeImpl();
    nameAttr.setName('name');
    nameAttr.setEType(eStringType);
    named.getEStructuralFeatures().add(nameAttr);
    const valued = eClass('Valued', named);
    const attribute = eClass('Attribute', named, valued);
    const pkg = new EPackageImpl();
    pkg.setName('test');
    pkg.setNsURI('http://example.com/test');
    pkg.setNsPrefix('test');
    pkg.getEClassifiers().add(eStringType);
    for (const c of [named, valued, attribute]) pkg.getEClassifiers().add(c);
    return { pkg, eStringType, named, eClass };
  }

  it('counts a feature reached twice in a diamond once', () => {
    expect(findUnresolvedCollisions(diamond().pkg)).toEqual([]);
  });

  it('reports a feature name from two supertypes, as EMF reports two features of one name', () => {
    const { pkg, eStringType, named, eClass } = diamond();
    const labeled = eClass('Labeled');
    const labelName = new EAttributeImpl();
    labelName.setName('name');
    labelName.setEType(eStringType);
    labeled.getEStructuralFeatures().add(labelName);
    const tag = eClass('Tag', named, labeled);
    pkg.getEClassifiers().add(labeled);
    pkg.getEClassifiers().add(tag);

    expect(findUnresolvedCollisions(pkg)).toEqual([
      { classifierName: 'Tag', memberName: 'getName', sources: ['Named.name getter', 'Labeled.name getter'] },
      { classifierName: 'Tag', memberName: 'setName', sources: ['Named.name setter', 'Labeled.name setter'] },
    ]);
    expect(() => generate(pkg, typescriptTemplateSet)).toThrow(/Tag\.getName: name collision/);
  });
});

describe('generate() with generic supertypes (#29, until #38)', () => {
  /** `Doc` with the supertypes `superTypes` and the generic supertype `Body`, out of `Named` and `Body`. */
  function docWithGenericBody(superTypes: 'Named' | 'Named, Body') {
    const eStringType = annotatedDataType('EString', 'string');
    const classWith = (name: string, featureName?: string) => {
      const c = new EClassImpl();
      c.setName(name);
      if (featureName !== undefined) {
        const a = new EAttributeImpl();
        a.setName(featureName);
        a.setEType(eStringType);
        c.getEStructuralFeatures().add(a);
      }
      return c;
    };
    const named = classWith('Named', 'name');
    const body = classWith('Body', 'body');
    const doc = classWith('Doc');
    doc.getESuperTypes().add(named);
    if (superTypes === 'Named, Body') doc.getESuperTypes().add(body);
    const generic = new EGenericTypeImpl();
    generic.setEClassifier(body);
    doc.getEGenericSuperTypes().add(generic);
    const pkg = new EPackageImpl();
    pkg.setName('test');
    pkg.setNsURI('http://example.com/test');
    pkg.setNsPrefix('test');
    for (const c of [eStringType, named, body, doc]) pkg.getEClassifiers().add(c);
    return pkg;
  }

  it('stops for a generic supertype missing from eSuperTypes, which the generated package would not register', () => {
    expect(() => generate(docWithGenericBody('Named'), typescriptTemplateSet)).toThrow(
      /Doc: the generic supertype Body is not in eSuperTypes/
    );
  });

  it('accepts a generic supertype that is in eSuperTypes', () => {
    expect(() => generate(docWithGenericBody('Named, Body'), typescriptTemplateSet)).not.toThrow();
  });
});
