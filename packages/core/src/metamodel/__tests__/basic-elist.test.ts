import { describe, expect, it, vi } from 'vitest';
import {
  BasicEList,
  createInstanceOf,
  createProxy,
  DynamicEFactoryImpl,
  EAttributeImpl,
  EClassImpl,
  EcorePackageImpl,
  EDataType,
  EList,
  EObject,
  EObjectImpl,
  EObjectSerializer,
  EPackageImpl,
  EReferenceImpl,
  EStructuralFeature,
  Notification,
  ResourceImpl,
  URI,
} from '../../index.js';
import { buildSampleMetamodel } from './sample-metamodel.js';

/**
 * Names each element of `actual` by its index in `known` (-1 for an unknown one), so that a
 * failing assertion prints numbers instead of whole object graphs.
 */
function ids(known: unknown[], actual: Iterable<unknown>): number[] {
  return [...actual].map((item) => known.indexOf(item));
}

/** A notification as plain data; objects are named by their index in `known`. */
function describeNotification(known: unknown[], n: Notification): unknown[] {
  const name = (value: unknown) => (typeof value === 'object' && value !== null ? `#${known.indexOf(value)}` : value);
  return [n.eventType, n.feature?.getName(), name(n.oldValue), name(n.newValue), n.position];
}

/**
 *   EClass Library
 *     EAttribute tags       : EString[*] (unique)
 *     EAttribute notes      : EString[*], unique = false
 *     EAttribute values     : EDouble[*] (unique)
 *     EAttribute utags      : EString[*], unique = false, unsettable
 *     EAttribute dnames     : EString[*], unique = false, defaultValueLiteral = "d"
 *     EAttribute numbers    : EInt[*], unique = false, defaultValueLiteral = "abc" (not an EInt)
 *     EReference books      : Book[*], containment
 *     EReference favourites : Book[*], unique = false
 *   EClass Book
 *     EReference author     : Writer, opposite Writer.works
 *   EClass Writer
 *     EReference works      : Book[*], opposite Book.author
 */
function buildListModel() {
  const ecore = EcorePackageImpl.eINSTANCE;
  const libraryClass = new EClassImpl();
  libraryClass.setName('Library');
  const bookClass = new EClassImpl();
  bookClass.setName('Book');
  const writerClass = new EClassImpl();
  writerClass.setName('Writer');

  const nextId = new Map<EClassImpl, number>();
  const own = <F extends EAttributeImpl | EReferenceImpl>(owner: EClassImpl, feature: F, name: string): F => {
    feature.setName(name);
    const id = nextId.get(owner) ?? 0;
    nextId.set(owner, id + 1);
    feature.setFeatureID(id);
    feature.setEContainingClass(owner);
    owner.getEStructuralFeatures().add(feature);
    return feature;
  };
  const attr = (name: string, type: EDataType, unique = true) => {
    const a = new EAttributeImpl();
    a.setEType(type);
    a.setUpperBound(-1);
    a.setUnique(unique);
    return own(libraryClass, a, name);
  };
  const ref = (owner: EClassImpl, name: string, type: EClassImpl, upper: number, containment = false) => {
    const r = new EReferenceImpl();
    r.setEType(type);
    r.setUpperBound(upper);
    r.setContainment(containment);
    return own(owner, r, name);
  };

  const tags = attr('tags', ecore.getEString());
  const notes = attr('notes', ecore.getEString(), false);
  const values = attr('values', ecore.getEDouble());
  const utags = attr('utags', ecore.getEString(), false);
  utags.setUnsettable(true);
  const dnames = attr('dnames', ecore.getEString(), false);
  dnames.setDefaultValueLiteral('d');
  const numbers = attr('numbers', ecore.getEInt(), false);
  numbers.setDefaultValueLiteral('abc');
  const books = ref(libraryClass, 'books', bookClass, -1, true);
  const favourites = ref(libraryClass, 'favourites', bookClass, -1);
  favourites.setUnique(false);
  const author = ref(bookClass, 'author', writerClass, 1);
  const works = ref(writerClass, 'works', bookClass, -1);
  author.setEOpposite(works);
  works.setEOpposite(author);

  const pkg = new EPackageImpl();
  pkg.setName('lists');
  for (const c of [libraryClass, bookClass, writerClass]) {
    pkg.getEClassifiers().add(c);
    c.setEPackage(pkg);
  }
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());

  const listOf = <T>(obj: EObject, feature: EStructuralFeature) => obj.eGet(feature) as EList<T>;
  const recordOn = (obj: EObject) => {
    const notifications: Notification[] = [];
    obj.onDidChange((n) => notifications.push(n));
    return notifications;
  };
  return {
    features: { tags, notes, values, utags, dnames, numbers, books, favourites, author, works },
    newLibrary: () => createInstanceOf(libraryClass),
    newBook: () => createInstanceOf(bookClass),
    newWriter: () => createInstanceOf(writerClass),
    listOf,
    recordOn,
  };
}

