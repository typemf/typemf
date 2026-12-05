import { describe, expect, it } from 'vitest';
import {
  createInstanceOf,
  DynamicEFactoryImpl,
  EAnnotationImpl,
  EAttributeImpl,
  EClass,
  EClassImpl,
  EcorePackageImpl,
  EDataType,
  EEnumLiteralImpl,
  EGenericTypeImpl,
  EList,
  EObject,
  EObjectImpl,
  EObjectSerializer,
  EPackageImpl,
  EReferenceImpl,
  Notification,
  ResourceImpl,
  URI,
  UnmodifiableEList,
} from '../../index.js';
import { runInNotificationChain } from '../impl/NotificationChain.js';

/** A resource that is never loaded or saved. */
function memoryResource(): ResourceImpl {
  const serializer: EObjectSerializer = {
    serialize: async () => new Uint8Array(),
    deserialize: async () => [],
    peekReferencedNsURIs: async () => [],
  };
  return new ResourceImpl(URI.parse('mem:a.bin'), serializer);
}

/**
 * The metamodel of the EMF probes (`ChainProbe`, `ManyProbe`, `MergeProbe` of #102), built
 * dynamically:
 *
 *   Library: books Book[*] containment, tags EString[*], notes EString[*] (unique=false),
 *            featured Book containment, shelves Shelf[*] containment <-> Shelf.library
 *   Shelf:   library Library
 *   Book:    authors Writer[*] <-> Writer.writes, mainAuthor Writer <-> Writer.main,
 *            cover Cover <-> Cover.book, reviewer Writer, editor Writer (unsettable),
 *            label EString (default 'none'), code EString (unsettable), count EInt
 *   Writer:  writes Book[*], main Book[*]
 *   Cover:   book Book
 */
function buildProbeModel() {
  const ecore = EcorePackageImpl.eINSTANCE;
  const pkg = new EPackageImpl();
  pkg.setName('lib');
  pkg.setNsURI('http://example.org/lib');
  const nextId = new Map<EClassImpl, number>();
  const cls = (name: string) => {
    const c = new EClassImpl();
    c.setName(name);
    pkg.getEClassifiers().add(c);
    c.setEPackage(pkg);
    return c;
  };
  const own = <F extends EAttributeImpl | EReferenceImpl>(owner: EClassImpl, feature: F, name: string): F => {
    feature.setName(name);
    const id = nextId.get(owner) ?? 0;
    nextId.set(owner, id + 1);
    feature.setFeatureID(id);
    feature.setEContainingClass(owner);
    owner.getEStructuralFeatures().add(feature);
    return feature;
  };
  const attr = (owner: EClassImpl, name: string, type: EDataType, many = false) => {
    const a = new EAttributeImpl();
    a.setEType(type);
    if (many) a.setUpperBound(-1);
    return own(owner, a, name);
  };
  const ref = (owner: EClassImpl, name: string, type: EClass, many = false, containment = false) => {
    const r = new EReferenceImpl();
    r.setEType(type);
    if (many) r.setUpperBound(-1);
    r.setContainment(containment);
    return own(owner, r, name);
  };
  const opposites = (a: EReferenceImpl, b: EReferenceImpl) => {
    a.setEOpposite(b);
    b.setEOpposite(a);
  };

  const library = cls('Library');
  const shelf = cls('Shelf');
  const book = cls('Book');
  const writer = cls('Writer');
  const cover = cls('Cover');

  ref(library, 'books', book, true, true);
  attr(library, 'tags', ecore.getEString(), true);
  attr(library, 'notes', ecore.getEString(), true).setUnique(false);
  ref(library, 'featured', book, false, true);
  const shelves = ref(library, 'shelves', shelf, true, true);
  opposites(shelves, ref(shelf, 'library', library));
  const authors = ref(book, 'authors', writer, true);
  const mainAuthor = ref(book, 'mainAuthor', writer);
  const bookCover = ref(book, 'cover', cover);
  ref(book, 'reviewer', writer);
  ref(book, 'editor', writer).setUnsettable(true);
  attr(book, 'label', ecore.getEString()).setDefaultValueLiteral('none');
  attr(book, 'code', ecore.getEString()).setUnsettable(true);
  attr(book, 'count', ecore.getEInt());
  opposites(authors, ref(writer, 'writes', book, true));
  opposites(mainAuthor, ref(writer, 'main', book, true));
  opposites(bookCover, ref(cover, 'book', book));
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());

  const names = new Map<unknown, string>();
  const log: string[] = [];
  let recording = false;
  const name = (value: unknown): string => {
    if (value === undefined || value === null) return 'null';
    if (Array.isArray(value)) return `[${value.map(name).join(', ')}]`;
    if (names.has(value)) return names.get(value)!;
    if (typeof value === 'object' && 'toArray' in value) return name((value as EList<unknown>).toArray());
    return String(value);
  };
  const describeNotification = (n: Notification) =>
    `${name(n.notifier)}: ${n.eventType} ${n.feature?.getName()} old=${name(n.oldValue)} new=${name(n.newValue)} ` +
    `pos=${n.position ?? -1} wasSet=${n.wasSet}`;
  const mk = (eClass: EClassImpl, objectName: string, listen = true): EObject => {
    const obj = createInstanceOf(eClass);
    names.set(obj, objectName);
    if (listen) {
      obj.onDidChange((n) => {
        if (recording) log.push(describeNotification(n));
      });
    }
    return obj;
  };
  /** The notifications `change` causes, in the probes' format. */
  const record = (change: () => void): string[] => {
    log.length = 0;
    recording = true;
    try {
      change();
    } finally {
      recording = false;
    }
    return [...log];
  };
  const f = (obj: EObject, featureName: string) => obj.eClass().getEStructuralFeature(featureName)!;
  const l = <T = EObject>(obj: EObject, featureName: string) => obj.eGet(f(obj, featureName)) as EList<T>;
  return {
    Library: (n: string) => mk(library, n),
    Shelf: (n: string) => mk(shelf, n),
    Book: (n: string) => mk(book, n),
    Writer: (n: string, listen = true) => mk(writer, n, listen),
    Cover: (n: string) => mk(cover, n),
    f,
    l,
    name,
    record,
  };
}

