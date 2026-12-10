import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GeneratedModule, generateModule, loadEcoreText } from './generated-module.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

const ECORE = 'http://www.eclipse.org/emf/2002/Ecore';

/** The `eType` of `type`: one of Ecore's if it starts with `!`, else of the package. */
function eType(type: string | undefined): string {
  if (type === undefined) return '';
  if (type === '!EObject') return `eType="ecore:EClass ${ECORE}#//EObject"`;
  return type.startsWith('!') ? `eType="ecore:EDataType ${ECORE}#//${type.slice(1)}"` : `eType="#//${type}"`;
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** An operation; `body` that is one word returns that word. */
function op(name: string, type?: string, { body, params = [], flags = '' }: any = {}): string {
  const code = body !== undefined && /^\w+$/.test(body) ? `return '${body}';` : body;
  const annotation =
    code === undefined
      ? ''
      : `<eAnnotations source="https://typemf.dev/generator"><details key="body" value="${escape(code)}"/></eAnnotations>`;
  const parameters = params.map((p: string, i: number) => `<eParameters name="p${i}" ${eType(p)}/>`).join('');
  return `<eOperations name="${name}" ${eType(type)} ${flags}>${annotation}${parameters}</eOperations>`;
}

const attribute = (name: string, type = '!EString', flags = '') =>
  `<eStructuralFeatures xsi:type="ecore:EAttribute" name="${name}" ${eType(type)} ${flags}/>`;
const reference = (name: string, type: string, flags = '') =>
  `<eStructuralFeatures xsi:type="ecore:EReference" name="${name}" ${eType(type)} ${flags}/>`;

/** The classifier of `header`, `Name` or `Name extends First, Second`. */
function eClass(header: string, ...members: string[]): string {
  const [name, superTypes = ''] = header.split(' extends ');
  const uris = superTypes
    .split(', ')
    .filter((s) => s !== '')
    .map((s) => `#//${s}`);
  const eSuperTypes = uris.length > 0 ? `eSuperTypes="${uris.join(' ')}"` : '';
  return `<eClassifiers xsi:type="ecore:EClass" name="${name}" ${eSuperTypes}>${members.join('')}</eClassifiers>`;
}

const model = (...classifiers: string[]) => `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:ecore="${ECORE}"
    name="redefined" nsURI="https://typemf.dev/test/redefined" nsPrefix="redefined">${classifiers.join('\n')}</ecore:EPackage>`;

const S = '!EString';
const describeOp = (body?: string, type = S, flags = '') => op('describe', type, { body, flags });
const getName = (body?: string, type = S) => op('getName', type, { body });

/** Generates the model once for a `describe` block; `create` makes an object of a class. */
function generated(...classifiers: string[]) {
  let module: GeneratedModule;
  let pkg: any;
  beforeAll(async () => {
    module = await generateModule(await loadEcoreText(model(...classifiers)));
    pkg = (await module.load('impl/RedefinedPackageImpl.ts')).RedefinedPackageImpl.eINSTANCE;
  });
  afterAll(() => module?.dispose());
  return {
    create: (className: string): any => pkg.getEFactoryInstance().create(pkg.getEClassifier(className)),
    feature: (className: string, name: string): any => pkg.getEClassifier(className).getEStructuralFeature(name),
    content: (path: string) => module.content(path),
    typeErrors: () => module.typeErrors(),
  };
}

describe('the model of #30', () => {
  const { create, feature, typeErrors } = generated(
    eClass('Literal', op('getValue', '!EJavaObject')),
    eClass(
      'IntegerLiteral extends Literal',
      attribute('literal', '!EInt'),
      op('getValue', '!EJavaObject', { body: 'return this.getLiteral();' })
    ),
    eClass('Definition', attribute('name')),
    eClass('Reference', op('getDefinition', 'Definition')),
    eClass('DefinitionReference extends Reference', reference('definition', 'Definition'))
  );

  it('type-checks', () => expect(typeErrors()).toBe(''));

  it('redefines the operation', () => {
    const literal = create('IntegerLiteral');
    literal.setLiteral(42);
    expect(literal.getValue()).toBe(42);
  });

  it("implements the operation with the feature's getter", () => {
    const definition = create('Definition');
    const object = create('DefinitionReference');
    object.setDefinition(definition);
    expect(object.getDefinition()).toBe(definition);
    expect(object.eGet(feature('DefinitionReference', 'definition'))).toBe(definition);
  });
});

/** A data type `name` with the Java class `javaClass` and the TypeScript type `type`. */
const dataType = (name: string, javaClass: string, type: string) =>
  `<eClassifiers xsi:type="ecore:EDataType" name="${name}" instanceClassName="${javaClass}"><eAnnotations source="https://typemf.dev/generator"><details key="type" value="${type}"/></eAnnotations></eClassifiers>`;
const REQ = 'lowerBound="1"';

describe('the model of #130', () => {
  const { create, content, typeErrors } = generated(
    dataType('Number', 'java.lang.Number', 'number'),
    eClass('NumberLiteral', op('getValue', 'Number', { flags: REQ })),
    eClass(
      'IntegerLiteral extends NumberLiteral',
      attribute('literal', '!EInt'),
      op('getValue', 'Number', { flags: REQ, body: 'return this.getLiteral();' })
    ),
    eClass(
      'RealLiteral extends NumberLiteral',
      attribute('literal', '!EDouble'),
      op('getValue', '!EDoubleObject', { flags: REQ, body: 'return this.getLiteral();' })
    )
  );

  it('type-checks', () => expect(typeErrors()).toBe(''));

  it('redefines the operation with a narrower data type', () => {
    const real = create('RealLiteral');
    real.setLiteral(1.5);
    expect(real.getValue()).toBe(1.5);
    const integer = create('IntegerLiteral');
    integer.setLiteral(2);
    expect(integer.getValue()).toBe(2);
    expect(content('types/RealLiteral.ts')).toContain('getValue(): number;');
  });
});

describe('data types as return types (#130)', () => {
  const { create, content, typeErrors } = generated(
    dataType('Number', 'java.lang.Number', 'number'),
    eClass(
      'Values',
      op('required', '!EDoubleObject', { flags: REQ, body: 'return 1;' }),
      `<eOperations name="annotated" ${eType('!EDoubleObject')}><eAnnotations source="https://typemf.dev/generator"><details key="body" value="return 1;"/><details key="required" value="true"/></eAnnotations></eOperations>`,
      op('optional', '!EDoubleObject', { body: 'return undefined;' }),
      attribute('stored', '!EDoubleObject', REQ)
    ),
    eClass('NumberLiteral', op('getValue', 'Number', { flags: REQ })),
    eClass('Stored extends NumberLiteral', attribute('value', '!EDouble')),
    eClass('WithoutBody extends NumberLiteral', op('getValue', '!EDoubleObject', { flags: REQ })),
    eClass('Boxed', op('amount', '!EDoubleObject', { body: 'return undefined;' })),
    eClass('Primitive extends Boxed', op('amount', '!EDouble', { body: 'return 2;' })),
    eClass('NumberWithBody', op('getValue', 'Number', { flags: REQ, body: 'return 0;' })),
    eClass('RealSource', op('getValue', '!EDoubleObject', { flags: REQ })),
    eClass('Both extends NumberLiteral, RealSource'),
    eClass('BothBody extends NumberWithBody, RealSource'),
    eClass('RealWithBody', op('getValue', '!EDoubleObject', { flags: REQ, body: 'return 3;' })),
    eClass('BothReversed extends RealWithBody, NumberLiteral'),
    eClass('LaterBody extends NumberLiteral, RealWithBody'),
    eClass('BothBodies extends NumberWithBody, RealWithBody'),
    eClass('BothBodiesReversed extends RealWithBody, NumberWithBody'),
    dataType('MyDouble', 'java.lang.Double', 'number'),
    eClass('BoxedWithBody', op('amount', '!EDoubleObject', { flags: REQ, body: 'return 4;' })),
    eClass('MyDoubleSub extends BoxedWithBody', op('amount', 'MyDouble', { flags: REQ })),
    eClass('OptionalBoxed', op('amount', '!EDoubleObject', { body: 'return 5;' })),
    eClass('OptionalMyDoubleSub extends OptionalBoxed', op('amount', 'MyDouble')),
    eClass('RequiredBoxed extends OptionalBoxed', op('amount', '!EDoubleObject', { flags: REQ }))
  );

  it('type-checks', () => expect(typeErrors()).toBe(''));

  it('leaves undefined out of a required operation of a wrapper type', () => {
    const values = content('types/Values.ts');
    expect(values).toContain('required(): number;');
    expect(values).toContain('annotated(): number;');
    expect(values).toContain('optional(): number | undefined;');
    expect(values).toContain('getStored(): number | undefined;');
  });

  it("implements the operation with a feature's getter of another data type", () => {
    const stored = create('Stored');
    stored.setValue(1.5);
    expect(stored.getValue()).toBe(1.5);
  });

  it('throws for a redefinition of another data type without a body, as in EMF', () => {
    expect(() => create('WithoutBody').getValue()).toThrow(/WithoutBody.getValue\(\) has no `body`/);
  });

  it('may return a primitive type in place of its wrapper type', () => {
    expect(create('Primitive').amount()).toBe(2);
  });

  it('takes the operation of two supertypes with data types of the same TypeScript type', () => {
    expect(() => create('Both').getValue()).toThrow(/has no `body`/);
    expect(create('BothBody').getValue()).toBe(0);
    expect(create('BothReversed').getValue()).toBe(3);
  });

  it('runs the last body of several supertypes, as with the same data type', () => {
    expect(create('LaterBody').getValue()).toBe(3);
    expect(create('BothBodies').getValue()).toBe(3);
    expect(create('BothBodiesReversed').getValue()).toBe(0);
  });

  it('inherits the body for a data type of the same Java class, as in EMF', () => {
    expect(create('MyDoubleSub').amount()).toBe(4);
    expect(create('OptionalMyDoubleSub').amount()).toBe(5);
    expect(content('impl/MyDoubleSubImpl.ts')).not.toContain('amount(');
  });

  it("calls an optional supertype's body from a required redefinition", () => {
    expect(create('RequiredBoxed').amount()).toBe(5);
    expect(content('types/RequiredBoxed.ts')).toContain('amount(): number;');
  });
});

describe('a redefined operation', () => {
  const { create, content, typeErrors } = generated(
    eClass('Base'),
    eClass('Derived extends Base'),
    eClass('A', describeOp('a')),
    eClass('WithBody extends A', describeOp('b')),
    eClass('WithoutBody extends A', describeOp()),
    eClass('Nothing extends A'),
    eClass('Third extends Nothing', describeOp("return super.describe() + '!';")),
    eClass('Required extends A', describeOp('b', S, 'lowerBound="1"')),
    eClass('RequiredWithoutBody extends A', describeOp(undefined, S, 'lowerBound="1"')),
    eClass('Value', op('value', '!EJavaObject', { body: 'a' })),
    eClass('Narrowed extends Value', op('value', S, { body: 'b' })),
    eClass('NarrowedWithoutBody extends Value', op('value', S)),
    eClass('NarrowedTwice extends Narrowed', op('value', S)),
    eClass('Maker', op('make', 'Base'), op('object', '!EObject'), op('take', S, { params: ['!EInt'], body: 'a' })),
    eClass(
      'DerivedMaker extends Maker',
      op('make', 'Derived', { body: 'return undefined;' }),
      op('object', 'Base', { body: 'return undefined;' }),
      op('take', S, { params: ['Int'], body: 'b' })
    ),
    '<eClassifiers xsi:type="ecore:EDataType" name="Int" instanceClassName="int"/>'
  );

  it('type-checks', () => expect(typeErrors()).toBe(''));

  it.each([
    ['WithBody', 'b'],
    ['WithoutBody', 'a'],
    ['Third', 'a!'],
    ['Required', 'b'],
    ['RequiredWithoutBody', 'a'],
  ])('%s.describe() returns %s', (className, result) => {
    expect(create(className).describe()).toBe(result);
  });

  it('may narrow the return type', () => {
    expect(create('Narrowed').value()).toBe('b');
    expect(create('NarrowedTwice').value()).toBe('b');
    expect(content('types/Narrowed.ts')).toContain('value(): string | undefined;');
    expect(create('DerivedMaker').make()).toBeUndefined();
    expect(create('DerivedMaker').object()).toBeUndefined();
  });

  it('with a narrower return type and no body throws, as in EMF', () => {
    expect(() => create('NarrowedWithoutBody').value()).toThrow(/NarrowedWithoutBody.value\(\) has no `body`/);
  });

  it('may have parameters of another data type with the same Java class', () => {
    expect(create('DerivedMaker').take(1)).toBe('b');
  });
});

describe('an operation of several supertypes', () => {
  const { create, content, typeErrors } = generated(
    eClass('Base'),
    eClass('Derived extends Base'),
    eClass('Z'),
    eClass('A', describeOp('a')),
    eClass('B', describeOp('b')),
    eClass('N', describeOp()),
    // The comment on #30
    eClass('Named', describeOp('named')),
    eClass('Labeled', describeOp('labeled')),
    eClass('Tag extends Named, Labeled'),
    // Combinations of bodies
    eClass('AB extends A, B'),
    eClass('AN extends A, N'),
    eClass('NA extends N, A'),
    eClass('ZAN extends Z, A, N'),
    eClass('ZAB extends Z, A, B'),
    eClass('ABOwn extends A, B', describeOp()),
    eClass('NAOwn extends N, A', describeOp()),
    eClass('ABOwnBody extends A, B', describeOp('own')),
    // Diamonds
    eClass('RA extends A', describeOp('ra')),
    eClass('RN extends A', describeOp()),
    eClass('R extends A'),
    eClass('RRa extends R, RA'),
    eClass('RRn extends R, RN'),
    eClass('RaR extends RA, R'),
    eClass('RaRn extends RA, RN'),
    eClass('RnRa extends RN, RA'),
    eClass('ZRn extends Z, RN'),
    // Different lower bounds
    eClass('N1', describeOp(undefined, S, 'lowerBound="1"')),
    eClass('B1', describeOp('b1', S, 'lowerBound="1"')),
    eClass('AN1 extends A, N1'),
    eClass('N1A extends N1, A'),
    eClass('ZN1A extends Z, N1, A'),
    eClass('B1A extends B1, A'),
    eClass('AB1 extends A, B1'),
    // Different return types (Q-30-5)
    eClass('Any', op('value', '!EJavaObject', { body: 'any' })),
    eClass('Text', op('value', S, { body: 'text' })),
    eClass('AnyText extends Any, Text'),
    eClass('TextAny extends Text, Any'),
    eClass('ZTextAny extends Z, Text, Any'),
    eClass('SubText extends Any', op('value', S, { body: 'subtext' })),
    eClass('SubAny extends Any'),
    eClass('SubTextAny extends SubText, SubAny'),
    eClass('SubAnyText extends SubAny, SubText'),
    eClass('Leaf extends SubAnyText', op('value', S, { body: "return super.value() + '!';" })),
    eClass('Target', op('getTarget', '!EObject')),
    eClass('BaseTarget extends Target', reference('target', 'Base')),
    eClass('OtherTarget extends Target'),
    eClass('BothTargets extends BaseTarget, OtherTarget'),
    eClass('OtherBase extends OtherTarget, BaseTarget')
  );

  it('type-checks', () => expect(typeErrors()).toBe(''));

  it.each([
    ['Tag', 'labeled'],
    ['AB', 'b'],
    ['AN', 'a'],
    ['NA', 'a'],
    ['ZAN', 'a'],
    ['ZAB', 'b'],
    ['ABOwn', 'b'],
    ['NAOwn', 'a'],
    ['ABOwnBody', 'own'],
    ['RRa', 'ra'],
    ['RRn', 'a'],
    ['RaR', 'ra'],
    ['RaRn', 'ra'],
    ['RnRa', 'ra'],
    ['ZRn', 'a'],
    ['AN1', 'a'],
    ['N1A', 'a'],
    ['ZN1A', 'a'],
    ['B1A', 'a'],
    ['AB1', 'b1'],
  ])('%s.describe() returns %s', (className, result) => {
    expect(create(className).describe()).toBe(result);
  });

  it.each([
    ['AnyText', 'text'],
    ['TextAny', 'text'],
    ['ZTextAny', 'text'],
    ['SubTextAny', 'subtext'],
    ['SubAnyText', 'subtext'],
    ['Leaf', 'subtext!'],
  ])('%s.value() returns %s and has the narrower type', (className, result) => {
    expect(create(className).value()).toBe(result);
    expect(content(`types/${className}.ts`)).toContain('value(): string | undefined;');
  });

  it.each(['AN1', 'N1A', 'ZN1A', 'B1A', 'AB1'])('%s.describe() is never undefined', (className) => {
    expect(content(`types/${className}.ts`)).toContain('describe(): string;');
  });

  it('declares the operation again only where the types differ', () => {
    expect(content('types/AB.ts')).not.toContain('describe');
    expect(content('types/OtherTarget.ts')).not.toContain('getTarget');
  });

  it.each(['BothTargets', 'OtherBase'])('%s has the type of the getter that implements it', (className) => {
    expect(content(`types/${className}.ts`)).toContain('getTarget(): Base | undefined;');
    const base = create('Base');
    const object = create(className);
    object.setTarget(base);
    expect(object.getTarget()).toBe(base);
  });
});

describe('an operation that a feature implements', () => {
  const { create, feature, content, typeErrors } = generated(
    eClass('Z'),
    eClass('Item'),
    eClass('Op', getName()),
    eClass('OpBody', getName('body')),
    eClass('Feature', attribute('name')),
    eClass('Own extends Op', attribute('name')),
    eClass('OwnBody extends OpBody', attribute('name')),
    eClass('FeatureOp extends Feature, Op'),
    eClass('OpFeature extends Op, Feature'),
    eClass('BodyFeature extends OpBody, Feature'),
    eClass('ZFeatureBody extends Z, Feature, OpBody'),
    eClass('ZBodyFeature extends Z, OpBody, Feature'),
    eClass('OpInSubclass extends Feature', getName()),
    eClass('AnyName', getName(undefined, '!EJavaObject')),
    eClass('OwnAnyName extends AnyName', attribute('name')),

    eClass('SetOp', op('setName', undefined, { params: [S] })),
    eClass('OwnSet extends SetOp', attribute('name')),
    eClass('FeatureSet extends Feature, SetOp'),
    eClass('SetFeature extends SetOp, Feature'),

    eClass('Others', op('isOn', '!EBoolean'), op('getCount', '!EInt', { flags: 'lowerBound="1"' })),
    eClass('OwnOthers extends Others', attribute('on', '!EBoolean'), attribute('count', '!EInt')),
    '<eClassifiers xsi:type="ecore:EEnum" name="Status"><eLiterals name="Draft"/><eLiterals name="Done" value="1"/></eClassifiers>',
    eClass('StatusOp', op('getStatus', 'Status')),
    eClass('RequiredStatusOp', op('getStatus', 'Status', { flags: 'lowerBound="1"' })),
    eClass('StatusFeature', attribute('status', 'Status')),
    eClass('OwnStatus extends StatusOp', attribute('status', 'Status')),
    eClass('OwnRequiredStatus extends RequiredStatusOp', attribute('status', 'Status')),
    eClass('StatusFeatureOp extends StatusFeature, StatusOp'),
    eClass('StatusOpFeature extends StatusOp, StatusFeature'),
    eClass('RequiredStatusFeature extends RequiredStatusOp, StatusFeature'),
    eClass('RequiredInSubclass extends StatusFeature', op('getStatus', 'Status', { flags: 'lowerBound="1"' })),
    eClass('Items', op('getItems', 'Item', { flags: 'upperBound="-1"' })),
    eClass('OwnItems extends Items', reference('items', 'Item', 'upperBound="-1"')),
    eClass('ItemsFeature', reference('items', 'Item', 'upperBound="-1"')),
    eClass('ItemsFeatureOp extends ItemsFeature, Items'),

    // An unchangeable feature has no setter in EMF.
    eClass('Fixed', attribute('name', S, 'changeable="false"')),
    eClass(
      'SetBody',
      op('setName', undefined, { params: ['!EInt'], body: 'this.eClass(); throw new Error(`set ${p0}`);' })
    ),
    eClass('FixedSet extends SetBody', attribute('name', S, 'changeable="false"')),
    eClass('FixedAndSet extends Fixed, SetBody'),
    eClass('SetInSubclass extends Fixed', op('setName', S, { params: ['!EInt'], body: 'set' })),
    eClass(
      'FixedOwnSet',
      attribute('name', S, 'changeable="false"'),
      op('setName', S, { params: ['!EInt'], body: 'set' })
    ),
    eClass('FixedOnly', attribute('label', S, 'changeable="false"'))
  );

  it('type-checks', () => expect(typeErrors()).toBe(''));

  it.each([
    'Own',
    'OwnBody',
    'FeatureOp',
    'OpFeature',
    'BodyFeature',
    'ZFeatureBody',
    'ZBodyFeature',
    'OpInSubclass',
    'OwnAnyName',
    'OwnSet',
    'FeatureSet',
    'SetFeature',
  ])('%s has the getter and setter of the feature', (className) => {
    const object = create(className);
    const name = feature(className, 'name');
    object.setName('a');
    expect(object.getName()).toBe('a');
    expect(object.eGet(name)).toBe('a');
    object.eSet(name, 'b');
    expect(object.getName()).toBe('b');
  });

  it('declares the setter again, which also takes undefined', () => {
    expect(content('types/FeatureSet.ts')).toContain('setName(value: string | undefined): void;');
    create('FeatureSet').setName(undefined);
  });

  it('has getters of primitive types', () => {
    const object = create('OwnOthers');
    object.setOn(true);
    object.setCount(3);
    expect(object.isOn()).toBe(true);
    expect(object.getCount()).toBe(3);
  });

  it.each([
    'OwnStatus',
    'OwnRequiredStatus',
    'StatusFeatureOp',
    'StatusOpFeature',
    'RequiredStatusFeature',
    'RequiredInSubclass',
  ])('%s has the getter of an enum', (className) => {
    const object = create(className);
    expect(object.getStatus()).toBe('Draft');
    object.setStatus('Done');
    expect(object.getStatus()).toBe('Done');
  });

  it('declares the getter of an enum again, which is never undefined', () => {
    for (const className of ['StatusFeatureOp', 'StatusOpFeature'])
      expect(content(`types/${className}.ts`)).toContain('getStatus(): Status;');
    expect(content('types/RequiredStatusFeature.ts')).not.toContain('getStatus');
  });

  it.each(['OwnItems', 'ItemsFeatureOp'])('%s has the list of the feature', (className) => {
    const item = create('Item');
    const object = create(className);
    object.getItems().add(item);
    expect(object.eGet(feature(className, 'items')).get(0)).toBe(item);
  });

  it.each(['FixedSet', 'FixedAndSet'])('%s has the operation in place of a setter', (className) => {
    expect(() => create(className).setName(1)).toThrow('set 1');
  });

  it.each(['SetInSubclass', 'FixedOwnSet'])('%s.setName() returns set', (className) => {
    expect(create(className).setName(1)).toBe('set');
  });

  it('leaves the setter in other classes', () => {
    expect(content('impl/FixedImpl.ts')).not.toContain('setName(');
    expect(content('impl/FixedOnlyImpl.ts')).toContain('setLabel(');
  });
});

describe('redefined overloads', () => {
  const text = (body?: string, type = S) => op('find', type, { params: [S], body });
  const int = (body?: string, type = S) => op('find', type, { params: ['!EInt'], body });
  const required = (type: string, body?: string) => op('find', S, { params: [type], body, flags: 'lowerBound="1"' });
  const { create, typeErrors } = generated(
    eClass('One', text('one')),
    eClass('Two extends One', text('two'), int('int')),
    eClass('TwoInherited extends One', text(), int('int')),
    eClass('A', text('a'), int('a1')),
    eClass('OnlyInt extends A', text(), int('b1')),
    eClass('None extends A', text(), int()),
    eClass('B', int('b1'), text()),
    eClass('AB extends A, B'),
    eClass('Any', text('any', '!EJavaObject'), int('any', '!EJavaObject')),
    eClass('Narrowed extends Any', text(), int('narrow')),
    eClass('NarrowedAny extends Narrowed, Any'),
    eClass('RequiredA extends A', required(S), required('!EInt', 'required')),
    eClass('R', required(S), required('!EInt')),
    eClass('RA extends R, A'),
    eClass('Void', op('go', undefined, { params: [S], body: 'throw new Error(p0);' })),
    eClass(
      'VoidInt extends Void',
      op('go', undefined, { params: [S] }),
      op('go', '!EInt', { params: ['!EInt'], body: 'return p0;' })
    ),
    eClass(
      'Put',
      attribute('name'),
      attribute('count', '!EInt'),
      op('put', undefined, { params: [S], body: 'this.setName(p0);' }),
      op('put', undefined, { params: ['!EInt'], body: 'this.setCount(p0); // last' })
    )
  );

  it('type-check', () => expect(typeErrors()).toBe(''));

  it.each([
    ['Two', 'two', 'int'],
    ['TwoInherited', 'one', 'int'],
    ['OnlyInt', 'a', 'b1'],
    ['None', 'a', 'a1'],
    ['AB', 'a', 'b1'],
    ['RequiredA', 'a', 'required'],
    ['RA', 'a', 'a1'],
  ])('%s.find() returns %s for a string and %s for a number', (className, forText, forInt) => {
    const object = create(className);
    expect(object.find('x')).toBe(forText);
    expect(object.find(1)).toBe(forInt);
  });

  it.each(['Narrowed', 'NarrowedAny'])('%s.find() throws where only the wider type has a body', (className) => {
    expect(create(className).find(1)).toBe('narrow');
    expect(() => create(className).find('x')).toThrow(/has no `body`/);
  });

  it('calls an inherited operation without a type', () => {
    expect(() => create('VoidInt').go('called')).toThrow('called');
    expect(create('VoidInt').go(3)).toBe(3);
  });

  it('runs a body without a return', () => {
    const object = create('Put');
    object.put('x');
    object.put(2);
    expect([object.getName(), object.getCount()]).toEqual(['x', 2]);
  });
});

describe('the return type of an operation', () => {
  const { content, typeErrors } = generated(
    eClass('Item'),
    eClass(
      'A',
      op('run'),
      op('items', 'Item', { flags: 'upperBound="-1"' }),
      op('names', S, { flags: 'upperBound="3" lowerBound="1"' }),
      op('takes', undefined, { params: [S] }),
      op('opposite', '!EObject')
    )
  );

  it('type-checks', () => expect(typeErrors()).toBe(''));

  it('is void without a type and a list for several values', () => {
    const type = content('types/A.ts');
    expect(type).toContain('run(): void;');
    expect(type).toContain('items(): EList<Item>;');
    expect(type).toContain('names(): EList<string>;');
    expect(type).toContain('takes(p0: string): void;');
    expect(type).toContain('opposite(): EObject | undefined;');
  });
});
