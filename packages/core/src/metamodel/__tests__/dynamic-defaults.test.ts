import { describe, expect, it } from 'vitest';
import {
  createInstanceOf,
  DynamicEFactoryImpl,
  EAttributeImpl,
  EClassifier,
  EClassImpl,
  EcorePackageImpl,
  EEnumImpl,
  EEnumLiteralImpl,
  EList,
  EObject,
  EPackageImpl,
  EReferenceImpl,
  Notification,
} from '../../index.js';

/**
 * Unset attributes of dynamic objects, as EMF's `DynamicEObjectImpl` with
 * `EStructuralFeatureImpl.InternalSettingDelegateSingleData` (#51). The expected values are what
 * EMF 2.42 gives for the same metamodel (`Probe.java` of the EMF check of #51).
 *
 *   Book: title EString, pages EInt, price EDouble = 9.5, weight EDouble, label EString = "none",
 *         available EBoolean, genre Genre, genre2 Genre = POETRY, when EDate,
 *         uPages EInt (unsettable), uLabel EString = "none" (unsettable)
 *   Library: featured Book, books Book[*] containment
 *   Genre: NOVEL, POETRY
 */
function buildModel() {
  const ecore = EcorePackageImpl.eINSTANCE;
  const pkg = new EPackageImpl();
  pkg.setName('lib');
  pkg.setNsURI('http://example.org/lib51');
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());

  const genre = new EEnumImpl();
  genre.setName('Genre');
  for (const [name, value] of [
    ['NOVEL', 0],
    ['POETRY', 1],
  ] as const) {
    const literal = new EEnumLiteralImpl();
    literal.setName(name);
    literal.setValue(value);
    genre.getELiterals().add(literal);
  }
  pkg.getEClassifiers().add(genre);

  const cls = (name: string) => {
    const c = new EClassImpl();
    c.setName(name);
    pkg.getEClassifiers().add(c);
    return c;
  };
  const attr = (owner: EClassImpl, name: string, type: EClassifier, literal?: string, unsettable = false) => {
    const a = new EAttributeImpl();
    a.setName(name);
    a.setEType(type);
    if (literal !== undefined) a.setDefaultValueLiteral(literal);
    a.setUnsettable(unsettable);
    owner.getEStructuralFeatures().add(a);
    return a;
  };

  const book = cls('Book');
  const library = cls('Library');
  const features = {
    title: attr(book, 'title', ecore.getEString()),
    pages: attr(book, 'pages', ecore.getEInt()),
    price: attr(book, 'price', ecore.getEDouble(), '9.5'),
    weight: attr(book, 'weight', ecore.getEDouble()),
    label: attr(book, 'label', ecore.getEString(), 'none'),
    available: attr(book, 'available', ecore.getEBoolean()),
    genre: attr(book, 'genre', genre),
    genre2: attr(book, 'genre2', genre, 'POETRY'),
    when: attr(book, 'when', ecore.getEDate(), '2026-12-05T00:00:00.000Z'),
    uPages: attr(book, 'uPages', ecore.getEInt(), undefined, true),
    uLabel: attr(book, 'uLabel', ecore.getEString(), 'none', true),
  };
  const featured = new EReferenceImpl();
  featured.setName('featured');
  featured.setEType(book);
  library.getEStructuralFeatures().add(featured);
  const books = new EReferenceImpl();
  books.setName('books');
  books.setEType(book);
  books.setUpperBound(-1);
  books.setContainment(true);
  library.getEStructuralFeatures().add(books);

  return { pkg, book, library, featured, books, ...features };
}

function record(obj: EObject): Notification[] {
  const received: Notification[] = [];
  obj.onDidChange((n) => received.push(n));
  return received;
}

const summary = (n: Notification) => ({
  eventType: n.eventType,
  oldValue: n.oldValue,
  newValue: n.newValue,
  wasSet: n.wasSet,
});

describe('eGet of an unset single-valued attribute of a dynamic object (#51)', () => {
  it("returns the feature's default value, as EMF", () => {
    const m = buildModel();
    const b = createInstanceOf(m.book);
    expect(b.eGet(m.title)).toBeUndefined();
    expect(b.eGet(m.pages)).toBe(0);
    expect(b.eGet(m.price)).toBe(9.5);
    expect(b.eGet(m.label)).toBe('none');
    expect(b.eGet(m.available)).toBe(false);
    expect(b.eGet(m.genre)).toBe('NOVEL');
    expect(b.eGet(m.genre2)).toBe('POETRY');
    expect(b.eGet(m.uPages)).toBe(0);
    expect(b.eGet(m.uLabel)).toBe('none');
    for (const f of [m.title, m.pages, m.price, m.label, m.available, m.genre, m.genre2, m.uPages, m.uLabel]) {
      expect(b.eIsSet(f)).toBe(false);
    }
  });

  it('returns the default again after eUnset', () => {
    const m = buildModel();
    const b = createInstanceOf(m.book);
    b.eSet(m.pages, 7);
    b.eSet(m.label, 'x');
    b.eUnset(m.pages);
    b.eUnset(m.label);
    expect(b.eGet(m.pages)).toBe(0);
    expect(b.eGet(m.label)).toBe('none');
  });

  it('keeps returning undefined for an unset reference', () => {
    const m = buildModel();
    expect(createInstanceOf(m.library).eGet(m.featured)).toBeUndefined();
  });
});

