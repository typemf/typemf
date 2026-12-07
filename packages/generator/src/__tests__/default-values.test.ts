import {
  DynamicEFactoryImpl,
  EClass,
  EList,
  EObject,
  EObjectSerializer,
  EPackage,
  EStructuralFeature,
  Notification,
  Resource,
  ResourceSetImpl,
  URI,
} from '@typemf/core';
import { registerJsonFormat } from '@typemf/json';
import { registerXmiFormat } from '@typemf/xmi';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateModule, GeneratedModule, loadEcoreText } from './generated-module.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Default values of enums, strings and other data types in generated classes (#33). */

const E = 'ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//';

const ecoreText = (name: string, classifiers: string) => `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="${name}" nsURI="http://example.org/${name}33" nsPrefix="${name}">
  ${classifiers}
</ecore:EPackage>`;

describe('the model of the issue', () => {
  let generated: GeneratedModule;
  let pkg: any;
  let factory: any;

  beforeAll(async () => {
    generated = await generateModule(
      await loadEcoreText(
        ecoreText(
          'library',
          `<eClassifiers xsi:type="ecore:EEnum" name="Status">
    <eLiterals name="Draft"/>
    <eLiterals name="Published" value="1"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="title" eType="${E}EString" defaultValueLiteral="Untitled"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="pages" eType="${E}EInt" defaultValueLiteral="1"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="status" eType="#//Status" defaultValueLiteral="Published"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="previous" eType="#//Status"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="ratio" eType="${E}EDoubleObject" defaultValueLiteral="0.5"/>
  </eClassifiers>`
        )
      )
    );
    pkg = (await generated.load('impl/LibraryPackageImpl.ts')).LibraryPackageImpl.eINSTANCE;
    factory = (await generated.load('impl/LibraryFactoryImpl.ts')).LibraryFactoryImpl.eINSTANCE;
  });

  afterAll(() => generated.dispose());

  it.each([
    ['title', 'Untitled', 'Dune'],
    ['pages', 1, 2],
    ['status', 'Published', 'Draft'],
    ['previous', 'Draft', 'Published'],
    ['ratio', 0.5, 0.25],
  ])('%s starts with its default, unset', (name, defaultValue, other) => {
    const book = factory.createBook();
    const feature = pkg.getBook().getEStructuralFeature(name);
    const getter = `get${name[0]!.toUpperCase()}${name.slice(1)}`;
    expect(book[getter]()).toBe(defaultValue);
    expect(book.eGet(feature)).toBe(defaultValue);
    expect(book.eIsSet(feature)).toBe(false);

    book.eSet(feature, other);
    expect(book[getter]()).toBe(other);
    expect(book.eIsSet(feature)).toBe(true);

    book.eSet(feature, defaultValue);
    expect(book.eIsSet(feature)).toBe(false);

    book.eSet(feature, other);
    book.eUnset(feature);
    expect(book[getter]()).toBe(defaultValue);
    expect(book.eIsSet(feature)).toBe(false);
  });

  it('type-checks', () => {
    expect(generated.typeErrors()).toBe('');
  });
});

const attribute = (name: string, type: string, defaultValue?: string, more = '', content = '') =>
  `<eStructuralFeatures xsi:type="ecore:EAttribute" name="${name}" eType="${type.startsWith('#') ? type : E + type}"${
    defaultValue === undefined ? '' : ` defaultValueLiteral="${defaultValue}"`
  } ${more}>${content}</eStructuralFeatures>`;

const xmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;');
const annotation = (source: string, details: Record<string, string>) =>
  `<eAnnotations source="${source}">${Object.entries(details)
    .map(([key, value]) => `<details key="${key}" value="${xmlEscape(value)}"/>`)
    .join('')}</eAnnotations>`;
const bodies = (details: Record<string, string>) => annotation('https://typemf.dev/generator/feature', details);

const STATUS = `<eClassifiers xsi:type="ecore:EEnum" name="Status">
    <eLiterals name="Draft" literal="draft!"/>
    <eLiterals name="Published" value="1"/>
  </eClassifiers>`;