describe('ADD_MANY and REMOVE_MANY (#102)', () => {
  it('addAll on a unique attribute: one ADD_MANY of the elements not yet there, as EMF', () => {
    const m = buildProbeModel();
    const lib = m.Library('Library');
    const tags = m.l<string>(lib, 'tags');
    expect(m.record(() => expect(tags.addAll([])).toBe(false))).toEqual([]);
    expect(m.record(() => tags.addAll(['p', 'q']))).toEqual([
      'Library: ADD_MANY tags old=null new=[p, q] pos=0 wasSet=false',
    ]);
    expect(m.record(() => tags.addAll(['r', 'r', 'p', 's']))).toEqual([
      'Library: ADD_MANY tags old=null new=[r, s] pos=2 wasSet=true',
    ]);
    expect(m.record(() => tags.addAll(['p', 't']))).toEqual(['Library: ADD tags old=null new=t pos=4 wasSet=true']);
    expect(m.record(() => expect(tags.addAll(['p'])).toBe(false))).toEqual([]);
  });

  it('addAll on a non-unique attribute passes the caller’s array or EList as newValue, as EMF', () => {
    const m = buildProbeModel();
    const lib = m.Library('Library');
    const notes = m.l<string>(lib, 'notes');
    const received: Notification[] = [];
    lib.onDidChange((n) => received.push(n));
    const given = ['a', 'a', 'b'];
    notes.addAll(given);
    expect(notes.toArray()).toEqual(['a', 'a', 'b']);
    expect(received[0]!.eventType).toBe('ADD_MANY');
    expect(received[0]!.newValue).toBe(given);
  });

  it('addAll of a list to itself doubles a non-unique list (B2), reporting the list itself', () => {
    const m = buildProbeModel();
    const lib = m.Library('Library');
    const notes = m.l<string>(lib, 'notes');
    notes.addAll(['a', 'b']);
    const received: Notification[] = [];
    lib.onDidChange((n) => received.push(n));
    expect(notes.addAll(notes)).toBe(true);
    expect(notes.toArray()).toEqual(['a', 'b', 'a', 'b']);
    expect(received).toHaveLength(1);
    expect(received[0]!.eventType).toBe('ADD_MANY');
    expect(received[0]!.newValue).toBe(notes);
    expect(received[0]!.position).toBe(2);
  });

  it('addAll passes a copy as newValue for a Set and a generator on a non-unique list (Q-102-13)', () => {
    const m = buildProbeModel();
    const lib = m.Library('Library');
    const notes = m.l<string>(lib, 'notes');
    const received: Notification[] = [];
    lib.onDidChange((n) => received.push(n));
    const set = new Set(['a', 'b']);
    notes.addAll(set);
    function* generate() {
      yield 'c';
      yield 'd';
    }
    notes.addAll(generate());
    expect(notes.toArray()).toEqual(['a', 'b', 'c', 'd']);
    expect(received[0]!.newValue).not.toBe(set);
    expect(received[0]!.newValue).toEqual(['a', 'b']);
    expect(received[1]!.newValue).toEqual(['c', 'd']);
  });

  it('addAll on a unique list passes a new array of the added elements, not the argument', () => {
    const m = buildProbeModel();
    const lib = m.Library('Library');
    const tags = m.l<string>(lib, 'tags');
    const received: Notification[] = [];
    lib.onDidChange((n) => received.push(n));
    const given = ['a', 'b'];
    tags.addAll(given);
    expect(received[0]!.newValue).not.toBe(given);
    expect(received[0]!.newValue).toEqual(['a', 'b']);
  });

  it('addAll of another container’s live list moves every element (B1), as EMF', () => {
    const m = buildProbeModel();
    const s = m.Library('S');
    const d = m.Library('D');
    const books = ['b1', 'b2', 'b3', 'b4'].map((n) => m.Book(n));
    m.l(s, 'books').addAll(books);
    expect(m.record(() => m.l(d, 'books').addAll(m.l(s, 'books')))).toEqual([
      'S: REMOVE_MANY books old=[b1, b2, b3, b4] new=[0, 1, 2, 3] pos=0 wasSet=true',
      'D: ADD_MANY books old=null new=[b1, b2, b3, b4] pos=0 wasSet=false',
    ]);
    expect(m.name(m.l(s, 'books'))).toBe('[]');
    expect(m.name(m.l(d, 'books'))).toBe('[b1, b2, b3, b4]');
  });

  it('addAll of a containment list with a container opposite (S19), as EMF', () => {
    const m = buildProbeModel();
    const l1 = m.Library('L1');
    const l2 = m.Library('L2');
    m.l(l1, 'shelves').addAll([m.Shelf('s1'), m.Shelf('s2')]);
    expect(m.record(() => m.l(l2, 'shelves').addAll(m.l(l1, 'shelves')))).toEqual([
      'L1: REMOVE_MANY shelves old=[s1, s2] new=[0, 1] pos=0 wasSet=true',
      's1: SET library old=L1 new=L2 pos=-1 wasSet=true',
      's2: SET library old=L1 new=L2 pos=-1 wasSet=true',
      'L2: ADD_MANY shelves old=null new=[s1, s2] pos=0 wasSet=false',
    ]);
  });

  it('addAll of a many-to-many list: the other ends first, then ADD_MANY', () => {
    const m = buildProbeModel();
    const w1 = m.Writer('w1');
    const w2 = m.Writer('w2');
    const c1 = m.Book('c1');
    const c2 = m.Book('c2');
    expect(m.record(() => m.l(w1, 'writes').addAll([c1, c2]))).toEqual([
      'c1: ADD authors old=null new=w1 pos=0 wasSet=false',
      'c2: ADD authors old=null new=w1 pos=0 wasSet=false',
      'w1: ADD_MANY writes old=null new=[c1, c2] pos=0 wasSet=false',
    ]);
    expect(m.record(() => m.l(w2, 'writes').addAll([c1, c2]))).toEqual([
      'c1: ADD authors old=null new=w2 pos=1 wasSet=true',
      'c2: ADD authors old=null new=w2 pos=1 wasSet=true',
      'w2: ADD_MANY writes old=null new=[c1, c2] pos=0 wasSet=false',
    ]);
  });

  it('merges the removals from another owner into one REMOVE_MANY (S20, M1, M2), as EMF', () => {
    const m = buildProbeModel();
    const w1 = m.Writer('w1');
    const w2 = m.Writer('w2');
    const [c1, c2, c3, c4, c5] = ['c1', 'c2', 'c3', 'c4', 'c5'].map((n) => m.Book(n)) as [
      EObject,
      EObject,
      EObject,
      EObject,
      EObject,
    ];
    m.l(w1, 'main').addAll([c1, c2, c3]);
    expect(m.record(() => m.l(w2, 'main').addAll([c3, c1]))).toEqual([
      'w1: REMOVE_MANY main old=[c1, c3] new=[0, 2] pos=0 wasSet=true',
      'c3: SET mainAuthor old=w1 new=w2 pos=-1 wasSet=true',
      'c1: SET mainAuthor old=w1 new=w2 pos=-1 wasSet=true',
      'w2: ADD_MANY main old=null new=[c3, c1] pos=0 wasSet=false',
    ]);

    // M1: the merged REMOVE_MANY keeps the position of the earlier entry (Q-102-11 a).
    const w3 = m.Writer('w3');
    const w4 = m.Writer('w4');
    m.l(w3, 'main').addAll([c1, c2, c3, c4]);
    expect(m.record(() => m.l(w4, 'main').addAll([c4, c2, c1]))).toEqual([
      'w3: REMOVE_MANY main old=[c1, c2, c4] new=[0, 1, 3] pos=1 wasSet=true',
      'c4: SET mainAuthor old=w3 new=w4 pos=-1 wasSet=true',
      'c2: SET mainAuthor old=w3 new=w4 pos=-1 wasSet=true',
      'c1: SET mainAuthor old=w3 new=w4 pos=-1 wasSet=true',
      'w4: ADD_MANY main old=null new=[c4, c2, c1] pos=0 wasSet=false',
    ]);

    // M2: each earlier position is compared with the position shifted so far.
    const w5 = m.Writer('w5');
    const w6 = m.Writer('w6');
    m.l(w5, 'main').addAll([c1, c2, c3, c4, c5]);
    expect(m.record(() => m.l(w6, 'main').addAll([c1, c3, c4]))).toEqual([
      'w5: REMOVE_MANY main old=[c1, c3, c4] new=[0, 2, 3] pos=0 wasSet=true',
      'c1: SET mainAuthor old=w5 new=w6 pos=-1 wasSet=true',
      'c3: SET mainAuthor old=w5 new=w6 pos=-1 wasSet=true',
      'c4: SET mainAuthor old=w5 new=w6 pos=-1 wasSet=true',
      'w6: ADD_MANY main old=null new=[c1, c3, c4] pos=0 wasSet=false',
    ]);
  });

  it('an owner without listeners makes no ADD_MANY; the others still get theirs (M3)', () => {
    const m = buildProbeModel();
    const w1 = m.Writer('w1');
    const c1 = m.Book('c1');
    const c2 = m.Book('c2');
    m.l(w1, 'main').addAll([c1, c2]);
    const w2 = m.Writer('w2', false);
    expect(m.record(() => m.l(w2, 'main').addAll([c1, c2]))).toEqual([
      'w1: REMOVE_MANY main old=[c1, c2] new=[0, 1] pos=0 wasSet=true',
      'c1: SET mainAuthor old=w1 new=w2 pos=-1 wasSet=true',
      'c2: SET mainAuthor old=w1 new=w2 pos=-1 wasSet=true',
    ]);
  });

  it('clear: REMOVE_MANY for two or more, REMOVE for one, an empty REMOVE_MANY for none', () => {
    const m = buildProbeModel();
    const lib = m.Library('Library');
    const tags = m.l<string>(lib, 'tags');
    tags.addAll(['p', 'r']);
    expect(m.record(() => tags.clear())).toEqual(['Library: REMOVE_MANY tags old=[p, r] new=null pos=-1 wasSet=true']);
    expect(m.record(() => tags.clear())).toEqual(['Library: REMOVE_MANY tags old=[] new=null pos=-1 wasSet=false']);
    expect(m.record(() => (tags.add('a'), tags.clear()))).toEqual([
      'Library: ADD tags old=null new=a pos=0 wasSet=false',
      'Library: REMOVE tags old=a new=null pos=0 wasSet=true',
    ]);
  });

  it('clear of a containment list with a container opposite (S18): the children first', () => {
    const m = buildProbeModel();
    const lib = m.Library('L');
    m.l(lib, 'shelves').addAll([m.Shelf('s1'), m.Shelf('s2')]);
    expect(m.record(() => m.l(lib, 'shelves').clear())).toEqual([
      's1: SET library old=L new=null pos=-1 wasSet=true',
      's2: SET library old=L new=null pos=-1 wasSet=true',
      'L: REMOVE_MANY shelves old=[s1, s2] new=null pos=-1 wasSet=true',
    ]);
  });

  it('removeAll: REMOVE_MANY with the former positions, as EMF', () => {
    const m = buildProbeModel();
    const lib = m.Library('Library');
    const tags = m.l<string>(lib, 'tags');
    tags.addAll(['a', 'b', 'c', 'd']);
    expect(m.record(() => expect(tags.removeAll(['d', 'b', 'zz'])).toBe(true))).toEqual([
      'Library: REMOVE_MANY tags old=[b, d] new=[1, 3] pos=1 wasSet=true',
    ]);
    expect(m.record(() => tags.removeAll(['c']))).toEqual(['Library: REMOVE tags old=c new=null pos=1 wasSet=true']);
    expect(m.record(() => expect(tags.removeAll(['zz'])).toBe(false))).toEqual([]);
    tags.addAll(['p', 'q']);
    expect(m.record(() => tags.removeAll(tags))).toEqual([
      'Library: REMOVE_MANY tags old=[a, p, q] new=[0, 1, 2] pos=0 wasSet=true',
    ]);
    expect(tags.size()).toBe(0);
  });

  it('removeAll removes every occurrence, in a non-unique list and a unique one with a duplicate', () => {
    const m = buildProbeModel();
    const lib = m.Library('Library');
    const notes = m.l<string>(lib, 'notes');
    notes.addAll(['a', 'a', 'b']);
    expect(m.record(() => notes.removeAll(['a']))).toEqual([
      'Library: REMOVE_MANY notes old=[a, a] new=[0, 1] pos=0 wasSet=true',
    ]);
    const tags = m.l<string>(lib, 'tags');
    tags.add('a');
    tags.addUnique('a');
    tags.add('b');
    tags.removeAll(['a']);
    expect(tags.toArray()).toEqual(['b']);
  });

  it('removeAll updates the other ends in list order (M5)', () => {
    const m = buildProbeModel();
    const lib = m.Library('L');
    const [s1, s2, s3] = [m.Shelf('s1'), m.Shelf('s2'), m.Shelf('s3')];
    m.l(lib, 'shelves').addAll([s1, s2, s3]);
    expect(m.record(() => m.l(lib, 'shelves').removeAll([s3, s1]))).toEqual([
      's1: SET library old=L new=null pos=-1 wasSet=true',
      's3: SET library old=L new=null pos=-1 wasSet=true',
      'L: REMOVE_MANY shelves old=[s1, s3] new=[0, 2] pos=0 wasSet=true',
    ]);
  });

  it('an unmodifiable list rejects removeAll', () => {
    expect(() => new UnmodifiableEList(['a']).removeAll(['a'])).toThrow();
  });
});