describe('BasicEList', () => {
  it('supports basic add/get/size/contains/indexOf', () => {
    const list = new BasicEList<string>();
    expect(list.isEmpty()).toBe(true);

    list.add('a');
    list.add('b');
    list.add('c');

    expect(list.size()).toBe(3);
    expect(list.get(1)).toBe('b');
    expect(list.contains('c')).toBe(true);
    expect(list.indexOf('c')).toBe(2);
    expect(list.toArray()).toEqual(['a', 'b', 'c']);
  });

  it('supports addAt, remove, removeAt and clear', () => {
    const list = new BasicEList<number>();
    list.addAll([1, 2, 4]);
    list.addAt(2, 3);
    expect(list.toArray()).toEqual([1, 2, 3, 4]);

    expect(list.remove(2)).toBe(true);
    expect(list.remove(99)).toBe(false);
    expect(list.toArray()).toEqual([1, 3, 4]);

    expect(list.removeAt(0)).toBe(1);
    expect(list.toArray()).toEqual([3, 4]);

    list.clear();
    expect(list.isEmpty()).toBe(true);
  });

  it('is iterable and supports the functional helpers', () => {
    const list = new BasicEList<number>();
    list.addAll([1, 2, 3, 4, 5]);

    expect([...list]).toEqual([1, 2, 3, 4, 5]);
    expect(list.find((n) => n > 3)).toBe(4);
    expect(list.some((n) => n > 10)).toBe(false);
    expect(list.every((n) => n > 0)).toBe(true);
    expect(list.filter((n) => n % 2 === 0)).toEqual([2, 4]);
    expect(list.map((n) => n * 2)).toEqual([2, 4, 6, 8, 10]);
  });

  it('throws a RangeError for an out-of-bounds get()', () => {
    const list = new BasicEList<number>();
    list.add(1);
    expect(() => list.get(5)).toThrow(RangeError);
  });

  describe('move()', () => {
    it('reorders elements, returns the moved one, and leaves the rest shifted correctly', () => {
      const list = new BasicEList<string>();
      list.addAll(['a', 'b', 'c', 'd']);

      expect(list.move(0, 2)).toBe('a');
      expect(list.toArray()).toEqual(['b', 'c', 'a', 'd']);

      expect(list.move(2, 0)).toBe('a');
      expect(list.toArray()).toEqual(['a', 'b', 'c', 'd']);
    });

    it('throws a RangeError for an out-of-bounds fromIndex', () => {
      const list = new BasicEList<number>();
      list.add(1);
      expect(() => list.move(5, 0)).toThrow(RangeError);
    });

    it('fires a MOVE notification (not REMOVE+ADD) on an owned list, carrying the old and new position', () => {
      const { libraryClass, bookClass, booksRef } = buildSampleMetamodel();
      const library = createInstanceOf(libraryClass);
      const book1 = createInstanceOf(bookClass);
      const book2 = createInstanceOf(bookClass);
      const book3 = createInstanceOf(bookClass);
      const books = library.eGet(booksRef) as BasicEList<unknown>;
      books.add(book1);
      books.add(book2);
      books.add(book3);

      const notifications: Notification[] = [];
      library.onDidChange((n) => notifications.push(n));

      books.move(0, 2);

      expect(books.toArray()).toEqual([book2, book3, book1]);
      expect(notifications).toHaveLength(1);
      const [notification] = notifications;
      expect(notification!.eventType).toBe('MOVE');
      expect(notification!.feature).toBe(booksRef);
      expect(notification!.oldValue).toBe(0); // old position
      expect(notification!.newValue).toBe(book1); // the moved element
      expect(notification!.position).toBe(2); // new position
    });
  });
});

describe('EList index checks', () => {
  function libraryWithThreeBooks() {
    const model = buildListModel();
    const library = model.newLibrary();
    const books = model.listOf<EObject>(library, model.features.books);
    for (let i = 0; i < 3; i++) books.add(model.newBook());
    const known: unknown[] = [library, ...books.toArray()];
    const notifications = model.recordOn(library);
    return { ...model, library, books, known, notifications };
  }

  it.each([-1, 4, 1.5])('addAt(%s) on three elements throws a RangeError and changes nothing', (index) => {
    const { books, known, notifications, newBook } = libraryWithThreeBooks();
    const book = newBook();
    expect(() => books.addAt(index, book)).toThrow(RangeError);
    expect(ids(known, books)).toEqual([1, 2, 3]);
    expect(book.eContainer() === undefined).toBe(true);
    expect(notifications.map((n) => n.eventType)).toEqual([]);
  });

  it('addAt(size) appends', () => {
    const { books, known, notifications, newBook } = libraryWithThreeBooks();
    const book = newBook();
    known.push(book);
    books.addAt(3, book);
    expect(ids(known, books)).toEqual([1, 2, 3, 4]);
    expect(notifications.map((n) => describeNotification(known, n))).toEqual([['ADD', 'books', undefined, '#4', 3]]);
  });

  it.each([-1, 3, 10])('removeAt(%s) on three elements throws a RangeError and changes nothing', (index) => {
    const { books, known, notifications } = libraryWithThreeBooks();
    expect(() => books.removeAt(index)).toThrow(RangeError);
    expect(ids(known, books)).toEqual([1, 2, 3]);
    expect(notifications.map((n) => n.eventType)).toEqual([]);
  });

  it.each([
    [0, 3],
    [0, -1],
    [0, 10],
    [3, 0],
  ])('move(%s, %s) on three elements throws a RangeError and changes nothing', (from, to) => {
    const { books, known, notifications } = libraryWithThreeBooks();
    expect(() => books.move(from, to)).toThrow(RangeError);
    expect(ids(known, books)).toEqual([1, 2, 3]);
    expect(notifications.map((n) => n.eventType)).toEqual([]);
  });

  it.each([-1, 3])('set(%s) on three elements throws a RangeError and changes nothing', (index) => {
    const { books, known, notifications, newBook } = libraryWithThreeBooks();
    expect(() => books.set(index, newBook())).toThrow(RangeError);
    expect(ids(known, books)).toEqual([1, 2, 3]);
    expect(notifications.map((n) => n.eventType)).toEqual([]);
  });
});