/** Attributes whose generated and dynamic objects agree, with their default and another value. */
const ATTRIBUTES: [name: string, defaultValue: unknown, other: unknown][] = [
  ['title', 'Untitled', 'Dune'],
  ['blank', '', 'x'],
  ['plain', undefined, 'x'],
  ['quoted', 'a "b"\n\'c\' \\ ${d} `e`', 'x'],
  ['status', 'Published', 'draft!'],
  ['previous', 'draft!', 'Published'],
  ['nothing', undefined, 'x'],
  ['big', 123456789012345678901234567890n, 0n],
  ['dec', '1.50', '1.5'],
  ['lng', -7n, 7n],
  ['chr', '5', '6'],
  ['flag', true, false],
  ['off', false, true],
  ['count', 0, 1],
  ['ratio', 0.5, 0.25],
  ['nan', NaN, 0],
  ['infinite', -Infinity, Infinity],
  ['zero', 0, -0],
  ['negZero', -0, 0],
  ['percent', 5, 6],
  ['day', new Date(2020, 0, 2), new Date(2021, 0, 2)],
  ['holiday', new Date(2020, 0, 2), new Date(2021, 0, 2)],
  ['color', 'red', 'blue'],
  ['weight', 2, 3],
  ['uStatus', 'Published', 'draft!'],
  ['uPrevious', 'draft!', 'Published'],
  ['uTitle', 'U', 'V'],
  ['uDay', new Date(2020, 0, 2), new Date(2021, 0, 2)],
];

const LIB = ecoreText(
  'lib',
  `${STATUS}
  <eClassifiers xsi:type="ecore:EEnum" name="Nothing"/>
  <eClassifiers xsi:type="ecore:EDataType" name="Holiday" instanceClassName="java.util.Date"/>
  <eClassifiers xsi:type="ecore:EDataType" name="Percent" instanceClassName="java.lang.Integer"/>
  <eClassifiers xsi:type="ecore:EDataType" name="Color" instanceClassName="com.example.Color">
    ${annotation('https://typemf.dev/generator', { type: '`${string}`' })}
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EDataType" name="Weight" instanceClassName="java.lang.Double">
    ${annotation('https://typemf.dev/generator', { type: 'number & { unit?: "kg" }' })}
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    ${attribute('title', 'EString', 'Untitled')}
    ${attribute('blank', 'EString', '')}
    ${attribute('plain', 'EString')}
    ${attribute('quoted', 'EString', xmlEscape('a "b"\n\'c\' \\ ${d} `e`'))}
    ${attribute('status', '#//Status', 'Published')}
    ${attribute('previous', '#//Status')}
    ${attribute('nothing', '#//Nothing', 'x')}
    ${attribute('big', 'EBigInteger', '123456789012345678901234567890')}
    ${attribute('dec', 'EBigDecimal', '1.50')}
    ${attribute('lng', 'ELongObject', '-7')}
    ${attribute('chr', 'ECharacterObject', '53')}
    ${attribute('flag', 'EBooleanObject', 'true')}
    ${attribute('off', 'EBooleanObject', 'FALSE')}
    ${attribute('count', 'EIntegerObject', '0')}
    ${attribute('ratio', 'EDoubleObject', '0.5')}
    ${attribute('nan', 'EDoubleObject', 'NaN')}
    ${attribute('infinite', 'EFloatObject', '-INF')}
    ${attribute('zero', 'EDoubleObject', '0')}
    ${attribute('negZero', 'EDoubleObject', '-0.0')}
    ${attribute('percent', '#//Percent', '5')}
    ${attribute('day', 'EDate', '2020-01-02')}
    ${attribute('holiday', '#//Holiday', '2020-01-02')}
    ${attribute('color', '#//Color', 'red')}
    ${attribute('weight', '#//Weight', '2')}
    ${attribute('bytes', 'EByteArray', '0aff')}
    ${attribute('object', 'EJavaObject', 'o')}
    ${attribute('wrong', '#//Status', 'Nope')}
    ${attribute('byName', '#//Status', 'Draft')}
    ${attribute('pNan', 'EDouble', 'NaN')}
    ${attribute('pNegZero', 'EDouble', '-0.0')}
    ${attribute('uStatus', '#//Status', 'Published', 'unsettable="true"')}
    ${attribute('uPrevious', '#//Status', undefined, 'unsettable="true"')}
    ${attribute('uTitle', 'EString', 'U', 'unsettable="true"')}
    ${attribute('uDay', 'EDate', '2020-01-02', 'unsettable="true"')}
    ${attribute('fixedStatus', '#//Status', 'Published', 'changeable="false"')}
    ${attribute('fixedTitle', 'EString', 'F', 'changeable="false"')}
    ${attribute('tags', 'EString', 'tag', 'upperBound="-1"')}
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Named">${attribute('name', 'EString', 'n')}</eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Dated">
    ${attribute('created', 'EDate', '2020-01-02')}
    ${attribute('state', '#//Status', 'Published')}
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Diary" eSuperTypes="#//Named #//Dated"/>
  <eClassifiers xsi:type="ecore:EClass" name="Item">
    ${attribute('key', 'EString', 'k', 'iD="true"')}
    <eStructuralFeatures xsi:type="ecore:EReference" name="items" upperBound="-1" eType="#//Item" containment="true"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="next" eType="#//Item"/>
  </eClassifiers>`
);