describe('many-valued eSet and eUnset (#102)', () => {
  it('eSet is clear() then addAll(): REMOVE_MANY, then ADD_MANY (S17), as EMF', () => {
    const m = buildProbeModel();
    const lib = m.Library('Library');
    expect(m.record(() => lib.eSet(m.f(lib, 'tags'), ['m', 'n']))).toEqual([
      'Library: REMOVE_MANY tags old=[] new=null pos=-1 wasSet=false',
      'Library: ADD_MANY tags old=null new=[m, n] pos=0 wasSet=false',
    ]);
    expect(m.record(() => lib.eSet(m.f(lib, 'tags'), ['n', 'o']))).toEqual([
      'Library: REMOVE_MANY tags old=[m, n] new=null pos=-1 wasSet=true',
      'Library: ADD_MANY tags old=null new=[n, o] pos=0 wasSet=false',
    ]);
    expect(m.record(() => lib.eUnset(m.f(lib, 'tags')))).toEqual([
      'Library: REMOVE_MANY tags old=[n, o] new=null pos=-1 wasSet=true',
    ]);

    const w = m.Writer('w');
    const w2 = m.Writer('w2');
    const c1 = m.Book('c1');
    const c2 = m.Book('c2');
    m.l(c1, 'authors').add(w2);
    m.l(w, 'writes').addAll([c1, c2]);
    expect(m.record(() => w.eSet(m.f(w, 'writes'), [c2]))).toEqual([
      'c1: REMOVE authors old=w new=null pos=1 wasSet=true',
      'c2: REMOVE authors old=w new=null pos=0 wasSet=true',
      'w: REMOVE_MANY writes old=[c1, c2] new=null pos=-1 wasSet=true',
      'c2: ADD authors old=null new=w pos=0 wasSet=false',
      'w: ADD writes old=null new=c2 pos=0 wasSet=false',
    ]);
  });

  it('eSet(f, eGet(f)) empties the list and notifies only the REMOVE_MANY, as EMF', () => {
    const m = buildProbeModel();
    const lib = m.Library('L');
    const b = m.Book('b');
    m.l(lib, 'books').add(b);
    expect(m.record(() => lib.eSet(m.f(lib, 'books'), lib.eGet(m.f(lib, 'books'))))).toEqual([
      'L: REMOVE books old=b new=null pos=0 wasSet=true',
    ]);
    expect(m.l(lib, 'books').size()).toBe(0);
    expect(b.eContainer()).toBeUndefined();
  });

  it('generated code: eSet is clear() then addAll(), and eSet(f, eGet(f)) empties the list', () => {
    const annotation = new EAnnotationImpl();
    const feature = EcorePackageImpl.eINSTANCE.getEAnnotation_References();
    const [a, b, c] = [new EClassImpl(), new EClassImpl(), new EClassImpl()];
    const received: Notification[] = [];
    annotation.onDidChange((n) => received.push(n));
    annotation.eSet(feature, [a, b]);
    annotation.eSet(feature, [c, a]);
    expect(received.map((n) => n.eventType)).toEqual(['REMOVE_MANY', 'ADD_MANY', 'REMOVE_MANY', 'ADD_MANY']);
    received.length = 0;
    annotation.eSet(feature, annotation.eGet(feature));
    expect(received.map((n) => n.eventType)).toEqual(['REMOVE_MANY']);
    expect(annotation.getReferences().size()).toBe(0);
  });

  it('generated code: eUnset of a list never read notifies an empty REMOVE_MANY, as EMF', () => {
    const annotation = new EAnnotationImpl();
    const received: Notification[] = [];
    annotation.onDidChange((n) => received.push(n));
    annotation.eUnset(EcorePackageImpl.eINSTANCE.getEAnnotation_References());
    expect(received).toHaveLength(1);
    expect(received[0]!.eventType).toBe('REMOVE_MANY');
    expect(received[0]!.oldValue).toEqual([]);
    expect(received[0]!.wasSet).toBe(false);
  });
});

