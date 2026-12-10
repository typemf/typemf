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
import { findUnresolvedCollisions } from '../class-members.js';
import { findUnnamedElements, metaclassAccessorCollision } from '../typescript-filters.js';
import { typescriptTemplateSet } from '../typescript-template-set.js';
import { loadEcoreText } from './generated-module.js';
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

  it('reports an unnamed package', () => {
    const pkg = new EPackageImpl();
    expect(findUnnamedElements(pkg)).toEqual(['(this package): a package with no name']);
    pkg.setNsURI('https://typemf.dev/test/lib');
    expect(findUnnamedElements(pkg)).toEqual(['https://typemf.dev/test/lib: a package with no name']);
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

describe('redefined operations that stop the generation (#30)', () => {
  const ECORE = 'http://www.eclipse.org/emf/2002/Ecore#//';
  const eType = (type?: string) =>
    type === undefined ? '' : type.startsWith('E') ? `eType="ecore:EDataType ${ECORE}${type}"` : `eType="#//${type}"`;
  const op = (name: string, type?: string, flags = '', params: string[] = []) =>
    `<eOperations name="${name}" ${eType(type)} ${flags}>` +
    params.map((p, i) => `<eParameters name="p${i}" ${eType(p)}/>`).join('') +
    '</eOperations>';
  const opWithBody = (name: string, type = 'EString') =>
    `<eOperations name="${name}" ${eType(type)}><eAnnotations source="https://typemf.dev/generator"><details key="body" value="return 'a';"/></eAnnotations></eOperations>`;
  const feature = (name: string, type = 'EString', flags = '') =>
    `<eStructuralFeatures xsi:type="ecore:${type.startsWith('E') ? 'EAttribute' : 'EReference'}" name="${name}" ${eType(type)} ${flags}/>`;
  const eClass = (header: string, ...members: string[]) => {
    const [name, superTypes] = header.split(' extends ');
    const uris = superTypes?.split(', ').map((s) => `#//${s}`);
    return `<eClassifiers xsi:type="ecore:EClass" name="${name}" ${uris ? `eSuperTypes="${uris.join(' ')}"` : ''}>${members.join('')}</eClassifiers>`;
  };
  const problems = async (...classifiers: string[]) => {
    const pkg = await loadEcoreText(`<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="ops" nsURI="https://typemf.dev/test/ops" nsPrefix="ops">${classifiers.join('')}</ecore:EPackage>`);
    return typescriptTemplateSet.validate!(pkg, {});
  };
  const collision = (member: string, first: string, second: string) =>
    `${member}: name collision between ${first} and ${second}`;
  const REQUIRED = 'lowerBound="1"';
  const base = eClass('Base') + eClass('Derived extends Base');

  const B_D = 'B.d operation';
  const A_D = 'A.d operation';
  it.each([
    [
      'another type',
      [eClass('A', op('d', 'EString')), eClass('B extends A', op('d', 'EInt'))],
      `the return type EInt of the ${B_D} does not fit the return type EString of the ${A_D}`,
    ],
    [
      'a wider type',
      [base, eClass('A', op('d', 'Derived')), eClass('B extends A', op('d', 'Base'))],
      `the return type Base of the ${B_D} does not fit the return type Derived of the ${A_D}`,
    ],
    [
      'a type instead of none',
      [eClass('A', op('d')), eClass('B extends A', op('d', 'EString'))],
      `the ${B_D} returns EString, but the ${A_D} returns nothing`,
    ],
    [
      'no type instead of one',
      [eClass('A', op('d', 'EJavaObject')), eClass('B extends A', op('d'))],
      `the ${B_D} returns nothing, but the ${A_D} returns EJavaObject`,
    ],
    [
      'a list',
      [eClass('A', op('d', 'EString')), eClass('B extends A', op('d', 'EString', 'upperBound="-1"'))],
      `the return type EList<EString> of the ${B_D} does not fit the return type EString of the ${A_D}`,
    ],
    [
      'a list of a narrower type',
      [
        base,
        eClass('A', op('d', 'Base', 'upperBound="-1"')),
        eClass('B extends A', op('d', 'Derived', 'upperBound="-1"')),
      ],
      `the return type EList<Derived> of the ${B_D} does not fit the return type EList<Base> of the ${A_D}`,
    ],
  ])('a redefinition with %s', async (_label, classes, message) => {
    expect(await problems(...classes)).toEqual([`B.d: ${message}`]);
  });

  it.each([
    [
      'other parameters',
      [eClass('A', op('d', 'EString', '', ['EString'])), eClass('B extends A', op('d', 'EString', '', ['EInt']))],
    ],
    [
      'only one of the overloads',
      [
        eClass('A', op('d', 'EString', '', ['EString']), op('d', 'EString', '', ['EInt'])),
        eClass('B extends A', op('d', 'EString', '', ['EString'])),
      ],
    ],
  ])('a redefinition with %s', async (_label, classes) => {
    expect(await problems(...classes)).toEqual([collision('B.d', B_D, A_D)]);
  });

  it('a redefinition that may return undefined, unlike the inherited operation', async () => {
    expect(
      await problems(eClass('A', op('d', 'EString', REQUIRED)), eClass('B extends A', op('d', 'EString')))
    ).toEqual(['B.d: the B.d operation may return undefined, but the A.d operation has a lower bound of 1']);
  });

  it("an operation that may return undefined, unlike an enum's getter", async () => {
    const status = '<eClassifiers xsi:type="ecore:EEnum" name="Status"><eLiterals name="Draft"/></eClassifiers>';
    const attribute = '<eStructuralFeatures xsi:type="ecore:EAttribute" name="status" eType="#//Status"/>';
    expect(await problems(status, eClass('A', attribute), eClass('B extends A', op('getStatus', 'Status')))).toEqual([
      'B.getStatus: the B.getStatus operation may return undefined, but the A.status getter always returns a value',
    ]);
  });

  it('a getter that may return undefined, unlike the operation', async () => {
    expect(
      await problems(
        eClass('A', op('getBase', 'Base', REQUIRED)),
        eClass('B extends A', feature('base', 'Base', REQUIRED)),
        eClass('Base')
      )
    ).toEqual([
      'B.getBase: the B.base getter may return undefined, but the A.getBase operation has a lower bound of 1',
    ]);
  });

  it('a getter in place of an operation with another type', async () => {
    expect(await problems(eClass('A', op('getName', 'EInt')), eClass('B extends A', feature('name')))).toEqual([
      'B.getName: the return type EString of the B.name getter does not fit the return type EInt of the A.getName operation',
    ]);
  });

  it.each([
    ['parameters', [eClass('A', op('getName', 'EString', '', ['EString'])), eClass('B extends A', feature('name'))]],
    [
      'a body in a later supertype',
      [eClass('Z'), eClass('A', opWithBody('getName')), eClass('B extends Z, A', feature('name'))],
    ],
  ])('a getter in place of an operation with %s', async (_label, classes) => {
    expect(await problems(...classes)).toEqual([collision('B.getName', 'B.name getter', 'A.getName operation')]);
  });

  it('a setter in place of an operation that returns a value or has another parameter', async () => {
    const b = eClass('B extends A', feature('name'));
    expect(await problems(eClass('A', op('setName', 'EString', '', ['EString'])), b)).toEqual([
      'B.setName: the B.name setter returns nothing, but the A.setName operation returns EString',
    ]);
    expect(await problems(eClass('A', op('setName', undefined, '', ['EInt'])), b)).toEqual([
      collision('B.setName', 'B.name setter', 'A.setName operation'),
    ]);
  });

  describe('data types as return types (#130)', () => {
    const dataType = (name: string, javaClass: string, type: string, imported = '') =>
      `<eClassifiers xsi:type="ecore:EDataType" name="${name}" instanceClassName="${javaClass}"><eAnnotations source="https://typemf.dev/generator"><details key="type" value="${type}"/></eAnnotations>${imported}</eClassifiers>`;
    const NUMBER = dataType('Number', 'java.lang.Number', 'number');
    const imported = (from: string) =>
      `<eAnnotations source="https://typemf.dev/generator/import"><details key="type" value="Money"/><details key="from" value="${from}"/></eAnnotations>`;

    it('another data type with another TypeScript type', async () => {
      expect(
        await problems(
          NUMBER,
          eClass('A', op('d', 'Number', REQUIRED)),
          eClass('B extends A', op('d', 'EString', REQUIRED))
        )
      ).toEqual([
        'B.d: the return type EString of the B.d operation does not fit the return type Number of the A.d operation',
      ]);
    });

    it('a data type that may return undefined in place of a required one', async () => {
      expect(
        await problems(
          NUMBER,
          eClass('A', op('d', 'Number', REQUIRED)),
          eClass('B extends A', op('d', 'EDoubleObject'))
        )
      ).toEqual(['B.d: the B.d operation may return undefined, but the A.d operation has a lower bound of 1']);
    });

    it('a feature of a wrapper type in place of a required operation', async () => {
      expect(
        await problems(
          NUMBER,
          eClass('A', op('getValue', 'Number', REQUIRED)),
          eClass('B extends A', feature('value', 'EDoubleObject', REQUIRED))
        )
      ).toEqual([
        'B.getValue: the B.value getter may return undefined, but the A.getValue operation has a lower bound of 1',
      ]);
    });

    it('a list of a data type with the same TypeScript type', async () => {
      const many = 'upperBound="-1"';
      expect(
        await problems(
          NUMBER,
          eClass('A', op('d', 'Number', many)),
          eClass('B extends A', op('d', 'EDoubleObject', many))
        )
      ).toEqual([
        'B.d: the return type EList<EDoubleObject> of the B.d operation does not fit the return type EList<Number> of the A.d operation',
      ]);
    });

    it('a data type with the TypeScript type of an enum', async () => {
      const status = '<eClassifiers xsi:type="ecore:EEnum" name="Status"><eLiterals name="Draft"/></eClassifiers>';
      expect(
        await problems(
          status,
          dataType('Other', 'java.lang.String', 'Status'),
          eClass('A', op('d', 'Status', REQUIRED)),
          eClass('B extends A', op('d', 'Other', REQUIRED))
        )
      ).toEqual([
        'B.d: the return type Other of the B.d operation does not fit the return type Status of the A.d operation',
      ]);
    });

    it('data types with the same TypeScript type from different modules', async () => {
      const found = await problems(
        dataType('Money', 'org.example.Money', 'Money', imported('./money-a.js')),
        dataType('Cash', 'org.example.Cash', 'Money', imported('./money-b.js')),
        eClass('A', op('d', 'Money', REQUIRED)),
        eClass('B extends A', op('d', 'Cash', REQUIRED))
      );
      expect(found).toEqual([
        'B.d: the return type Cash of the B.d operation does not fit the return type Money of the A.d operation',
      ]);
    });
  });

  it('a feature and an operation of the same name in one class', async () => {
    const expected = [collision('A.getName', 'A.name getter', 'A.getName operation')];
    expect(await problems(eClass('A', feature('name'), op('getName', 'EString')))).toEqual(expected);
    expect(await problems(eClass('A', feature('name'), op('getName', 'EString', '', ['EString'])))).toEqual(expected);
  });

  it('an operation with a body in place of an inherited getter, once', async () => {
    expect(
      await problems(eClass('F', feature('name')), eClass('B extends F', opWithBody('getName')), eClass('C extends B'))
    ).toEqual([collision('B.getName', 'B.getName operation', 'F.name getter')]);
  });

  it('an operation with a body that EMF takes for the getter of another supertype', async () => {
    const volatile = eClass('V', feature('name', 'EString', 'volatile="true" transient="true" derived="true"'));
    const classes = [eClass('Z'), eClass('F', feature('name')), eClass('A', opWithBody('getName')), volatile];
    expect(await problems(...classes, eClass('T extends F, A'))).toEqual([
      collision('T.getName', 'F.name getter', 'A.getName operation'),
    ]);
    expect(await problems(...classes, eClass('T extends Z, A, V'))).toEqual([
      collision('T.getName', 'A.getName operation', 'V.name getter'),
    ]);
  });

  it('an operation with a body of an interface, which has no Impl in EMF', async () => {
    const asInterface = (eClassText: string) =>
      eClassText.replace('<eClassifiers', '<eClassifiers interface="true" abstract="true"');
    const expected = [collision('C.getName', 'C.name getter', 'I.getName operation')];
    const operation = eClass('I', opWithBody('getName'));
    expect(await problems(asInterface(operation), eClass('C extends I', feature('name')))).toEqual(expected);
    expect(await problems(operation, eClass('C extends I', feature('name')))).toEqual([]);
    const getter = [eClass('X', opWithBody('getName')), eClass('C extends I, X')];
    expect(await problems(asInterface(eClass('I', feature('name'))), ...getter)).toEqual([]);
    expect(await problems(eClass('I', feature('name')), ...getter)).toEqual([
      collision('C.getName', 'I.name getter', 'X.getName operation'),
    ]);
  });

  it('two features of the same name, also if their accessors differ', async () => {
    const fixed = 'changeable="false"';
    const b = eClass('B extends A', feature('flag'));
    const expected = [collision('B.flag', 'B.flag feature', 'A.flag feature')];
    expect(await problems(eClass('A', feature('flag', 'EBoolean', fixed)), b, eClass('C extends B'))).toEqual(expected);
    expect(await problems(eClass('A', feature('flag', 'EBoolean')), b)).toEqual([
      collision('B.setFlag', 'B.flag setter', 'A.flag setter'),
    ]);
    expect(await problems(eClass('A', feature('flag')), b)).toHaveLength(2);
  });

  it('operations of two supertypes whose types or parameters differ', async () => {
    const a = eClass('A', op('d', 'EString'));
    const b = eClass('B', op('d', 'EInt'));
    const expected = [collision('T.d', 'A.d operation', 'B.d operation')];
    expect(await problems(a, b, eClass('T extends A, B'))).toEqual(expected);
    expect(await problems(a, eClass('B', op('d', 'EString', '', ['EInt'])), eClass('T extends A, B'))).toEqual(
      expected
    );
  });
});

describe('names the generated code cannot have (#32)', () => {
  const STRING = 'eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString"';
  const attribute = (name: string, flags = '') =>
    `<eStructuralFeatures xsi:type="ecore:EAttribute" name="${name}" ${STRING} ${flags}/>`;
  const eClass = (name: string, members = '', flags = '') =>
    `<eClassifiers xsi:type="ecore:EClass" name="${name}" ${flags}>${members}</eClassifiers>`;
  const eEnum = (name: string, literal = 'A') =>
    `<eClassifiers xsi:type="ecore:EEnum" name="${name}"><eLiterals name="${literal}"/></eClassifiers>`;
  const operation = (name: string, parameter = 'x') =>
    `<eOperations name="${name}"><eParameters name="${parameter}" ${STRING}/></eOperations>`;

  /** The problems that stop the generation of a package with the given classifiers. */
  const problems = async (classifiers: string, name = 'refs') => {
    const pkg = await loadEcoreText(`<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="${name}" nsURI="https://typemf.dev/test/refs" nsPrefix="refs">${classifiers}</ecore:EPackage>`);
    return typescriptTemplateSet.validate!(pkg, {});
  };

  it.each([
    [
      'of a class and a feature',
      eClass('A', attribute('b')) + eClass('A_B'),
      'RefsPackage.getA_B: the accessor of both the feature A.b and the classifier A_B',
    ],
    [
      'of a class whose accessor gets a `_`',
      eClass('Name_') + eClass('Name'),
      'RefsPackage.getName_: the accessor of both the classifier Name_ and the classifier Name',
    ],
    [
      'of features of two classes',
      eClass('A', attribute('b_C')) + eClass('A_B', attribute('c')),
      'RefsPackage.getA_B_C: the accessor of both the feature A.b_C and the feature A_B.c',
    ],
  ])('reports accessors of the same name, %s', async (_label, classifiers, message) => {
    expect(await problems(classifiers)).toEqual([message]);
  });

  it.each([
    ['classifier', eClass('a-b'), "the name of the classifier 'a-b' is not an identifier"],
    ['feature', eClass('A', attribute('1st')), "A: the name of the feature '1st' is not an identifier"],
    ['operation', eClass('A', operation('a b')), "A: the name of the operation 'a b' is not an identifier"],
    ['parameter', eClass('A', operation('run', 'a.b')), "A.run: the name of the parameter 'a.b' is not an identifier"],
    ['enum literal', eEnum('E', 'a-b'), "E: the name of the enum literal 'a-b' is not an identifier"],
    ['feature', eClass('A', attribute('')), "A: the name of the feature '' is not an identifier"],
  ])('reports the name of a %s that is no identifier', async (_kind, classifiers, message) => {
    expect(await problems(classifiers)).toEqual([message]);
  });

  it('reports the name of a package that is no identifier', async () => {
    expect(await problems(eClass('A'), 'my-refs')).toEqual(["the name of the package 'my-refs' is not an identifier"]);
  });

  it('accepts `$` and letters of any language', async () => {
    expect(await problems(eClass('Größe', attribute('größe') + attribute('a$b') + operation('測る')))).toEqual([]);
  });

  it.each([
    ['class `class`', eClass('class'), 'class: the name is reserved in TypeScript'],
    ...['string', 'infer', 'keyof', 'readonly', 'unique'].flatMap((name) => [
      [`class \`${name}\``, eClass(name), `${name}: the name is reserved in TypeScript`],
      [`enum \`${name}\``, eEnum(name), `${name}: the name is reserved in TypeScript`],
    ]),
    ['enum `default`', eEnum('default'), 'default: the name is reserved in TypeScript'],
    [
      'parameter `default`',
      eClass('A', operation('run', 'default')),
      "A.run: the name of the parameter 'default' is reserved in TypeScript",
    ],
    [
      'parameter `eval`',
      eClass('A', operation('run', 'eval')),
      "A.run: the name of the parameter 'eval' is reserved in TypeScript",
    ],
    [
      'operation `constructor`',
      eClass('A', operation('constructor')),
      'A.constructor: the name of the operation is reserved in TypeScript',
    ],
    ['operation `new`', eClass('A', operation('new')), 'A.new: the name of the operation is reserved in TypeScript'],
    ...['RefsPackage', 'RefsFactory', 'RefsFactoryImpl', 'RefsSwitch'].map((name) => [
      `class \`${name}\``,
      eClass(name),
      `${name}: the name is that of a type generated for the package`,
    ]),
    ...['eContainer', 'eContainingFeature', 'eProxy', 'eDirectResource'].flatMap((name) =>
      ['', 'upperBound="-1"'].map((flags) => [
        `feature \`${name}\` ${flags}`,
        eClass('A', attribute(name, flags)),
        `A.${name}: the name is that of a field every generated class inherits`,
      ])
    ),
  ])('reports the %s', async (_label, classifiers, message) => {
    expect(await problems(classifiers!)).toEqual([message]);
  });

  it('accepts these names where they work', async () => {
    const computed = (name: string) =>
      `<eStructuralFeatures xsi:type="ecore:EAttribute" name="${name}" ${STRING}>` +
      '<eAnnotations source="https://typemf.dev/generator/feature"><details key="get" value="return \'x\';"/></eAnnotations>' +
      '</eStructuralFeatures>';
    expect(
      await problems(
        eClass('A', attribute('class') + attribute('constructor') + operation('delete') + computed('eProxy')) +
          eClass('RefsFactoryImpl', '', 'abstract="true"') +
          eEnum('RefsPackage', 'default') +
          '<eClassifiers xsi:type="ecore:EDataType" name="string" instanceClassName="java.lang.String"/>'
      )
    ).toEqual([]);
  });
});

describe('default values that are not values of their type (#33)', () => {
  const problems = async (type: string, defaultValue: string, flags = '') =>
    typescriptTemplateSet.validate!(
      await loadEcoreText(`<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="lib" nsURI="http://example.org/lib" nsPrefix="lib">
  <eClassifiers xsi:type="ecore:EEnum" name="Status"><eLiterals name="Draft" literal="draft!"/></eClassifiers>
  <eClassifiers xsi:type="ecore:EDataType" name="Ratio" instanceClassName="java.lang.Double"/>
  <eClassifiers xsi:type="ecore:EDataType" name="Link" instanceClassName="java.net.URI"/>
  <eClassifiers xsi:type="ecore:EDataType" name="Holiday" instanceClassName="java.util.Date"/>
  <eClassifiers xsi:type="ecore:EDataType" name="Weight" instanceClassName="java.lang.Double">
    <eAnnotations source="https://typemf.dev/generator"><details key="type" value="string"/></eAnnotations>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="x" eType="${
      type.startsWith('#') ? type : `ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//${type}`
    }" defaultValueLiteral="${defaultValue}" ${flags}/>
  </eClassifiers>
</ecore:EPackage>`),
      {}
    );

  it.each([
    ['EInt', '1.5'],
    ['EInt', '0x10'],
    ['EInt', ''],
    ['EByte', '200'],
    ['ELong', '9223372036854775808'],
    ['EBoolean', 'yes'],
    ['EDoubleObject', 'abc'],
    ['ECharacterObject', ''],
    ['EDate', 'nope'],
    ['EByteArray', 'xyz'],
    ['#//Ratio', 'abc'],
  ])('stops for %s with the default "%s"', async (type, defaultValue) => {
    expect(await problems(type, defaultValue)).toEqual([
      `Book.x: the default value '${defaultValue}' is not a value of ${type.replace('#//', '')}`,
    ]);
  });

  it.each([
    ['EInt', ' 1 '],
    ['EDouble', 'NaN'],
    ['EDouble', 'INF'],
    ['EString', ''],
    ['#//Status', 'Nope'],
    ['#//Link', '::not a URI'],
    // Converted by the user's factory
    ['#//Holiday', '24.12.2026'],
    ['#//Weight', '2kg'],
  ])('accepts %s with the default "%s"', async (type, defaultValue) => {
    expect(await problems(type, defaultValue)).toEqual([]);
  });

  it('does not check a many-valued attribute, which has no default', async () => {
    expect(await problems('EInt', 'abc', 'upperBound="-1"')).toEqual([]);
  });
});