describe('EList uniqueness', () => {
  it('a unique attribute skips a duplicate in add() and addAll() and reports it', () => {
    const { newLibrary, listOf, features } = buildListModel();
    const tags = listOf<string>(newLibrary(), features.tags);
    expect(tags.add('a')).toBe(true);
    expect(tags.add('a')).toBe(false);
    expect(tags.addAll(['a', 'b', 'a'])).toBe(true);
    expect(tags.addAll(['b'])).toBe(false);
    expect(tags.toArray()).toEqual(['a', 'b']);
  });

  it('a unique attribute rejects a duplicate in addAt()', () => {
    const { newLibrary, listOf, features } = buildListModel();
    const tags = listOf<string>(newLibrary(), features.tags);
    tags.add('a');
    expect(() => tags.addAt(0, 'a')).toThrow("The 'no duplicates' constraint is violated");
    expect(tags.toArray()).toEqual(['a']);
  });

  it('eSet() of a unique attribute drops duplicates', () => {
    const { newLibrary, listOf, features } = buildListModel();
    const library = newLibrary();
    library.eSet(features.tags, ['d', 'd', 'e']);
    expect(listOf<string>(library, features.tags).toArray()).toEqual(['d', 'e']);
  });

  it('finds NaN in contains(), indexOf() and the duplicate check alike', () => {
    const { newLibrary, listOf, features } = buildListModel();
    const values = listOf<number>(newLibrary(), features.values);
    values.add(1);
    values.add(NaN);
    expect(values.contains(NaN)).toBe(true);
    expect(values.indexOf(NaN)).toBe(1);
    expect(values.add(NaN)).toBe(false);
    expect(values.remove(NaN)).toBe(true);
    expect(values.toArray()).toEqual([1]);
  });

  it('tells 0 from -0, as EMF compares doubles with equals', () => {
    const { newLibrary, listOf, features } = buildListModel();
    const values = listOf<number>(newLibrary(), features.values);
    expect(values.add(0)).toBe(true);
    expect(values.add(-0)).toBe(true);
    expect(values.add(0)).toBe(false);
    expect(values.indexOf(-0)).toBe(1);
  });

  it('an attribute with unique = false accepts duplicates', () => {
    const { newLibrary, listOf, features } = buildListModel();
    const notes = listOf<string>(newLibrary(), features.notes);
    expect(notes.add('a')).toBe(true);
    expect(notes.add('a')).toBe(true);
    notes.addAt(0, 'a');
    notes.set(1, 'a');
    expect(notes.toArray()).toEqual(['a', 'a', 'a']);
  });

  it('a reference list stays unique even with unique = false', () => {
    const { newLibrary, newBook, listOf, features } = buildListModel();
    const favourites = listOf<EObject>(newLibrary(), features.favourites);
    const book = newBook();
    expect(favourites.add(book)).toBe(true);
    expect(favourites.add(book)).toBe(false);
    expect(() => favourites.addAt(0, book)).toThrow("The 'no duplicates' constraint is violated");
    expect(ids([book], favourites)).toEqual([0]);
  });

  it('addUnique() appends a duplicate with the side effects of add()', () => {
    const { newLibrary, newBook, listOf, recordOn, features } = buildListModel();
    const library = newLibrary();
    const tags = listOf<string>(library, features.tags);
    const favourites = listOf<EObject>(library, features.favourites);
    const book = newBook();
    const known = [library, book];
    tags.add('a');
    favourites.add(book);
    const notifications = recordOn(library);

    tags.addUnique('a');
    favourites.addUnique(book);

    expect(tags.toArray()).toEqual(['a', 'a']);
    expect(ids(known, favourites)).toEqual([1, 1]);
    expect(notifications.map((n) => describeNotification(known, n))).toEqual([
      ['ADD', 'tags', undefined, 'a', 1],
      ['ADD', 'favourites', undefined, '#1', 1],
    ]);
  });

  it('addUnique() into a containment list takes ownership as add() does', () => {
    const { newLibrary, newBook, listOf, features } = buildListModel();
    const oldLibrary = newLibrary();
    const library = newLibrary();
    const book = newBook();
    listOf<EObject>(oldLibrary, features.books).add(book);

    listOf<EObject>(library, features.books).addUnique(book);

    expect(book.eContainer() === library).toBe(true);
    expect(listOf<EObject>(oldLibrary, features.books).size()).toBe(0);
  });
});