describe('the notification chain of single operations (#102), as EMF (ChainProbe)', () => {
  it('a containment move by add (S1)', () => {
    const m = buildProbeModel();
    const l1 = m.Library('L1');
    const l2 = m.Library('L2');
    const b = m.Book('b');
    m.l(l1, 'books').addAll([m.Book('b0'), b]);
    expect(m.record(() => m.l(l2, 'books').add(b))).toEqual([
      'L1: REMOVE books old=b new=null pos=1 wasSet=true',
      'L2: ADD books old=null new=b pos=0 wasSet=false',
    ]);
  });

  it('a containment with a container opposite: add, the container end, eUnset (S2-S4)', () => {
    const m = buildProbeModel();
    const l1 = m.Library('L1');
    const l2 = m.Library('L2');
    const s = m.Shelf('s');
    m.l(l1, 'shelves').add(s);
    expect(m.record(() => m.l(l2, 'shelves').add(s))).toEqual([
      'L1: REMOVE shelves old=s new=null pos=0 wasSet=true',
      's: SET library old=L1 new=L2 pos=-1 wasSet=true',
      'L2: ADD shelves old=null new=s pos=0 wasSet=false',
    ]);
    expect(m.record(() => s.eSet(m.f(s, 'library'), l1))).toEqual([
      'L2: REMOVE shelves old=s new=null pos=0 wasSet=true',
      'L1: ADD shelves old=null new=s pos=0 wasSet=false',
      's: SET library old=L2 new=L1 pos=-1 wasSet=true',
    ]);
    expect(m.record(() => s.eUnset(m.f(s, 'library')))).toEqual([
      'L1: REMOVE shelves old=s new=null pos=0 wasSet=true',
      's: SET library old=L1 new=null pos=-1 wasSet=true',
    ]);
  });

  it('a single-valued containment taking the object from another one or from a list (S5, S6, S16)', () => {
    const m = buildProbeModel();
    const l1 = m.Library('L1');
    const l2 = m.Library('L2');
    const b = m.Book('b');
    l1.eSet(m.f(l1, 'featured'), b);
    l2.eSet(m.f(l2, 'featured'), m.Book('b0'));
    expect(m.record(() => l2.eSet(m.f(l2, 'featured'), b))).toEqual([
      'L1: SET featured old=b new=null pos=-1 wasSet=true',
      'L2: SET featured old=b0 new=b pos=-1 wasSet=true',
    ]);

    const l3 = m.Library('L3');
    const l4 = m.Library('L4');
    const b2 = m.Book('b2');
    m.l(l3, 'books').add(b2);
    expect(m.record(() => l4.eSet(m.f(l4, 'featured'), b2))).toEqual([
      'L3: REMOVE books old=b2 new=null pos=0 wasSet=true',
      'L4: SET featured old=null new=b2 pos=-1 wasSet=false',
    ]);

    const l5 = m.Library('L');
    const b3 = m.Book('b3');
    m.l(l5, 'books').add(b3);
    expect(m.record(() => l5.eSet(m.f(l5, 'featured'), b3))).toEqual([
      'L: REMOVE books old=b3 new=null pos=0 wasSet=true',
      'L: SET featured old=null new=b3 pos=-1 wasSet=false',
    ]);
  });

  it('one-to-one eSet and eUnset (S7)', () => {
    const m = buildProbeModel();
    const [k1, k2] = [m.Book('k1'), m.Book('k2')];
    const [c1, c2] = [m.Cover('c1'), m.Cover('c2')];
    k1.eSet(m.f(k1, 'cover'), c1);
    k2.eSet(m.f(k2, 'cover'), c2);
    expect(m.record(() => k1.eSet(m.f(k1, 'cover'), c2))).toEqual([
      'c1: SET book old=k1 new=null pos=-1 wasSet=true',
      'k2: SET cover old=c2 new=null pos=-1 wasSet=true',
      'c2: SET book old=k2 new=k1 pos=-1 wasSet=true',
      'k1: SET cover old=c1 new=c2 pos=-1 wasSet=true',
    ]);
    expect(m.record(() => k1.eUnset(m.f(k1, 'cover')))).toEqual([
      'c2: SET book old=k1 new=null pos=-1 wasSet=true',
      'k1: SET cover old=c2 new=null pos=-1 wasSet=true',
    ]);
  });

  it('one-to-many from both ends (S8, S9)', () => {
    const m = buildProbeModel();
    const [w1, w2] = [m.Writer('w1'), m.Writer('w2')];
    const c1 = m.Book('c1');
    c1.eSet(m.f(c1, 'mainAuthor'), w1);
    expect(m.record(() => c1.eSet(m.f(c1, 'mainAuthor'), w2))).toEqual([
      'w1: REMOVE main old=c1 new=null pos=0 wasSet=true',
      'w2: ADD main old=null new=c1 pos=0 wasSet=false',
      'c1: SET mainAuthor old=w1 new=w2 pos=-1 wasSet=true',
    ]);
    expect(m.record(() => m.l(w1, 'main').add(c1))).toEqual([
      'w2: REMOVE main old=c1 new=null pos=0 wasSet=true',
      'c1: SET mainAuthor old=w2 new=w1 pos=-1 wasSet=true',
      'w1: ADD main old=null new=c1 pos=0 wasSet=false',
    ]);
    expect(m.record(() => m.l(w1, 'main').remove(c1))).toEqual([
      'c1: SET mainAuthor old=w1 new=null pos=-1 wasSet=true',
      'w1: REMOVE main old=c1 new=null pos=0 wasSet=true',
    ]);
  });

  it('many-to-many add, addAt, remove, set, move and removeAt (S10-S14)', () => {
    const m = buildProbeModel();
    const [w, w2] = [m.Writer('w'), m.Writer('w2')];
    const [c1, c2] = [m.Book('c1'), m.Book('c2')];
    expect(m.record(() => m.l(w, 'writes').add(c1))).toEqual([
      'c1: ADD authors old=null new=w pos=0 wasSet=false',
      'w: ADD writes old=null new=c1 pos=0 wasSet=false',
    ]);
    expect(m.record(() => m.l(c1, 'authors').addAt(0, w2))).toEqual([
      'w2: ADD writes old=null new=c1 pos=0 wasSet=false',
      'c1: ADD authors old=null new=w2 pos=0 wasSet=true',
    ]);
    expect(m.record(() => m.l(w, 'writes').remove(c1))).toEqual([
      'c1: REMOVE authors old=w new=null pos=1 wasSet=true',
      'w: REMOVE writes old=c1 new=null pos=0 wasSet=true',
    ]);
    m.l(w, 'writes').add(c1);
    expect(m.record(() => m.l(w, 'writes').set(0, c2))).toEqual([
      'c1: REMOVE authors old=w new=null pos=1 wasSet=true',
      'c2: ADD authors old=null new=w pos=0 wasSet=false',
      'w: SET writes old=c1 new=c2 pos=0 wasSet=true',
    ]);
    m.l(w, 'writes').add(c1);
    expect(m.record(() => m.l(w, 'writes').move(1, 0))).toEqual(['w: MOVE writes old=1 new=c1 pos=0 wasSet=true']);
    expect(m.record(() => m.l(w, 'writes').removeAt(1))).toEqual([
      'c2: REMOVE authors old=w new=null pos=0 wasSet=true',
      'w: REMOVE writes old=c2 new=null pos=1 wasSet=true',
    ]);
  });

  it('a containment set taking the object from another list (S13)', () => {
    const m = buildProbeModel();
    const [l1, l2] = [m.Library('L1'), m.Library('L2')];
    const [x, y] = [m.Book('x'), m.Book('y')];
    m.l(l1, 'books').add(x);
    m.l(l2, 'books').add(y);
    expect(m.record(() => m.l(l1, 'books').set(0, y))).toEqual([
      'L2: REMOVE books old=y new=null pos=0 wasSet=true',
      'L1: SET books old=x new=y pos=0 wasSet=true',
    ]);
  });

  it('delivers after the last change: a listener sees the finished model', () => {
    const m = buildProbeModel();
    const w = m.Writer('w');
    const [c1, c2] = [m.Book('c1'), m.Book('c2')];
    const seen: string[] = [];
    c1.onDidChange(() => seen.push(`${m.name(m.l(w, 'writes'))} ${m.name(m.l(c2, 'authors'))}`));
    m.l(w, 'writes').addAll([c1, c2]);
    expect(seen).toEqual(['[c1, c2] [w]']);
  });

  it('a listener that changes the model during dispatch gets its own chain (S21), as EMF', () => {
    const m = buildProbeModel();
    const lib = m.Library('L');
    const b = m.Book('b');
    const w = m.Writer('w');
    const order: string[] = [];
    lib.onDidChange((n) => {
      if (n.eventType === 'ADD' && n.newValue === b) {
        order.push('(listener of L: w.writes.add(b))');
        m.l(w, 'writes').add(b);
      }
    });
    const log = m.record(() => m.l(lib, 'books').add(b));
    expect(log).toEqual([
      'L: ADD books old=null new=b pos=0 wasSet=false',
      'b: ADD authors old=null new=w pos=0 wasSet=false',
      'w: ADD writes old=null new=b pos=0 wasSet=false',
    ]);
    expect(order).toHaveLength(1);
  });

  it('a listener that turns off delivery of another object stops its remaining notifications', () => {
    const m = buildProbeModel();
    const w1 = m.Writer('w1');
    const [c1, c2] = [m.Book('c1'), m.Book('c2')];
    const received: string[] = [];
    c1.onDidChange(() => {
      received.push('c1');
      c2.eSetDeliver(false);
    });
    c2.onDidChange(() => received.push('c2'));
    m.l(w1, 'writes').addAll([c1, c2]);
    expect(received).toEqual(['c1']);
  });
});

