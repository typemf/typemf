import { describe, expect, it } from 'vitest';
import {
  createInstanceOf,
  DynamicEFactoryImpl,
  EAttributeImpl,
  EClassImpl,
  EcorePackageImpl,
  EList,
  EObject,
  EPackageImpl,
  EReferenceImpl,
  EStructuralFeature,
  TreeIterator,
} from '../../index.js';

/**
 * The model of the EMF probes of #109 (`Probe109`), built dynamically:
 *
 *   EClass Library
 *     EReference books   : Book[*], containment
 *     EReference shelves : Book[*], containment
 *   EClass Book
 *     EAttribute name    : EString
 *     EReference sub     : Book, containment
 *     EReference subs    : Book[*], containment
 */
function buildContentsModel() {
  const ecore = EcorePackageImpl.eINSTANCE;
  const libraryClass = new EClassImpl();
  libraryClass.setName('Library');
  const bookClass = new EClassImpl();
  bookClass.setName('Book');
  const ref = (owner: EClassImpl, name: string, upper: number) => {
    const r = new EReferenceImpl();
    r.setName(name);
    r.setEType(bookClass);
    r.setUpperBound(upper);
    r.setContainment(true);
    owner.getEStructuralFeatures().add(r);
    return r;
  };
  const books = ref(libraryClass, 'books', -1);
  const shelves = ref(libraryClass, 'shelves', -1);
  const name = new EAttributeImpl();
  name.setName('name');
  name.setEType(ecore.getEString());
  bookClass.getEStructuralFeatures().add(name);
  const sub = ref(bookClass, 'sub', 1);
  const subs = ref(bookClass, 'subs', -1);

  const pkg = new EPackageImpl();
  pkg.setName('contents');
  pkg.setNsURI('urn:contents');
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  pkg.getEClassifiers().add(libraryClass);
  pkg.getEClassifiers().add(bookClass);

  const newBook = (bookName?: string) => {
    const book = createInstanceOf(bookClass);
    if (bookName !== undefined) book.eSet(name, bookName);
    return book;
  };
  const listOf = (obj: EObject, feature: EStructuralFeature) => obj.eGet(feature) as EList<EObject>;
  return {
    features: { books, shelves, sub, subs },
    newLibrary: () => createInstanceOf(libraryClass),
    newBook,
    listOf,
    names: (items: Iterable<EObject>) => [...items].map((item) => item.eGet(name)),
  };
}

/**
 * The tree of `Probe109` #4: a library with the books b1 (with subs b11, b12) and b2 (with sub
 * b21), and the shelf s1.
 */
function buildProbeTree() {
  const model = buildContentsModel();
  const { features, newLibrary, newBook, listOf } = model;
  const library = newLibrary();
  const b1 = newBook('b1');
  const b2 = newBook('b2');
  listOf(b1, features.subs).addAll([newBook('b11'), newBook('b12')]);
  b2.eSet(features.sub, newBook('b21'));
  listOf(library, features.books).addAll([b1, b2]);
  listOf(library, features.shelves).add(newBook('s1'));
  return { ...model, library, b1, b2 };
}

/** Calls `next()` `count` times and returns what it gave. */
function take(iterator: TreeIterator<EObject>, count: number): EObject[] {
  const result: EObject[] = [];
  for (let i = 0; i < count; i++) {
    const step = iterator.next();
    if (step.done) break;
    result.push(step.value);
  }
  return result;
}

describe('EObject.eContents() and eAllContents() of large models (#109)', () => {
  it('eContents() and eAllContents() take 200 000 children', () => {
    const { features, newLibrary, newBook, listOf } = buildContentsModel();
    const library = newLibrary();
    listOf(library, features.books).addAll(Array.from({ length: 200_000 }, () => newBook()));
    listOf(library, features.shelves).add(newBook());

    const contents = library.eContents();
    expect(contents.size()).toBe(200_001);
    expect(contents.get(200_000)).toBe(listOf(library, features.shelves).get(0));
    let count = 0;
    for (const _ of library.eAllContents()) count++;
    expect(count).toBe(200_001);
  });

  it('eAllContents() walks a chain 50 000 deep', () => {
    const { features, newBook } = buildContentsModel();
    const root = newBook();
    let current = root;
    for (let i = 0; i < 50_000; i++) {
      const child = newBook();
      current.eSet(features.sub, child);
      current = child;
    }
    const all = [...root.eAllContents()];
    expect(all).toHaveLength(50_000);
    expect(all[49_999]).toBe(current);
  });
});