describe('EList.set()', () => {
  it('replaces an attribute value, returns the old one and notifies SET with the position', () => {
    const { newLibrary, listOf, recordOn, features } = buildListModel();
    const library = newLibrary();
    const tags = listOf<string>(library, features.tags);
    tags.addAll(['a', 'b', 'c']);
    const notifications = recordOn(library);

    expect(tags.set(1, 'x')).toBe('b');

    expect(tags.toArray()).toEqual(['a', 'x', 'c']);
    expect(notifications.map((n) => n.notifier === library)).toEqual([true]);
    expect(notifications.map((n) => describeNotification([], n))).toEqual([['SET', 'tags', 'b', 'x', 1]]);
  });

  it('notifies wasSet false when it replaces null, as EMF for a feature without a default (#100)', () => {
    const { newLibrary, listOf, recordOn, features } = buildListModel();
    const library = newLibrary();
    const notes = listOf<string | null>(library, features.notes);
    notes.addAll([null, 'b']);
    const notifications = recordOn(library);

    notes.set(0, 'a');
    notes.set(1, 'c');

    expect(notifications.map((n) => `${n.eventType} ${n.position} ${n.wasSet}`)).toEqual(['SET 0 false', 'SET 1 true']);
  });

  it('notifies wasSet true when it replaces null in an unsettable feature, as EMF (#100)', () => {
    const { newLibrary, listOf, recordOn, features } = buildListModel();
    const library = newLibrary();
    const utags = listOf<string | null>(library, features.utags);
    const notifications = recordOn(library);

    utags.add(null);
    utags.set(0, 'x');

    expect(notifications.map((n) => `${n.eventType} ${n.wasSet}`)).toEqual(['ADD false', 'SET true']);
  });

  it("notifies wasSet false when it replaces the feature's default value, as EMF (#100)", () => {
    const { newLibrary, listOf, recordOn, features } = buildListModel();
    const library = newLibrary();
    const dnames = listOf<string | null>(library, features.dnames);
    const notifications = recordOn(library);

    dnames.add('d');
    dnames.set(0, 'x');
    dnames.add(null);
    dnames.set(1, 'y');

    expect(notifications.map((n) => `${n.eventType} ${n.position} ${n.wasSet}`)).toEqual([
      'ADD 0 false',
      'SET 0 false',
      'ADD 1 true',
      'SET 1 true',
    ]);
  });

  it('reads the default value for wasSet only when a listener receives the SET (#100)', () => {
    const { newLibrary, listOf, recordOn, features } = buildListModel();
    const library = newLibrary();
    const dnames = listOf<string>(library, features.dnames);
    dnames.addAll(['a', 'b']);
    const getDefaultValue = vi.spyOn(features.dnames, 'getDefaultValue');

    dnames.set(0, 'x');
    expect(getDefaultValue).not.toHaveBeenCalled();

    const notifications = recordOn(library);
    dnames.set(1, 'y');
    expect(getDefaultValue).toHaveBeenCalled();
    expect(notifications.map((n) => `${n.eventType} ${n.position} ${n.wasSet}`)).toEqual(['SET 1 true']);
  });

  it('works with a defaultValueLiteral that is not a value of the type (#100)', () => {
    const { newLibrary, listOf, recordOn, features } = buildListModel();
    const library = newLibrary();
    const numbers = listOf<number>(library, features.numbers);
    numbers.add(1);
    const notifications = recordOn(library);

    expect(numbers.set(0, 2)).toBe(1);

    expect(numbers.toArray()).toEqual([2]);
    expect(notifications.map((n) => `${n.eventType} ${n.wasSet}`)).toEqual(['SET true']);
  });

  it('rejects a value of a unique list that is at another index', () => {
    const { newLibrary, listOf, features } = buildListModel();
    const tags = listOf<string>(newLibrary(), features.tags);
    tags.addAll(['a', 'b']);
    expect(() => tags.set(1, 'a')).toThrow("The 'no duplicates' constraint is violated");
    expect(tags.toArray()).toEqual(['a', 'b']);
  });

  it('setting the same value at its own index notifies a touch SET', () => {
    const { newLibrary, listOf, recordOn, features } = buildListModel();
    const library = newLibrary();
    const tags = listOf<string>(library, features.tags);
    tags.addAll(['a', 'b']);
    const notifications = recordOn(library);

    expect(tags.set(1, 'b')).toBe('b');

    expect(tags.toArray()).toEqual(['a', 'b']);
    expect(notifications.map((n) => describeNotification([], n))).toEqual([['SET', 'tags', 'b', 'b', 1]]);
  });

  it('hands over containment: the old element is released, the new one leaves its old container', () => {
    const { newLibrary, newBook, listOf, recordOn, features } = buildListModel();
    const library = newLibrary();
    const otherLibrary = newLibrary();
    const [b1, b2, b3] = [newBook(), newBook(), newBook()];
    const known = [library, otherLibrary, b1, b2, b3];
    listOf<EObject>(library, features.books).addAll([b1, b2]);
    listOf<EObject>(otherLibrary, features.books).add(b3);
    const notifications = recordOn(library);
    const otherNotifications = recordOn(otherLibrary);

    expect(listOf<EObject>(library, features.books).set(0, b3) === b1).toBe(true);

    expect(ids(known, listOf<EObject>(library, features.books))).toEqual([4, 3]);
    expect(b1.eContainer() === undefined).toBe(true);
    expect(b3.eContainer() === library).toBe(true);
    expect(listOf<EObject>(otherLibrary, features.books).size()).toBe(0);
    expect(otherNotifications.map((n) => describeNotification(known, n))).toEqual([
      ['REMOVE', 'books', '#4', undefined, 0],
    ]);
    expect(notifications.map((n) => describeNotification(known, n))).toEqual([['SET', 'books', '#2', '#4', 0]]);
  });

  it('moves the opposite from the old element to the new one', () => {
    const { newBook, newWriter, listOf, features } = buildListModel();
    const writer = newWriter();
    const otherWriter = newWriter();
    const [b1, b2] = [newBook(), newBook()];
    const known = [writer, otherWriter, b1, b2];
    listOf<EObject>(writer, features.works).add(b1);
    listOf<EObject>(otherWriter, features.works).add(b2);

    listOf<EObject>(writer, features.works).set(0, b2);

    expect(ids(known, [b1.eGet(features.author), b2.eGet(features.author)])).toEqual([-1, 0]);
    expect(listOf<EObject>(otherWriter, features.works).size()).toBe(0);
    expect(ids(known, listOf<EObject>(writer, features.works))).toEqual([3]);
  });
});