describe('eIsSet of a dynamic attribute compares with the default (#51)', () => {
  it('is false after eSet of the default of a feature that is not unsettable, as EMF', () => {
    const m = buildModel();
    const b = createInstanceOf(m.book);
    b.eSet(m.pages, 0);
    b.eSet(m.price, 9.5);
    b.eSet(m.label, 'none');
    b.eSet(m.available, false);
    b.eSet(m.genre, 'NOVEL');
    b.eSet(m.when, new Date('2026-12-05T00:00:00.000Z'));
    for (const f of [m.pages, m.price, m.label, m.available, m.genre, m.when]) expect(b.eIsSet(f)).toBe(false);
    b.eSet(m.pages, 3);
    expect(b.eIsSet(m.pages)).toBe(true);
  });

  it("compares as Java's equals: -0 is 0 for an int, but not for a double", () => {
    const m = buildModel();
    const b = createInstanceOf(m.book);
    b.eSet(m.pages, -0);
    b.eSet(m.weight, -0);
    expect(b.eIsSet(m.pages)).toBe(false);
    expect(b.eIsSet(m.weight)).toBe(true);
  });

  it('is true after eSet of the default of an unsettable feature, as EMF', () => {
    const m = buildModel();
    const b = createInstanceOf(m.book);
    b.eSet(m.uPages, 0);
    b.eSet(m.uLabel, 'none');
    expect(b.eIsSet(m.uPages)).toBe(true);
    expect(b.eIsSet(m.uLabel)).toBe(true);
  });
});

describe('an ID attribute that holds its default (#51)', () => {
  it('is not set, so the object has no ID, as EcoreUtil.getID in EMF', () => {
    const m = buildModel();
    m.pages.setID(true);
    const b = createInstanceOf(m.book);
    b.eSet(m.pages, 0);
    expect(b.eIsSet(m.pages)).toBe(false);
    // Without an ID, fullId() falls back to a counter, so each call gives another one.
    expect(b.fullId()).not.toBe(b.fullId());
    b.eSet(m.pages, 3);
    expect(b.fullId()).toBe('Book_3');
  });
});

describe('eSet(feature, undefined) of a dynamic object (#51)', () => {
  it('unsets an attribute whose type has a default (primitives, enums), as EMF', () => {
    const m = buildModel();
    const b = createInstanceOf(m.book);
    b.eSet(m.pages, 7);
    b.eSet(m.genre2, 'NOVEL');
    const received = record(b);
    b.eSet(m.pages, undefined);
    b.eSet(m.genre2, null);
    expect(b.eIsSet(m.pages)).toBe(false);
    expect(b.eGet(m.pages)).toBe(0);
    expect(b.eIsSet(m.genre2)).toBe(false);
    expect(b.eGet(m.genre2)).toBe('POETRY');
    expect(received.map(summary)).toEqual([
      { eventType: 'SET', oldValue: 7, newValue: 0, wasSet: true },
      { eventType: 'SET', oldValue: 'NOVEL', newValue: 'POETRY', wasSet: true },
    ]);
  });

  it('unsets an attribute without a default', () => {
    const m = buildModel();
    const b = createInstanceOf(m.book);
    b.eSet(m.title, 'Dune');
    b.eSet(m.title, undefined);
    expect(b.eIsSet(m.title)).toBe(false);
    expect(b.eGet(m.title)).toBeUndefined();
  });

  it('holds no value, but is set, for an attribute with a default its type lacks, as EMF', () => {
    const m = buildModel();
    const b = createInstanceOf(m.book);
    const received = record(b);
    b.eSet(m.label, undefined);
    expect(b.eGet(m.label)).toBeUndefined();
    expect(b.eIsSet(m.label)).toBe(true);
    b.eUnset(m.label);
    expect(b.eGet(m.label)).toBe('none');
    expect(received.map(summary)).toEqual([
      { eventType: 'SET', oldValue: 'none', newValue: undefined, wasSet: false },
      { eventType: 'SET', oldValue: undefined, newValue: 'none', wasSet: true },
    ]);
  });

  it('unsets a single-valued reference, null as undefined, as EMF', () => {
    const m = buildModel();
    const lib = createInstanceOf(m.library);
    lib.eSet(m.featured, createInstanceOf(m.book));
    lib.eSet(m.featured, null);
    expect(lib.eIsSet(m.featured)).toBe(false);
    expect(lib.eGet(m.featured)).toBeUndefined();
  });
});

describe('notifications of a dynamic attribute name the value eGet gave (#51)', () => {
  it('names the default as the old value of a change from unset, as EMF', () => {
    const m = buildModel();
    const b = createInstanceOf(m.book);
    const received = record(b);
    b.eSet(m.pages, 0);
    b.eSet(m.pages, 5);
    b.eUnset(m.pages);
    b.eUnset(m.label);
    expect(received.map(summary)).toEqual([
      { eventType: 'SET', oldValue: 0, newValue: 0, wasSet: false },
      { eventType: 'SET', oldValue: 0, newValue: 5, wasSet: false },
      { eventType: 'SET', oldValue: 5, newValue: 0, wasSet: true },
      { eventType: 'SET', oldValue: 'none', newValue: 'none', wasSet: false },
    ]);
  });
});

describe('a many-valued feature added to the class after the object was created (#51)', () => {
  it('gets an empty list when first used', () => {
    const m = buildModel();
    const lib = createInstanceOf(m.library);
    (lib.eGet(m.books) as EList<EObject>).add(createInstanceOf(m.book));
    const extra = new EReferenceImpl();
    extra.setName('extra');
    extra.setEType(m.book);
    extra.setUpperBound(-1);
    m.library.getEStructuralFeatures().add(extra);

    expect(lib.eIsSet(extra)).toBe(false);
    const list = lib.eGet(extra) as EList<EObject>;
    expect(list.size()).toBe(0);
    list.add(createInstanceOf(m.book));
    expect(lib.eIsSet(extra)).toBe(true);
    expect(lib.eGet(extra)).toBe(list);
  });
});