describe('EObject.eAllContents() as a TreeIterator, as EMF (#109)', () => {
  it('walks in pre-order without the object itself', () => {
    const { library, names } = buildProbeTree();
    expect(names(library.eAllContents())).toEqual(['b1', 'b11', 'b12', 'b2', 'b21', 's1']);
  });

  it('follows the iterator protocol', () => {
    const { library, newBook } = buildProbeTree();
    const iterator = library.eAllContents();
    expect(iterator[Symbol.iterator]()).toBe(iterator);
    expect(Array.from(iterator)).toHaveLength(6);
    expect(iterator.next()).toEqual({ done: true, value: undefined });
    expect([...newBook('leaf').eAllContents()]).toEqual([]);
  });

  it('prune() skips the children of the object next() returned last', () => {
    const { library, names } = buildProbeTree();
    const iterator = library.eAllContents();
    const got = take(iterator, 1);
    iterator.prune();
    expect(names([...got, ...iterator])).toEqual(['b1', 'b2', 'b21', 's1']);

    const atB2 = library.eAllContents();
    const before = take(atB2, 4);
    atB2.prune();
    expect(names([...before, ...atB2])).toEqual(['b1', 'b11', 'b12', 'b2', 's1']);
  });

  it('prune() does nothing before the first next(), a second time, after a leaf or the last leaf of a subtree', () => {
    const { library, names } = buildProbeTree();
    const all = ['b1', 'b11', 'b12', 'b2', 'b21', 's1'];

    const fresh = library.eAllContents();
    fresh.prune();
    expect(names(fresh)).toEqual(all);

    const twice = library.eAllContents();
    const first = take(twice, 1);
    twice.prune();
    twice.prune();
    expect(names([...first, ...twice])).toEqual(['b1', 'b2', 'b21', 's1']);

    const afterLeaf = library.eAllContents();
    const leaf = take(afterLeaf, 2);
    afterLeaf.prune();
    expect(names([...leaf, ...afterLeaf])).toEqual(all);

    const afterLastLeaf = library.eAllContents();
    const lastLeaf = take(afterLastLeaf, 3);
    afterLastLeaf.prune();
    expect(names([...lastLeaf, ...afterLastLeaf])).toEqual(all);
  });

  it('reads nothing before the first next()', () => {
    const { features, newLibrary, newBook, listOf, names } = buildContentsModel();
    const library = newLibrary();
    const iterator = library.eAllContents();
    listOf(library, features.books).add(newBook('late'));
    expect(names(iterator)).toEqual(['late']);
  });
});

describe('EObject.eAllContents() during changes, as EMF (#109)', () => {
  it('sees a child added to an object not returned yet', () => {
    const { library, b2, features, newBook, listOf, names } = buildProbeTree();
    const iterator = library.eAllContents();
    const got = take(iterator, 1);
    listOf(b2, features.subs).add(newBook('b22x'));
    expect(names([...got, ...iterator])).toEqual(['b1', 'b11', 'b12', 'b2', 'b21', 'b22x', 's1']);
  });

  it('does not see a child added to the list being walked', () => {
    const { library, b1, features, newBook, listOf, names } = buildProbeTree();
    const iterator = library.eAllContents();
    const got = take(iterator, 1);
    listOf(b1, features.subs).add(newBook('b13x'));
    expect(names([...got, ...iterator])).toEqual(['b1', 'b11', 'b12', 'b2', 'b21', 's1']);
  });

  it("does not see a child added to the root's list being walked", () => {
    const { library, features, newBook, listOf, names } = buildProbeTree();
    const iterator = library.eAllContents();
    const got = take(iterator, 1);
    listOf(library, features.books).add(newBook('b3x'));
    expect(names([...got, ...iterator])).toEqual(['b1', 'b11', 'b12', 'b2', 'b21', 's1']);
  });

  it('sees a child added to a later feature of an object already returned', () => {
    const { library, features, newBook, listOf, names } = buildProbeTree();
    const iterator = library.eAllContents();
    const got = take(iterator, 1);
    listOf(library, features.shelves).add(newBook('s2x'));
    expect(names([...got, ...iterator])).toEqual(['b1', 'b11', 'b12', 'b2', 'b21', 's1', 's2x']);
  });

  it('does not see a child set in an earlier feature of an object already returned', () => {
    const { library, b1, features, newBook, names } = buildProbeTree();
    const iterator = library.eAllContents();
    const got = take(iterator, 1);
    b1.eSet(features.sub, newBook('b1subx'));
    expect(names([...got, ...iterator])).toEqual(['b1', 'b11', 'b12', 'b2', 'b21', 's1']);
  });

  it('skips or throws when the object just returned is removed, as EMF: copy the walk first', () => {
    const { features, newLibrary, newBook, listOf, names } = buildContentsModel();
    const library = newLibrary();
    const books = listOf(library, features.books);
    books.addAll(['b1', 'b2', 'b3', 'b4'].map(newBook));
    const iterator = library.eAllContents();
    const got = take(iterator, 1);
    books.remove(got[0]!);
    // The walk read b2 ahead and fixed the list's size at 4; the list now holds 3, so a later read
    // throws and b3 and b4 are never returned (EMF: IndexOutOfBoundsException, probes S3b, S3f).
    got.push(...take(iterator, 1));
    expect(names(got)).toEqual(['b1', 'b2']);
    expect(() => iterator.next()).toThrow(RangeError);

    // Removing during a walk of a copy works.
    for (const book of [...library.eAllContents()]) books.remove(book);
    expect(books.size()).toBe(0);
  });

  it('still returns the next element of the list being walked after it was removed', () => {
    const { library, b2, features, listOf, names } = buildProbeTree();
    const iterator = library.eAllContents();
    const got = take(iterator, 1);
    expect(listOf(library, features.books).remove(b2)).toBe(true);
    expect(names(listOf(library, features.books))).toEqual(['b1']);
    expect(names([...got, ...iterator])).toEqual(['b1', 'b11', 'b12', 'b2', 'b21', 's1']);
  });
});