describe('EList.move() and computed features', () => {
  it('moving eStructuralFeatures updates getEAllStructuralFeatures() and the feature IDs', () => {
    const { bookClass, titleAttr, pageCountAttr } = buildSampleMetamodel();
    const names = () => bookClass.getEAllStructuralFeatures().map((f) => f.getName());
    expect(names()).toEqual(['title', 'pageCount']);

    bookClass.getEStructuralFeatures().move(0, 1);

    expect(names()).toEqual(['pageCount', 'title']);
    expect([bookClass.getFeatureID(pageCountAttr), bookClass.getFeatureID(titleAttr)]).toEqual([0, 1]);
  });
});

describe('BasicEList ADD_MANY and REMOVE_MANY (#102)', () => {
  it('addAll notifies one ADD_MANY and clear one REMOVE_MANY, as EMF', () => {
    const { features, newLibrary, listOf, recordOn } = buildListModel();
    const library = newLibrary();
    const notifications = recordOn(library);
    listOf<string>(library, features.tags).addAll(['p', 'q']);
    listOf<string>(library, features.tags).clear();
    expect(notifications.map((n) => [n.eventType, n.oldValue, n.newValue, n.position])).toEqual([
      ['ADD_MANY', undefined, ['p', 'q'], 0],
      ['REMOVE_MANY', ['p', 'q'], undefined, undefined],
    ]);
  });

  // A spread of a caller-sized array into push() exceeds the engine's argument limit.
  it('addAll and eSet take 200 000 elements', () => {
    const { features, newLibrary, listOf, recordOn } = buildListModel();
    const many = Array.from({ length: 200_000 }, (_, i) => `n${i}`);
    const library = newLibrary();
    const notifications = recordOn(library);
    expect(listOf<string>(library, features.notes).addAll(many)).toBe(true);
    expect(listOf<string>(library, features.notes).size()).toBe(200_000);
    library.eSet(features.notes, many);
    expect(listOf<string>(library, features.notes).size()).toBe(200_000);
    expect(listOf<string>(library, features.notes).get(199_999)).toBe('n199999');
    expect(notifications.map((n) => n.eventType)).toEqual(['ADD_MANY', 'REMOVE_MANY', 'ADD_MANY']);
  });
});

/**
 * The model of the EMF probes of #109, built dynamically:
 *
 *   EClass Library
 *     EReference books   : Book[*], containment, opposite Book.library
 *     EReference shelves : Book[*], containment
 *     EReference favs    : Book[*], opposite Book.favOf (single-valued)
 *     EReference loans   : Book[*]
 *     EAttribute tags    : EString[*] (unique)
 *     EAttribute values  : EDoubleObject[*] (unique)
 *   EClass Book
 *     EAttribute name    : EString
 *     EReference library : Library, opposite Library.books (the container)
 *     EReference favOf   : Library, opposite Library.favs
 */