describe('runInNotificationChain, behind EObjectImpl.eRunInChain (#102)', () => {
  /** Replays `received` on a copy of `before`, as the Instance Editor's relay does on the host. */
  const replay = (before: string[], received: Notification[]): string[] => {
    const list = [...before];
    for (const n of received) {
      if (n.eventType === 'ADD') list.splice(n.position!, 0, n.newValue as string);
      else if (n.eventType === 'REMOVE') list.splice(n.position!, 1);
      else if (n.eventType === 'SET') list[n.position!] = n.newValue as string;
      else if (n.eventType === 'REMOVE_MANY') {
        const positions = n.newValue as number[];
        positions.forEach((position, i) => list.splice(position - i, 1));
      } else throw new Error(`unexpected ${n.eventType}`);
    }
    return list;
  };

  it('keeps a REMOVE after an ADD of the same list apart from an earlier REMOVE', () => {
    const m = buildProbeModel();
    const lib = m.Library('L');
    const tags = m.l<string>(lib, 'tags');
    tags.addAll(['a', 'c', 'd']);
    const received: Notification[] = [];
    lib.onDidChange((n) => received.push(n));
    runInNotificationChain(() => {
      tags.remove('a');
      tags.add('b');
      tags.remove('c');
    });
    expect(received.map((n) => `${n.eventType} ${m.name(n.oldValue ?? n.newValue)} ${n.position}`)).toEqual([
      'REMOVE a 0',
      'ADD b 2',
      'REMOVE c 0',
    ]);
    expect(replay(['a', 'c', 'd'], received)).toEqual(tags.toArray());
  });

  it('keeps two SETs in a list at different indexes apart', () => {
    const m = buildProbeModel();
    const lib = m.Library('L');
    const tags = m.l<string>(lib, 'tags');
    tags.addAll(['a', 'b']);
    const received: Notification[] = [];
    lib.onDidChange((n) => received.push(n));
    runInNotificationChain(() => {
      tags.set(0, 'x');
      tags.set(1, 'y');
    });
    expect(received.map((n) => `${n.eventType} ${String(n.oldValue)}->${String(n.newValue)} ${n.position}`)).toEqual([
      'SET a->x 0',
      'SET b->y 1',
    ]);
    expect(replay(['a', 'b'], received)).toEqual(['x', 'y']);
  });

  it('collects the notifications of nested calls and delivers them after the outermost one, merged', () => {
    const m = buildProbeModel();
    const [a, b] = [m.Book('a'), m.Book('b')];
    const log = m.record(() =>
      runInNotificationChain(() => {
        a.eSet(m.f(a, 'label'), 'x');
        runInNotificationChain(() => b.eSet(m.f(b, 'label'), 'y'));
        a.eSet(m.f(a, 'label'), 'z');
        expect(a.eGet(m.f(a, 'label'))).toBe('z');
      })
    );
    expect(log).toEqual([
      'a: SET label old=null new=z pos=-1 wasSet=false',
      'b: SET label old=null new=y pos=-1 wasSet=false',
    ]);
  });

  it('returns the result of the change', () => {
    expect(runInNotificationChain(() => 42)).toBe(42);
  });

  it('delivers nothing when the change throws, and the error propagates (Q-102-8 b), as EMF', () => {
    const m = buildProbeModel();
    const a = m.Book('a');
    const log = m.record(() =>
      expect(() =>
        runInNotificationChain(() => {
          a.eSet(m.f(a, 'label'), 'x');
          throw new Error('boom');
        })
      ).toThrow('boom')
    );
    expect(log).toEqual([]);
    expect(a.eGet(m.f(a, 'label'))).toBe('x');
    // The chain is closed again: the next change notifies at once.
    expect(m.record(() => a.eSet(m.f(a, 'label'), 'y'))).toEqual(['a: SET label old=x new=y pos=-1 wasSet=true']);
  });

  it('an object without listeners when it changes notifies nothing, even if one is added before delivery', () => {
    const m = buildProbeModel();
    const quiet = m.Writer('quiet', false);
    const received: Notification[] = [];
    runInNotificationChain(() => {
      quiet.eSet(m.f(quiet, 'writes'), []);
      quiet.onDidChange((n) => received.push(n));
    });
    expect(received).toEqual([]);
  });

  it('generated code: moving an EAttribute to another EClass merges its two SETs of eContainingClass', () => {
    const [c1, c2] = [new EClassImpl(), new EClassImpl()];
    const attribute = new EAttributeImpl();
    c1.getEStructuralFeatures().add(attribute);
    const received: string[] = [];
    const show = (value: unknown) =>
      value === c1 ? 'c1' : value === c2 ? 'c2' : value === attribute ? 'a' : String(value);
    const listen = (obj: EObject, objectName: string) =>
      obj.onDidChange((n) =>
        received.push(
          `${objectName}: ${n.eventType} ${n.feature?.getName()} old=${show(n.oldValue)} new=${show(n.newValue)}`
        )
      );
    listen(c1, 'c1');
    listen(c2, 'c2');
    listen(attribute, 'a');
    c2.getEStructuralFeatures().add(attribute);
    expect(received).toEqual([
      'c1: REMOVE eStructuralFeatures old=a new=undefined',
      'a: SET eContainingClass old=c1 new=c2',
      'c2: ADD eStructuralFeatures old=undefined new=a',
    ]);
    expect(attribute.eContainer()).toBe(c2);
  });
});