describe('a generated class', () => {
  let generated: GeneratedModule;
  let pkg: any;
  let factory: any;
  const feature = (name: string): EStructuralFeature => pkg.getBook().getEStructuralFeature(name);
  const accessor = (kind: string, name: string) => `${kind}${name[0]!.toUpperCase()}${name.slice(1)}`;

  beforeAll(async () => {
    generated = await generateModule(await loadEcoreText(LIB));
    pkg = (await generated.load('impl/LibPackageImpl.ts')).LibPackageImpl.eINSTANCE;
    factory = (await generated.load('impl/LibFactoryImpl.ts')).LibFactoryImpl.eINSTANCE;
  });

  afterAll(() => generated.dispose());

  it('type-checks', () => {
    expect(generated.typeErrors()).toBe('');
  });

  it('declares an enum getter without undefined, unless the enum has no literals, and the setter with it', () => {
    const api = generated.content('types/Book.ts');
    expect(api).toContain('getStatus(): Status;');
    expect(api).toContain('setStatus(value: Status | undefined): void;');
    expect(api).toContain('getPrevious(): Status;');
    expect(api).toContain('getUStatus(): Status;');
    expect(api).toContain('getFixedStatus(): Status;');
    expect(api).toContain('getNothing(): Nothing | undefined;');
    expect(api).toContain('getTitle(): string | undefined;');
  });

  it.each(ATTRIBUTES)('%s reads as its default while unset', (name, defaultValue) => {
    const book = factory.createBook();
    expect(book[accessor('get', name)]()).toEqual(defaultValue);
    expect(book.eGet(feature(name))).toEqual(defaultValue);
    expect(book.eIsSet(feature(name))).toBe(false);
    expect(feature(name).getDefaultValue()).toEqual(defaultValue);
  });

  describe('as a dynamic object', () => {
    /** What `steps` do to an attribute: its value, whether it is set, and the notifications. */
    function trace(object: EObject, attr: EStructuralFeature, steps: [string, () => void][]): unknown[] {
      const log: unknown[] = [['start', object.eGet(attr), object.eIsSet(attr)]];
      object.onDidChange((n: Notification) => log.push([n.eventType, n.oldValue, n.newValue, n.wasSet]));
      for (const [step, run] of steps) {
        run();
        log.push([step, object.eGet(attr), object.eIsSet(attr)]);
      }
      return log;
    }

    it.each(ATTRIBUTES)('%s keeps and notifies its values', async (name, defaultValue, other) => {
      const dynamic: EPackage = await loadEcoreText(LIB);
      dynamic.setEFactoryInstance(new DynamicEFactoryImpl());
      const dynamicClass = dynamic.getEClassifier('Book') as any;
      const run = (object: any, attr: EStructuralFeature) => {
        const set = (value: unknown): [string, () => void] => [`set ${String(value)}`, () => object.eSet(attr, value)];
        const unset: [string, () => void] = ['unset', () => object.eUnset(attr)];
        const copy = defaultValue instanceof Date ? new Date(defaultValue) : defaultValue;
        return trace(object, attr, [
          set(defaultValue),
          set(other),
          set(copy),
          unset,
          set(undefined),
          unset,
          set(other),
          set(undefined),
          // An attribute without a default stores `null` as it is.
          ...(defaultValue === undefined ? [] : [set(null), set(other), set(null)]),
          set(other),
          unset,
          unset,
        ]);
      };
      expect(run(factory.createBook(), feature(name))).toEqual(
        run(dynamic.getEFactoryInstance()!.create(dynamicClass), dynamicClass.getEStructuralFeature(name))
      );
    });
  });

  it('stores the default of an enum for undefined, and undefined for a string', () => {
    const book = factory.createBook();
    const changes: unknown[] = [];
    book.onDidChange((n: Notification) => changes.push([n.feature?.getName(), n.oldValue, n.newValue, n.wasSet]));
    book.setStatus('draft!');
    book.setStatus(undefined);
    expect(book.getStatus()).toBe('Published');
    expect(book.eIsSet(feature('status'))).toBe(false);
    book.setTitle(undefined);
    expect(book.getTitle()).toBeUndefined();
    expect(book.eIsSet(feature('title'))).toBe(true);
    expect(changes).toEqual([
      ['status', 'Published', 'draft!', false],
      ['status', 'draft!', 'Published', true],
      ['title', 'Untitled', undefined, false],
    ]);
  });

  it('keeps an unsettable attribute set that is set to its default', () => {
    const book = factory.createBook();
    book.setUStatus('Published');
    expect(book.eIsSet(feature('uStatus'))).toBe(true);
    book.eUnset(feature('uStatus'));
    expect(book.eIsSet(feature('uStatus'))).toBe(false);
    expect(book.getUStatus()).toBe('Published');
  });

  it('starts an enum whose default is not one of its literals with the first one, as EMF', () => {
    const book = factory.createBook();
    const changes: unknown[] = [];
    book.onDidChange((n: Notification) => changes.push(n.newValue));
    for (const name of ['wrong', 'byName']) {
      expect(book.eGet(feature(name))).toBe('draft!');
      expect(book.eIsSet(feature(name))).toBe(false);
      book.eSet(feature(name), 'Published');
      book.eUnset(feature(name));
      expect(book.eGet(feature(name))).toBe('draft!');
    }
    expect(changes).toEqual(['Published', 'draft!', 'Published', 'draft!']);
  });

  it('reads NaN as the default of a primitive attribute', () => {
    const book = factory.createBook();
    expect(book.getPNan()).toBeNaN();
    expect(book.eIsSet(feature('pNan'))).toBe(false);
    book.setPNan(0);
    expect(book.eIsSet(feature('pNan'))).toBe(true);
    expect(book.getPNegZero()).toBe(-0);
    expect(book.eIsSet(feature('pNegZero'))).toBe(false);
  });

  it('has no unused members for a default that is read from the metadata', () => {
    const impl = generated.content('impl/BookImpl.ts');
    for (const [, member] of impl.matchAll(/private static (?:get )?(\w+)/g)) {
      expect(impl.split(`BookImpl.${member}`).length, member).toBeGreaterThan(1);
    }
  });

  it('keeps one default array for the class, also after a change of the metamodel', async () => {
    const book = factory.createBook();
    expect(book.getBytes()).toEqual(new Uint8Array([10, 255]));
    // Makes the metadata compute its defaults anew.
    (await loadEcoreText(LIB)).getEClassifiers();
    expect(feature('bytes').getDefaultValue()).not.toBe(book.getBytes());
    expect(book.eIsSet(feature('bytes'))).toBe(false);
    book.setBytes(factory.createBook().getBytes());
    expect(book.eIsSet(feature('bytes'))).toBe(false);
    book.setBytes(new Uint8Array([10, 255]));
    expect(book.eIsSet(feature('bytes'))).toBe(true);
  });

  it('gives an attribute of any type its text', () => {
    const book = factory.createBook();
    expect(book.getObject()).toBe('o');
    expect(book.eIsSet(feature('object'))).toBe(false);
  });

  it('gives an attribute that is not changeable its default', () => {
    const book = factory.createBook();
    expect(book.getFixedStatus()).toBe('Published');
    expect(book.getFixedTitle()).toBe('F');
    book.setFixedStatus('draft!');
    expect(book.eIsSet(feature('fixedStatus'))).toBe(true);
    book.setFixedStatus(undefined);
    expect(book.getFixedStatus()).toBe('Published');
    expect(book.eIsSet(feature('fixedStatus'))).toBe(false);
    book.setFixedTitle(undefined);
    expect(book.getFixedTitle()).toBeUndefined();
  });

  it('leaves a many-valued attribute empty', () => {
    expect(factory.createBook().getTags().size()).toBe(0);
  });

  it('gives an attribute of a later supertype its default', () => {
    const diary = factory.createDiary();
    const created = pkg.getDiary().getEStructuralFeature('created');
    expect(diary.getName()).toBe('n');
    expect(diary.getState()).toBe('Published');
    expect(diary.getCreated()).toEqual(new Date(2020, 0, 2));
    expect(diary.eIsSet(created)).toBe(false);
    diary.setCreated(new Date(2020, 0, 2));
    expect(diary.eIsSet(created)).toBe(false);
    diary.setCreated(new Date(2021, 0, 2));
    expect(diary.eIsSet(created)).toBe(true);
  });

  describe.each(['xmi', 'json'])('in %s', (extension) => {
    function open(ePackage: EPackage): { serializer: EObjectSerializer; resource: Resource } {
      const set = new ResourceSetImpl();
      set.getPackageRegistry().register(ePackage);
      registerXmiFormat(set.getResourceFactoryRegistry());
      registerJsonFormat(set.getResourceFactoryRegistry());
      const resource = set.createResource(URI.parse(`mem:/doc.${extension}`));
      return { serializer: resource.getSerializer(), resource };
    }
    async function roundTrip(object: EObject): Promise<{ text: string; copy: any }> {
      const { serializer, resource } = open(object.eClass().getEPackage()!);
      resource.getContents().add(object);
      const bytes = await serializer.serialize([object], resource);
      const target = open(object.eClass().getEPackage()!);
      const [copy] = await target.serializer.deserialize(bytes, target.resource);
      return { text: new TextDecoder().decode(bytes), copy };
    }

    it.each(['generated', 'dynamic'])('keeps a reference to a %s object whose ID is set to undefined', async (kind) => {
      let ePackage: EPackage = pkg;
      if (kind === 'dynamic') {
        ePackage = await loadEcoreText(LIB);
        ePackage.setEFactoryInstance(new DynamicEFactoryImpl());
      }
      const itemClass = ePackage.getEClassifier('Item') as EClass;
      const [key, items, next] = ['key', 'items', 'next'].map((name) => itemClass.getEStructuralFeature(name)!);
      const [root, a, b] = [0, 1, 2].map(() => ePackage.getEFactoryInstance()!.create(itemClass));
      (root!.eGet(items!) as EList<EObject>).addAll([a!, b!]);
      for (const item of [a, b]) item!.eSet(key!, undefined);
      root!.eSet(next!, b);
      const { copy } = await roundTrip(root!);
      // Not the objects themselves, which a failing test could not print.
      expect([...(copy.eGet(items!) as EList<EObject>)].indexOf(copy.eGet(next!))).toBe(1);
    });

    it('does not write defaults, and reads them back', async () => {
      const book = factory.createBook();
      for (const [name, defaultValue] of ATTRIBUTES) {
        if (defaultValue !== undefined && !name.startsWith('u')) book.eSet(feature(name), defaultValue);
      }
      const { text, copy } = await roundTrip(book);
      for (const [name, defaultValue] of ATTRIBUTES) {
        expect(text).not.toMatch(new RegExp(`\\b${name}\\b`));
        expect(copy.eGet(feature(name))).toEqual(defaultValue);
      }
    });

    it('writes and reads other values, and the default of an unsettable attribute', async () => {
      const book = factory.createBook();
      for (const [name, defaultValue, other] of ATTRIBUTES) {
        if (name !== 'nothing') book.eSet(feature(name), name.startsWith('u') ? defaultValue : other);
      }
      const { copy } = await roundTrip(book);
      for (const [name, defaultValue, other] of ATTRIBUTES) {
        if (name === 'nothing') continue;
        expect(copy.eIsSet(feature(name))).toBe(true);
        expect(copy.eGet(feature(name))).toEqual(name.startsWith('u') ? defaultValue : other);
      }
    });

    it('does not write an attribute that is set to undefined', async () => {
      const book = factory.createBook();
      book.setTitle(undefined);
      const { text, copy } = await roundTrip(book);
      expect(text).not.toContain('title');
      expect(copy.getTitle()).toBe('Untitled');
    });
  });
});

