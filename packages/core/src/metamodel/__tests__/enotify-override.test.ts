import { describe, expect, it } from 'vitest';
import {
  DynamicEFactoryImpl,
  DynamicEObjectImpl,
  EAnnotationImpl,
  EAttributeImpl,
  EClass,
  EClassImpl,
  EcorePackageImpl,
  EList,
  EObject,
  EPackageImpl,
  EReferenceImpl,
  Notification,
} from '../../index.js';

/**
 * An override of `eNotify` sees each delivered notification once, after the operation and merged,
 * as in EMF, where chained notifications are added to the chain without `eNotify` (#102,
 * Q-102-17 a).
 */

const ecore = EcorePackageImpl.eINSTANCE;

/** Who was handed what, in order: `<name>: <eventType> <feature> old=<..> new=<..>`. */
const calls: string[] = [];
const names = new Map<unknown, string>();
const show = (value: unknown): string => {
  if (value === undefined || value === null) return 'null';
  if (Array.isArray(value)) return `[${value.map(show).join(', ')}]`;
  return names.get(value) ?? String(value);
};
const record = (obj: EObject, n: Notification) =>
  calls.push(`${show(obj)}: ${n.eventType} ${n.feature?.getName()} old=${show(n.oldValue)} new=${show(n.newValue)}`);

class RecordingDynamicEObject extends DynamicEObjectImpl {
  override eNotify(notification: Notification): void {
    record(this, notification);
    super.eNotify(notification);
  }
}

class RecordingEClass extends EClassImpl {
  override eNotify(notification: Notification): void {
    record(this, notification);
    super.eNotify(notification);
  }
}

class RecordingEAttribute extends EAttributeImpl {
  override eNotify(notification: Notification): void {
    record(this, notification);
    super.eNotify(notification);
  }
}

class RecordingEAnnotation extends EAnnotationImpl {
  override eNotify(notification: Notification): void {
    record(this, notification);
    super.eNotify(notification);
  }
}

/** Gives `obj` a name and a listener: an object without listeners is not notified at all. */
function named<T extends EObject>(obj: T, name: string): T {
  names.set(obj, name);
  obj.onDidChange(() => {});
  return obj;
}

/** Library.shelves Shelf[*] (containment) <-> Shelf.library; Book.authors Writer[*] <-> Writer.writes. */
function buildModel() {
  const pkg = new EPackageImpl();
  pkg.setName('lib');
  pkg.setNsURI('https://example.org/enotify');
  const cls = (name: string) => {
    const c = new EClassImpl();
    c.setName(name);
    pkg.getEClassifiers().add(c);
    return c;
  };
  const [library, shelf, book, writer] = [cls('Library'), cls('Shelf'), cls('Book'), cls('Writer')];
  const ref = (owner: EClassImpl, name: string, type: EClass, many: boolean, containment = false) => {
    const r = new EReferenceImpl();
    r.setName(name);
    r.setEType(type);
    if (many) r.setUpperBound(-1);
    r.setContainment(containment);
    owner.getEStructuralFeatures().add(r);
    return r;
  };
  const shelves = ref(library, 'shelves', shelf, true, true);
  const libraryRef = ref(shelf, 'library', library, false);
  shelves.setEOpposite(libraryRef);
  libraryRef.setEOpposite(shelves);
  const authors = ref(book, 'authors', writer, true);
  const writes = ref(writer, 'writes', book, true);
  authors.setEOpposite(writes);
  writes.setEOpposite(authors);
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  const make = (eClass: EClass, name: string) => named(new RecordingDynamicEObject(eClass), name);
  return {
    Library: (name: string) => make(library, name),
    Shelf: (name: string) => make(shelf, name),
    Book: (name: string) => make(book, name),
    Writer: (name: string) => make(writer, name),
    list: (obj: EObject, name: string) => obj.eGet(obj.eClass().getEStructuralFeature(name)!) as EList<EObject>,
  };
}

describe('an override of eNotify sees each delivered notification once (#102, Q-102-17 a)', () => {
  it('dynamic objects: a child moved to another container, with the merged SET', () => {
    const m = buildModel();
    const [l1, l2, s] = [m.Library('L1'), m.Library('L2'), m.Shelf('s')];
    m.list(l1, 'shelves').add(s);
    calls.length = 0;
    m.list(l2, 'shelves').add(s);
    expect(calls).toEqual([
      'L1: REMOVE shelves old=s new=null',
      's: SET library old=L1 new=L2',
      'L2: ADD shelves old=null new=s',
    ]);
  });

  it('dynamic objects: addAll of a list with opposites', () => {
    const m = buildModel();
    const [w, c1, c2] = [m.Writer('w'), m.Book('c1'), m.Book('c2')];
    calls.length = 0;
    m.list(w, 'writes').addAll([c1, c2]);
    expect(calls).toEqual([
      'c1: ADD authors old=null new=w',
      'c2: ADD authors old=null new=w',
      'w: ADD_MANY writes old=null new=[c1, c2]',
    ]);
  });

  it('generated classes: an attribute moved to another class, with the merged SET', () => {
    const [c1, c2] = [named(new RecordingEClass(), 'c1'), named(new RecordingEClass(), 'c2')];
    const attribute = named(new RecordingEAttribute(), 'a');
    c1.getEStructuralFeatures().add(attribute);
    calls.length = 0;
    c2.getEStructuralFeatures().add(attribute);
    expect(calls).toEqual([
      'c1: REMOVE eStructuralFeatures old=a new=null',
      'a: SET eContainingClass old=c1 new=c2',
      'c2: ADD eStructuralFeatures old=null new=a',
    ]);
  });

  it('generated classes: eSet of a reference with an opposite, through the generated eSet', () => {
    const [c1, c2] = [named(new RecordingEClass(), 'c1'), named(new RecordingEClass(), 'c2')];
    const annotation = named(new RecordingEAnnotation(), 'an');
    c1.getEAnnotations().add(annotation);
    calls.length = 0;
    annotation.eSet(ecore.getEAnnotation_EModelElement(), c2);
    expect(calls).toEqual([
      'c1: REMOVE eAnnotations old=an new=null',
      'c2: ADD eAnnotations old=null new=an',
      'an: SET eModelElement old=c1 new=c2',
    ]);
  });

  it('a change outside any operation calls eNotify once, at once', () => {
    const eClass = named(new RecordingEClass(), 'c');
    calls.length = 0;
    eClass.setName('X');
    expect(calls).toEqual(['c: SET name old=null new=X']);
  });
});