describe('eSet of the value a feature already has notifies a touch SET (#102, Q-102-16 a), as EMF', () => {
  it('a dynamic attribute (E8)', () => {
    const m = buildProbeModel();
    const b = m.Book('b');
    b.eSet(m.f(b, 'label'), 'x');
    expect(m.record(() => b.eSet(m.f(b, 'label'), 'x'))).toEqual(['b: SET label old=x new=x pos=-1 wasSet=true']);
  });

  it('a dynamic reference with an opposite (E8b): only the SET, the other end untouched', () => {
    const m = buildProbeModel();
    const [b, w] = [m.Book('b'), m.Writer('w')];
    b.eSet(m.f(b, 'mainAuthor'), w);
    expect(m.record(() => b.eSet(m.f(b, 'mainAuthor'), w))).toEqual([
      'b: SET mainAuthor old=w new=w pos=-1 wasSet=true',
    ]);
    expect(m.name(m.l(w, 'main'))).toBe('[b]');
  });

  it('a dynamic containment: the child stays where it is', () => {
    const m = buildProbeModel();
    const [lib, b] = [m.Library('L'), m.Book('b')];
    lib.eSet(m.f(lib, 'featured'), b);
    expect(m.record(() => lib.eSet(m.f(lib, 'featured'), b))).toEqual([
      'L: SET featured old=b new=b pos=-1 wasSet=true',
    ]);
    expect(b.eContainer()).toBe(lib);
  });

  it('a generated setter (G5): a listener receives exactly one SET with old === new', () => {
    const eClass = new EClassImpl();
    eClass.setName('X');
    const received: Notification[] = [];
    eClass.onDidChange((n) => received.push(n));
    eClass.setName('X');
    expect(received).toHaveLength(1);
    expect(received[0]!.eventType).toBe('SET');
    expect(received[0]!.oldValue).toBe('X');
    expect(received[0]!.newValue).toBe('X');
    expect(received[0]!.wasSet).toBe(true);
  });

  it('a custom setter of the Ecore metamodel: EEnumLiteral.setLiteral()', () => {
    const literal = new EEnumLiteralImpl();
    literal.setLiteral('red');
    const received: Notification[] = [];
    literal.onDidChange((n) => received.push(n));
    const generation = EObjectImpl.getModelGeneration();
    literal.setLiteral('red');
    expect(received.map((n) => `${n.eventType} ${String(n.oldValue)}->${String(n.newValue)} ${n.wasSet}`)).toEqual([
      'SET red->red true',
    ]);
    // Nothing changed: no eDidRemove/eDidAdd, so values computed from the model stay valid.
    expect(EObjectImpl.getModelGeneration()).toBe(generation);
  });

  it('a touch SET leaves the model generation alone, dynamic and generated', () => {
    const m = buildProbeModel();
    const [b, w] = [m.Book('b'), m.Writer('w')];
    b.eSet(m.f(b, 'mainAuthor'), w);
    b.eSet(m.f(b, 'label'), 'x');
    const eClass = new EClassImpl();
    eClass.setName('X');
    const generation = EObjectImpl.getModelGeneration();
    b.eSet(m.f(b, 'mainAuthor'), w);
    b.eSet(m.f(b, 'label'), 'x');
    eClass.setName('X');
    expect(EObjectImpl.getModelGeneration()).toBe(generation);
  });

  it('a generated reference with an opposite: only the SET, the container keeps the annotation', () => {
    const ecore = EcorePackageImpl.eINSTANCE;
    const eClass = new EClassImpl();
    const annotation = new EAnnotationImpl();
    eClass.getEAnnotations().add(annotation);
    const received: string[] = [];
    eClass.onDidChange((n) => received.push(`class ${n.eventType}`));
    annotation.onDidChange((n) =>
      received.push(`annotation ${n.eventType} ${String(n.oldValue === eClass)} ${String(n.newValue === eClass)}`)
    );
    annotation.eSet(ecore.getEAnnotation_EModelElement(), eClass);
    expect(received).toEqual(['annotation SET true true']);
    expect(eClass.getEAnnotations().toArray()).toEqual([annotation]);
  });
});