it("reads the default of a user's data type with the user's factory", async () => {
  const generated = await generateModule(
    await loadEcoreText(
      ecoreText(
        'factory',
        `<eClassifiers xsi:type="ecore:EDataType" name="Holiday" instanceClassName="java.util.Date"/>
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="holiday" eType="#//Holiday" defaultValueLiteral="24.12.2026"/>
  </eClassifiers>`
      )
    )
  );
  try {
    const { FactoryPackageImpl } = await generated.load('impl/FactoryPackageImpl.ts');
    const { FactoryFactoryImpl } = await generated.load('impl/FactoryFactoryImpl.ts');
    class GermanDates extends FactoryFactoryImpl {
      createFromString(_type: unknown, text: string) {
        const [day, month, year] = text.split('.').map(Number);
        return new Date(Date.UTC(year!, month! - 1, day));
      }
    }
    FactoryPackageImpl.init(new GermanDates());
    const book = FactoryPackageImpl.eINSTANCE.getEFactoryInstance().createBook();
    expect(book.getHoliday()).toEqual(new Date('2026-12-24'));
  } finally {
    generated.dispose();
  }
});

describe('an attribute with bodies', () => {
  let generated: GeneratedModule;
  let pkg: any;
  let factory: any;
  const feature = (name: string): EStructuralFeature => pkg.getBook().getEStructuralFeature(name);

  beforeAll(async () => {
    generated = await generateModule(
      await loadEcoreText(
        ecoreText(
          'bodies',
          `${STATUS}
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    ${attribute('base', 'EString', 'b')}
    ${attribute('getOnly', 'EString', 'b', '', bodies({ get: 'return this.getBase();' }))}
    ${attribute('getDay', 'EDate', '2020-01-02', '', bodies({ get: 'return new Date(2020, 0, this.getBase()!.length + 1);' }))}
    ${attribute('getStatus', '#//Status', undefined, '', bodies({ get: 'return this.getBase() as Status | undefined;' }))}
    ${attribute(
      'own',
      '#//Status',
      'Published',
      '',
      bodies({ get: 'return this._own ?? Status.Draft;', set: 'this._own = value;' })
    )}
    ${attribute('setOnly', '#//Status', 'Published', '', bodies({ set: 'this._setOnly = value;' }))}
    ${attribute('setTitle', 'EString', 's', '', bodies({ set: 'this._setTitle = value;' }))}
    ${attribute('unsetOnly', '#//Status', 'Published', '', bodies({ unset: 'this._unsetOnly = undefined;' }))}
    ${attribute('unsetDay', 'EDate', '2020-01-02', '', bodies({ unset: 'this._unsetDay = undefined;' }))}
  </eClassifiers>`
        )
      )
    );
    pkg = (await generated.load('impl/BodiesPackageImpl.ts')).BodiesPackageImpl.eINSTANCE;
    factory = (await generated.load('impl/BodiesFactoryImpl.ts')).BodiesFactoryImpl.eINSTANCE;
  });

  afterAll(() => generated.dispose());

  it('type-checks, with the getter type of a get body as before', () => {
    expect(generated.typeErrors()).toBe('');
    const api = generated.content('types/Book.ts');
    expect(api).toContain('getGetStatus(): Status | undefined;');
    expect(api).toContain('getOwn(): Status | undefined;');
    expect(api).toContain('getSetOnly(): Status;');
  });

  it('a get body without a field is unset while it returns the default, as in EMF', () => {
    const book = factory.createBook();
    expect(book.eIsSet(feature('getOnly'))).toBe(false);
    expect(book.eIsSet(feature('getDay'))).toBe(false);
    const other = factory.createBook();
    other.setBase('other');
    expect(other.eIsSet(feature('getOnly'))).toBe(true);
    expect(other.eIsSet(feature('getDay'))).toBe(true);
    const draft = factory.createBook();
    draft.setBase('draft!');
    expect(draft.eIsSet(feature('getStatus'))).toBe(false);
  });

  it('a get body with a field decides what the attribute reads as', () => {
    const book = factory.createBook();
    expect(book.getOwn()).toBe('draft!');
    expect(book.eIsSet(feature('own'))).toBe(false);
    book.setOwn('Published');
    expect(book.eIsSet(feature('own'))).toBe(true);
  });

  it.each([
    ['setOnly', 'Published', 'draft!'],
    ['setTitle', 's', 'x'],
    ['unsetOnly', 'Published', 'draft!'],
    ['unsetDay', new Date(2020, 0, 2), new Date(2021, 0, 2)],
  ])('%s, without a get body, reads as the default', (name, defaultValue, other) => {
    const book = factory.createBook();
    const read = () => [book.eGet(feature(name)), book.eIsSet(feature(name))];
    expect(read()).toEqual([defaultValue, false]);
    book.eSet(feature(name), other);
    expect(read()).toEqual([other, true]);
    book.eSet(feature(name), defaultValue);
    expect(read()).toEqual([defaultValue, false]);
    book.eSet(feature(name), other);
    book.eSet(feature(name), null);
    expect(read()).toEqual([defaultValue, false]);
    book.eSet(feature(name), other);
    book.eUnset(feature(name));
    expect(read()).toEqual([defaultValue, false]);
  });
});