function buildLargeListModel() {
  const ecore = EcorePackageImpl.eINSTANCE;
  const libraryClass = new EClassImpl();
  libraryClass.setName('Library');
  const bookClass = new EClassImpl();
  bookClass.setName('Book');
  const ref = (owner: EClassImpl, name: string, type: EClassImpl, upper: number, containment = false) => {
    const r = new EReferenceImpl();
    r.setName(name);
    r.setEType(type);
    r.setUpperBound(upper);
    r.setContainment(containment);
    owner.getEStructuralFeatures().add(r);
    return r;
  };
  const attr = (owner: EClassImpl, name: string, type: EDataType, upper: number) => {
    const a = new EAttributeImpl();
    a.setName(name);
    a.setEType(type);
    a.setUpperBound(upper);
    owner.getEStructuralFeatures().add(a);
    return a;
  };
  const books = ref(libraryClass, 'books', bookClass, -1, true);
  const shelves = ref(libraryClass, 'shelves', bookClass, -1, true);
  const favs = ref(libraryClass, 'favs', bookClass, -1);
  const loans = ref(libraryClass, 'loans', bookClass, -1);
  const tags = attr(libraryClass, 'tags', ecore.getEString(), -1);
  const values = attr(libraryClass, 'values', ecore.getEDoubleObject(), -1);
  const name = attr(bookClass, 'name', ecore.getEString(), 1);
  const library = ref(bookClass, 'library', libraryClass, 1);
  const favOf = ref(bookClass, 'favOf', libraryClass, 1);
  books.setEOpposite(library);
  library.setEOpposite(books);
  favs.setEOpposite(favOf);
  favOf.setEOpposite(favs);

  const pkg = new EPackageImpl();
  pkg.setName('large');
  pkg.setNsURI('urn:large');
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  pkg.getEClassifiers().add(libraryClass);
  pkg.getEClassifiers().add(bookClass);

  const newBook = (bookName?: string) => {
    const book = createInstanceOf(bookClass);
    if (bookName !== undefined) book.eSet(name, bookName);
    return book;
  };
  const listOf = <T>(obj: EObject, feature: EStructuralFeature) => obj.eGet(feature) as EList<T>;
  return {
    features: { books, shelves, favs, loans, tags, values, name, library, favOf },
    libraryClass,
    bookClass,
    newLibrary: () => createInstanceOf(libraryClass),
    newBook,
    newBooks: (count: number) => Array.from({ length: count }, () => newBook()),
    listOf,
    names: (items: Iterable<EObject>) => [...items].map((item) => item.eGet(name)),
  };
}

/** A resource that is never loaded or saved. */
function memoryResource(): ResourceImpl {
  const serializer: EObjectSerializer = {
    serialize: async () => new Uint8Array(),
    deserialize: async () => [],
    peekReferencedNsURIs: async () => [],
  };
  return new ResourceImpl(URI.parse('mem:a.bin'), serializer);
}

/** Milliseconds `run` takes. */
function timed(run: () => void): number {
  const start = performance.now();
  run();
  return performance.now() - start;
}

/** The numbers as text, with `-0` told from `0`. */
function numbers(items: Iterable<number>): string[] {
  return [...items].map((value) => (Object.is(value, -0) ? '-0' : String(value)));
}

describe('EList.addAll() of a unique list (#109)', () => {
  it('takes the new elements once each, in their order, with one ADD_MANY, as EMF', () => {
    const { features, newLibrary, newBook, listOf, names } = buildLargeListModel();
    const library = newLibrary();
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(newBook) as [EObject, EObject, EObject, EObject];
    const books = listOf<EObject>(library, features.books);
    books.addAll([a, b]);
    const notifications: Notification[] = [];
    library.onDidChange((n) => notifications.push(n));

    expect(books.addAll([c, a, c, d])).toBe(true);
    expect(names(books)).toEqual(['a', 'b', 'c', 'd']);
    expect(notifications.map((n) => [n.eventType, n.position, names(n.newValue as EObject[])])).toEqual([
      ['ADD_MANY', 2, ['c', 'd']],
    ]);
    expect(books.addAll(books)).toBe(false);
  });

  it('tells 0 from -0 and finds NaN, as EMF', () => {
    const { features, newLibrary, listOf } = buildLargeListModel();
    const values = listOf<number>(newLibrary(), features.values);
    values.add(0);

    values.addAll([-0, 0, NaN, NaN, -0, 1]);
    expect(numbers(values)).toEqual(['0', '-0', 'NaN', '1']);
    values.addAll([NaN, 2]);
    expect(numbers(values)).toEqual(['0', '-0', 'NaN', '1', '2']);
    const zeros = listOf<number>(newLibrary(), features.values);
    zeros.add(-0);
    zeros.addAll([0, -0, 0]);
    expect(numbers(zeros)).toEqual(['-0', '0']);
  });

  it('adds 200 000 new elements to an empty list in well under 5 s', () => {
    const { features, newLibrary, newBooks, listOf } = buildLargeListModel();
    const library = newLibrary();
    const strings = Array.from({ length: 200_000 }, (_, i) => `t${i}`);
    const many = newBooks(200_000);

    expect(timed(() => listOf<string>(library, features.tags).addAll(strings))).toBeLessThan(5000);
    expect(timed(() => listOf<EObject>(library, features.books).addAll(many))).toBeLessThan(5000);
    expect(listOf<string>(library, features.tags).size()).toBe(200_000);
    expect(listOf<EObject>(library, features.books).size()).toBe(200_000);
    expect(many[199_999]!.eContainer()).toBe(library);
  });

  it('adds 1 000 elements to a list of 200 000 in well under 5 s', () => {
    const { features, newLibrary, newBooks, listOf } = buildLargeListModel();
    const library = newLibrary();
    const tags = listOf<string>(library, features.tags);
    const favs = listOf<EObject>(library, features.favs);
    tags.addAll(Array.from({ length: 200_000 }, (_, i) => `t${i}`));
    const many = newBooks(200_000);
    favs.addAll(many);
    const few = newBooks(1000);

    expect(timed(() => tags.addAll(Array.from({ length: 1000 }, (_, i) => `t${i * 300}`)))).toBeLessThan(5000);
    expect(timed(() => favs.addAll([...few, ...many.slice(0, 1000)]))).toBeLessThan(5000);
    expect(tags.size()).toBe(200_000 + 333);
    expect(favs.size()).toBe(201_000);
    expect(favs.get(200_999)).toBe(few[999]);
  });
});