describe('eUnset of a single-valued feature notifies SET with the default, UNSET if unsettable, unless it has an unset body (#102, M6)', () => {
  it('dynamic objects', () => {
    const m = buildProbeModel();
    const b = m.Book('b');
    const w = m.Writer('w');
    b.eSet(m.f(b, 'reviewer'), w);
    b.eSet(m.f(b, 'editor'), w);
    b.eSet(m.f(b, 'label'), 'x');
    b.eSet(m.f(b, 'code'), 'y');
    b.eSet(m.f(b, 'count'), 5);
    expect(m.record(() => b.eUnset(m.f(b, 'reviewer')))).toEqual(['b: SET reviewer old=w new=null pos=-1 wasSet=true']);
    expect(m.record(() => b.eUnset(m.f(b, 'editor')))).toEqual(['b: UNSET editor old=w new=null pos=-1 wasSet=true']);
    expect(m.record(() => b.eUnset(m.f(b, 'label')))).toEqual(['b: SET label old=x new=none pos=-1 wasSet=true']);
    expect(m.record(() => b.eUnset(m.f(b, 'code')))).toEqual(['b: UNSET code old=y new=null pos=-1 wasSet=true']);
    expect(m.record(() => b.eUnset(m.f(b, 'count')))).toEqual(['b: SET count old=5 new=0 pos=-1 wasSet=true']);
    expect(m.record(() => b.eUnset(m.f(b, 'reviewer')))).toEqual([
      'b: SET reviewer old=null new=null pos=-1 wasSet=false',
    ]);
    expect(m.record(() => b.eUnset(m.f(b, 'code')))).toEqual(['b: UNSET code old=null new=null pos=-1 wasSet=false']);
    // EMF reports old=none (its eGet gives the default); TypeMF's dynamic eGet gives undefined.
    expect(m.record(() => b.eUnset(m.f(b, 'label')))).toEqual(['b: SET label old=null new=none pos=-1 wasSet=false']);
  });

  // Ecore's own eType, eGenericType, instanceClassName and instanceTypeName are unsettable, but their
  // eUnset calls the setter with undefined, as EMF's hand-written unsetEType() etc. do: a SET, also when
  // already unset.
  it("generated objects, and Ecore's unsettable eType and instanceClassName notify SET", () => {
    const ecore = EcorePackageImpl.eINSTANCE;
    const eClass = new EClassImpl();
    const attribute = new EAttributeImpl();
    const received: Notification[] = [];
    const show = (value: unknown) =>
      value instanceof EClassImpl || value === ecore.getEString() ? (value as EDataType).getName() : String(value);
    const describe = (n: Notification) =>
      `${n.eventType} ${n.feature?.getName()} old=${show(n.oldValue)} new=${show(n.newValue)} wasSet=${n.wasSet}`;
    eClass.setAbstract(true);
    eClass.setName('A');
    eClass.setInstanceClassName('java.lang.String');
    attribute.setOrdered(false);
    attribute.setEType(ecore.getEString());
    eClass.onDidChange((n) => received.push(n));
    attribute.onDidChange((n) => received.push(n));

    eClass.eUnset(ecore.getEClass_Abstract());
    eClass.eUnset(ecore.getENamedElement_Name());
    eClass.eUnset(ecore.getEClassifier_InstanceClassName());
    attribute.eUnset(ecore.getETypedElement_Ordered());
    attribute.eUnset(ecore.getETypedElement_EType());
    expect(received.map(describe)).toEqual([
      'SET abstract old=true new=false wasSet=true',
      'SET name old=A new=undefined wasSet=true',
      'SET instanceClassName old=java.lang.String new=undefined wasSet=true',
      'SET ordered old=false new=true wasSet=true',
      'SET eType old=EString new=undefined wasSet=true',
    ]);
    expect(eClass.eIsSet(ecore.getEClassifier_InstanceClassName())).toBe(false);
    expect(attribute.eIsSet(ecore.getETypedElement_EType())).toBe(false);

    // Already unset: SET undefined→undefined. EMF reports wasSet=true; TypeMF's setters report whether
    // the feature was set before, so false.
    received.length = 0;
    eClass.eUnset(ecore.getEClassifier_InstanceClassName());
    attribute.eUnset(ecore.getETypedElement_EType());
    expect(received.map(describe)).toEqual([
      'SET instanceClassName old=undefined new=undefined wasSet=false',
      'SET eType old=undefined new=undefined wasSet=false',
    ]);
    expect(eClass.eIsSet(ecore.getEClassifier_InstanceClassName())).toBe(false);
    expect(attribute.eIsSet(ecore.getETypedElement_EType())).toBe(false);
  });
});

describe('a custom set or unset body runs as one operation (#102, CProbe C8)', () => {
  it("eGenericType's listeners see the new eType, also on its first SET, as EMF", () => {
    const ecore = EcorePackageImpl.eINSTANCE;
    const a = new EAttributeImpl();
    a.setEType(ecore.getEInt());
    const received: string[] = [];
    a.onDidChange((n) => received.push(`${n.feature?.getName()} ${a.getEType()?.getName()}`));
    const generic = (type: EDataType) => {
      const g = new EGenericTypeImpl();
      g.setEClassifier(type);
      return g;
    };
    a.setEGenericType(generic(ecore.getEString()));
    a.eSet(ecore.getETypedElement_EGenericType(), generic(ecore.getEBoolean()));
    a.eUnset(ecore.getETypedElement_EGenericType());
    expect(received).toEqual([
      'eGenericType EString',
      'eType EString',
      'eGenericType EBoolean',
      'eType EBoolean',
      'eGenericType undefined',
      'eType undefined',
    ]);
  });
});

describe('resource contents with live lists (#102)', () => {
  it('addAll of another container’s live list takes every element (B3)', () => {
    const m = buildProbeModel();
    const d = m.Library('D');
    const books = ['b1', 'b2', 'b3', 'b4'].map((n) => m.Book(n));
    m.l(d, 'books').addAll(books);
    const resource = memoryResource();
    resource.getContents().addAll(m.l(d, 'books'));
    expect(m.name(resource.getContents())).toBe('[b1, b2, b3, b4]');
    expect(m.l(d, 'books').size()).toBe(0);
  });

  it('removeAll releases the removed roots', () => {
    const m = buildProbeModel();
    const resource = memoryResource();
    const [b1, b2] = [m.Book('b1'), m.Book('b2')];
    resource.getContents().addAll([b1, b2]);
    expect(resource.getContents().removeAll([b1])).toBe(true);
    expect(b1.eResource()).toBeUndefined();
    expect(b2.eResource()).toBe(resource);
  });
});