describe('EList.contains() without a search, as EMF (#109)', () => {
  it('builds a containment list and a list with a single-valued opposite of 200 000 with add() in well under 5 s', () => {
    const { features, newLibrary, newBooks, listOf } = buildLargeListModel();
    const library = newLibrary();
    const many = newBooks(200_000);
    const books = listOf<EObject>(library, features.books);
    const favs = listOf<EObject>(library, features.favs);

    expect(
      timed(() => {
        for (const book of many) books.add(book);
      })
    ).toBeLessThan(5000);
    expect(
      timed(() => {
        for (const book of many) favs.add(book);
      })
    ).toBeLessThan(5000);
    expect(books.size()).toBe(200_000);
    expect(favs.size()).toBe(200_000);
    expect(books.add(many[100]!)).toBe(false);
    expect(favs.add(many[100]!)).toBe(false);
    expect(many[100]!.eGet(features.favOf)).toBe(library);
  });

  it('fills a list with a single-valued opposite of 200 000 from the other end in well under 5 s', () => {
    const { features, newLibrary, newBooks, listOf } = buildLargeListModel();
    const library = newLibrary();
    const other = newLibrary();
    const many = newBooks(200_000);
    const favs = listOf<EObject>(library, features.favs);

    expect(
      timed(() => {
        for (const book of many) book.eSet(features.favOf, library);
      })
    ).toBeLessThan(5000);
    expect(favs.size()).toBe(200_000);
    expect(favs.get(199_999)).toBe(many[199_999]);

    // The same value again leaves the list alone; another value moves the book.
    many[7]!.eSet(features.favOf, library);
    expect(favs.size()).toBe(200_000);
    many[7]!.eSet(features.favOf, other);
    many[7]!.eSet(features.favOf, library);
    expect(favs.size()).toBe(200_000);
    expect(favs.get(199_999)).toBe(many[7]);
    expect(listOf<EObject>(other, features.favs).size()).toBe(0);
  });

  it('answers right for lists of up to 4 elements and of more', () => {
    const { features, newLibrary, newBooks, listOf } = buildLargeListModel();
    for (let size = 0; size <= 6; size++) {
      const library = newLibrary();
      const other = newLibrary();
      const held = newBooks(size);
      const outside = newBooks(2);
      for (const feature of [features.books, features.favs, features.loans]) {
        listOf<EObject>(library, feature).addAll(held);
        listOf<EObject>(other, feature).add(outside[0]!);
        for (const book of held) expect(listOf<EObject>(library, feature).contains(book)).toBe(true);
        for (const book of outside) expect(listOf<EObject>(library, feature).contains(book)).toBe(false);
      }
    }
  });

  it('is false for an object of another container, another containment feature or another class', () => {
    const { features, newLibrary, newBooks, listOf } = buildLargeListModel();
    const library = newLibrary();
    const other = newLibrary();
    const books = listOf<EObject>(library, features.books);
    books.addAll(newBooks(6));
    listOf<EObject>(library, features.favs).addAll(newBooks(6));
    const onShelf = newBooks(1)[0]!;
    listOf<EObject>(library, features.shelves).add(onShelf);
    const elsewhere = newBooks(1)[0]!;
    listOf<EObject>(other, features.books).add(elsewhere);

    expect(books.contains(onShelf)).toBe(false);
    expect(books.contains(elsewhere)).toBe(false);
    expect(books.contains(library)).toBe(false);
    expect(listOf<EObject>(library, features.favs).contains(other)).toBe(false);
    expect(listOf<unknown>(library, features.books).contains('a book')).toBe(false);
  });

  it('follows moves between containers, containment features and resources', () => {
    const { features, newLibrary, newBooks, listOf } = buildLargeListModel();
    const first = newLibrary();
    const second = newLibrary();
    const firstBooks = listOf<EObject>(first, features.books);
    const secondBooks = listOf<EObject>(second, features.books);
    const firstShelves = listOf<EObject>(first, features.shelves);
    firstBooks.addAll(newBooks(6));
    secondBooks.addAll(newBooks(6));
    firstShelves.addAll(newBooks(6));
    const book = firstBooks.get(3);
    // What the listeners of `first` see of `book` after each operation: the finished move.
    let seen: boolean[][] = [];
    first.onDidChange(() =>
      seen.push([firstBooks.contains(book), secondBooks.contains(book), firstShelves.contains(book)])
    );
    const expectSeen = (expected: boolean[]) => {
      expect(seen.length).toBeGreaterThan(0);
      for (const entry of seen) expect(entry).toEqual(expected);
      seen = [];
    };

    expect(secondBooks.add(book)).toBe(true);
    expectSeen([false, true, false]);
    expect([firstBooks.size(), secondBooks.size()]).toEqual([5, 7]);

    // Through the container reference: the books list is the other end.
    book.eSet(features.library, first);
    expectSeen([true, false, false]);
    expect([firstBooks.size(), secondBooks.size()]).toEqual([6, 6]);
    expect(firstBooks.get(5)).toBe(book);

    expect(firstShelves.add(book)).toBe(true);
    expectSeen([false, false, true]);
    expect(firstBooks.add(book)).toBe(true);
    expectSeen([true, false, false]);

    const resource = memoryResource();
    resource.getContents().add(book);
    expectSeen([false, false, false]);
    expect(firstBooks.size()).toBe(5);
    expect(firstBooks.add(book)).toBe(true);
    expectSeen([true, false, false]);
    expect(resource.getContents().contains(book)).toBe(false);
  });

  it('stays right after remove(), set(), move(), clear() and eSet()', () => {
    const { features, newLibrary, newBooks, listOf } = buildLargeListModel();
    const library = newLibrary();
    for (const feature of [features.books, features.favs]) {
      const list = listOf<EObject>(library, feature);
      const held = newBooks(8);
      list.addAll(held);

      expect(list.remove(held[0]!)).toBe(true);
      expect(list.contains(held[0]!)).toBe(false);
      list.removeAt(0);
      expect(list.contains(held[1]!)).toBe(false);

      const replacement = newBooks(1)[0]!;
      expect(list.set(0, replacement)).toBe(held[2]);
      expect(list.contains(held[2]!)).toBe(false);
      expect(list.contains(replacement)).toBe(true);
      expect(list.add(held[2]!)).toBe(true);

      list.move(0, 5);
      expect(list.contains(replacement)).toBe(true);
      expect(list.add(replacement)).toBe(false);

      list.removeAll([held[3]!, held[4]!]);
      expect(list.contains(held[3]!)).toBe(false);
      expect(list.contains(held[5]!)).toBe(true);

      const kept = list.toArray();
      list.clear();
      for (const book of kept) expect(list.contains(book)).toBe(false);
      expect(list.addAll(kept)).toBe(true);
      expect(list.size()).toBe(kept.length);

      library.eSet(feature, held);
      for (const book of held) expect(list.contains(book)).toBe(true);
      expect(list.size()).toBe(8);
    }
  });

  it('adds the element on the other end of a single-valued opposite or a container reference', () => {
    const { features, newLibrary, newBooks, listOf } = buildLargeListModel();
    const library = newLibrary();
    const favs = listOf<EObject>(library, features.favs);
    const books = listOf<EObject>(library, features.books);
    favs.addAll(newBooks(6));
    books.addAll(newBooks(6));
    const [fav, child] = newBooks(2) as [EObject, EObject];

    fav.eSet(features.favOf, library);
    child.eSet(features.library, library);

    expect([favs.size(), favs.contains(fav), books.size(), books.contains(child)]).toEqual([7, true, 7, true]);
    expect(favs.get(6)).toBe(fav);
    expect(books.get(6)).toBe(child);
    fav.eSet(features.favOf, library);
    child.eSet(features.library, library);
    expect([favs.size(), books.size()]).toEqual([7, 7]);

    fav.eSet(features.favOf, undefined);
    child.eSet(features.library, undefined);
    expect([favs.size(), favs.contains(fav), books.size(), books.contains(child)]).toEqual([6, false, 6, false]);
  });

  it('adds 1 element with addAll() as add() does', () => {
    const { features, newLibrary, newBooks, listOf } = buildLargeListModel();
    const books = listOf<EObject>(newLibrary(), features.books);
    books.addAll(newBooks(6));
    expect(books.addAll([books.get(2)])).toBe(false);
    expect(books.addAll(newBooks(1))).toBe(true);
    expect(books.size()).toBe(7);
  });

  it('searches for a proxy and for an element whose opposite is a proxy', () => {
    const { features, libraryClass, bookClass, newLibrary, newBooks, listOf } = buildLargeListModel();
    const library = newLibrary();
    const books = listOf<EObject>(library, features.books) as BasicEList<EObject>;
    const favs = listOf<EObject>(library, features.favs) as BasicEList<EObject>;
    books.addAll(newBooks(6));
    favs.addAll(newBooks(6));
    // As a list may hold a proxy without its container or opposite set.
    const proxy = createProxy(bookClass, URI.parse('mem:other#b'));
    books.basicAdd(proxy);
    favs.basicAdd(proxy);
    expect(books.contains(proxy)).toBe(true);
    expect(favs.contains(proxy)).toBe(true);

    const book = favs.get(2);
    (book as EObjectImpl).eBasicSetValue(features.favOf, createProxy(libraryClass, URI.parse('mem:other#l')));
    expect(favs.contains(book)).toBe(true);
  });

  it('adds an element twice from the other end when its opposite was out of step, as EMF', () => {
    const { features, libraryClass, newLibrary, newBook, listOf } = buildLargeListModel();
    const library = newLibrary();
    const favs = listOf<EObject>(library, features.favs) as BasicEList<EObject>;
    const book = newBook('b');
    // As ResourceSet.resolveAll leaves it: the list holds the book, whose own side is still a proxy.
    (book as EObjectImpl).eBasicSetValue(features.favOf, createProxy(libraryClass, URI.parse('mem:other#l')));
    favs.basicAdd(book);
    // EMF's basicAdd does not check either (EMF probe S5: [b, b]).
    book.eSet(features.favOf, library);
    expect([...favs]).toEqual([book, book]);
  });
});
