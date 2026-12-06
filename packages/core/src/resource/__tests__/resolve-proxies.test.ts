import { describe, expect, it } from 'vitest';
import { DynamicEFactoryImpl } from '../../metamodel/impl/DynamicEFactoryImpl.js';
import { EAttributeImpl } from '../../metamodel/impl/EAttributeImpl.js';
import { EClassImpl } from '../../metamodel/impl/EClassImpl.js';
import { EcorePackageImpl } from '../../metamodel/impl/EcorePackageImpl.js';
import { EPackageImpl } from '../../metamodel/impl/EPackageImpl.js';
import { EReferenceImpl } from '../../metamodel/impl/EReferenceImpl.js';
import { createInstanceOf } from '../../metamodel/impl/metamodel-helpers.js';
import { EClass } from '../../metamodel/types/EClass.js';
import { EList } from '../../metamodel/types/EList.js';
import { EObject } from '../../metamodel/types/EObject.js';
import { Notification } from '../../metamodel/types/Notification.js';
import { createProxy } from '../proxy.js';
import { ResourceImpl } from '../resource-impl.js';
import { UnresolvedProxy } from '../resource-set.js';
import { ResourceSetImpl } from '../resource-set-impl.js';
import { EObjectSerializer } from '../serializer.js';
import { URI } from '../uri.js';
import { UriConverter } from '../uri-converter.js';

/** Reader: favourite (Book), read (Book[*]), shelf (Book[*], containment), borrowed (Book[*]) with
 *  the opposite Book.borrowers. Book and Journal have a title. */
function buildShelfPackage() {
  const pkg = new EPackageImpl();
  pkg.setName('shelf');
  pkg.setNsURI('https://example.org/shelf');
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());

  const eClass = (name: string) => {
    const c = new EClassImpl();
    c.setName(name);
    pkg.getEClassifiers().add(c);
    c.setEPackage(pkg);
    return c;
  };
  const book = eClass('Book');
  const journal = eClass('Journal');
  const reader = eClass('Reader');

  const title = (owner: EClassImpl) => {
    const attr = new EAttributeImpl();
    attr.setName('title');
    attr.setEType(EcorePackageImpl.eINSTANCE.getEString());
    attr.setFeatureID(0);
    attr.setEContainingClass(owner);
    owner.getEStructuralFeatures().add(attr);
    return attr;
  };
  const bookTitle = title(book);
  title(journal);

  const reference = (owner: EClassImpl, name: string, id: number, many: boolean, containment = false) => {
    const ref = new EReferenceImpl();
    ref.setName(name);
    ref.setEType(book);
    ref.setUpperBound(many ? -1 : 1);
    ref.setContainment(containment);
    ref.setFeatureID(id);
    ref.setEContainingClass(owner);
    owner.getEStructuralFeatures().add(ref);
    return ref;
  };
  const favourite = reference(reader, 'favourite', 0, false);
  const read = reference(reader, 'read', 1, true);
  const shelf = reference(reader, 'shelf', 2, true, true);
  const borrowed = reference(reader, 'borrowed', 3, true);
  const borrowers = reference(book, 'borrowers', 1, true);
  borrowers.setEType(reader);
  borrowed.setEOpposite(borrowers);
  borrowers.setEOpposite(borrowed);
  const pinned = reference(reader, 'pinned', 4, true);
  pinned.setResolveProxies(false);
  const anything = reference(reader, 'anything', 5, false);
  anything.setEType(EcorePackageImpl.eINSTANCE.getEObject());

  return { book, journal, reader, bookTitle, favourite, read, shelf, borrowed, borrowers, pinned, anything };
}

/**
 * A resource set with one document, `mem:/b`, whose roots are the books Dune and Emma and the
 * journal Nature; a fragment is a root's title. `mem:/missing` cannot be read.
 */
function openSet() {
  const model = buildShelfPackage();
  const titled = (eClass: EClass, title: string) => {
    const obj = createInstanceOf(eClass);
    obj.eSet(eClass.getEStructuralFeature('title')!, title);
    return obj;
  };
  const serializer: EObjectSerializer = {
    serialize: async () => new Uint8Array(),
    deserialize: async () => [titled(model.book, 'Dune'), titled(model.book, 'Emma'), titled(model.journal, 'Nature')],
    peekReferencedNsURIs: async () => [],
    resolveFragment: (fragment, roots) =>
      roots.find((r) => r.eGet(r.eClass().getEStructuralFeature('title')!) === fragment),
  };
  const converter: UriConverter = {
    canHandle: (uri) => uri.getScheme() === 'mem',
    readBinary: async (uri) => {
      if (uri.trimFragment().toString() !== 'mem:/b') throw new Error(`Cannot read '${uri.toString()}'.`);
      return new Uint8Array();
    },
    writeBinary: async () => undefined,
    exists: async (uri) => uri.trimFragment().toString() === 'mem:/b',
  };
  const set = new ResourceSetImpl();
  set.getUriConverterRegistry().register(converter);
  set
    .getResourceFactoryRegistry()
    .registerForProtocol('mem', { createResource: (uri) => new ResourceImpl(uri, serializer) });
  set.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);

  const proxy = (target: string, eClass: EClass = model.book) => createProxy(eClass, URI.parse(`mem:/${target}`));
  const holder = createInstanceOf(model.reader);
  const list = (feature: EReferenceImpl) => holder.eGet(feature) as EList<EObject>;
  const titleOf = (obj: EObject) => (obj.eIsProxy() ? 'proxy' : obj.eGet(obj.eClass().getEStructuralFeature('title')!));
  const notifications: Notification[] = [];
  holder.onDidChange((n) => notifications.push(n));

  return { ...model, set, proxy, holder, list, titleOf, notifications };
}

/** The reasons in `unresolved`; assertions compare these, as a diff of model objects is unreadable. */
function messagesOf(unresolved: UnresolvedProxy[]): string[] {
  return unresolved.map((u) => u.error.message);
}

describe('ResourceSet.resolveFeature()', () => {
  it('replaces the proxies of a many-valued reference at their positions, notifying RESOLVE only', async () => {
    const { set, proxy, holder, read, list, titleOf, notifications } = openSet();
    const dune = proxy('b#Dune');
    const emma = proxy('b#Emma');
    list(read).addAll([dune, emma]);
    notifications.length = 0;

    const value = (await set.resolveFeature(holder, read)) as EList<EObject>;

    expect(value === list(read)).toBe(true);
    expect(value.toArray().map(titleOf)).toEqual(['Dune', 'Emma']);
    expect(
      notifications.map((n) => [
        n.eventType,
        n.oldValue === dune || n.oldValue === emma,
        titleOf(n.newValue as EObject),
        n.position,
      ])
    ).toEqual([
      ['RESOLVE', true, 'Dune', 0],
      ['RESOLVE', true, 'Emma', 1],
    ]);
    expect(value.get(0).eContainer()).toBeUndefined();
  });

  it('replaces what it can, then throws for the proxies it could not resolve, which stay', async () => {
    const { set, proxy, holder, read, list, titleOf } = openSet();
    const missing = proxy('missing#Dune');
    const unknown = proxy('b#Ulysses');
    list(read).addAll([missing, proxy('b#Emma'), unknown]);

    await expect(set.resolveFeature(holder, read)).rejects.toThrow(/2 proxies of 'read'.*missing.*Ulysses/s);

    expect(list(read).toArray().map(titleOf)).toEqual(['proxy', 'Emma', 'proxy']);
    expect(list(read).get(0) === missing).toBe(true);
  });

  it('throws as resolve() does for a single-valued reference whose proxy cannot be resolved', async () => {
    const { set, proxy, holder, favourite } = openSet();
    const missing = proxy('missing#Dune');
    holder.eSet(favourite, missing);

    await expect(set.resolveFeature(holder, favourite)).rejects.toThrow("Cannot read 'mem:/missing'.");
    expect(holder.eGet(favourite) === missing).toBe(true);
  });

  it('replaces two proxies for the same object in a reference list by that object twice, as EMF', async () => {
    const { set, proxy, holder, read, list, titleOf } = openSet();
    list(read).addAll([proxy('b#Emma'), proxy('b#Emma')]);

    await set.resolveFeature(holder, read);

    expect(list(read).toArray().map(titleOf)).toEqual(['Emma', 'Emma']);
    expect(list(read).get(0) === list(read).get(1)).toBe(true);
  });

  it('leaves the opposite ends as they are', async () => {
    const { set, proxy, holder, borrowed, borrowers, list } = openSet();
    const emmaProxy = proxy('b#Emma');
    list(borrowed).add(emmaProxy);

    await set.resolveFeature(holder, borrowed);

    const emma = list(borrowed).get(0);
    expect((emmaProxy.eGet(borrowers) as EList<EObject>).toArray().map((o) => o === holder)).toEqual([true]);
    expect((emma.eGet(borrowers) as EList<EObject>).size()).toBe(0);
  });

  it('leaves a proxy for an object of another type in place', async () => {
    const { set, proxy, holder, favourite } = openSet();
    const nature = proxy('b#Nature');
    holder.eSet(favourite, nature);

    await expect(set.resolveFeature(holder, favourite)).rejects.toThrow(
      "The proxy 'mem:/b#Nature' in 'favourite' stands for a Journal, not a Book."
    );
    expect(holder.eGet(favourite) === nature).toBe(true);
  });

  it('leaves a proxy in a containment reference in place', async () => {
    const { set, proxy, holder, shelf, list } = openSet();
    const dune = proxy('b#Dune');
    list(shelf).add(dune);

    await expect(set.resolveFeature(holder, shelf)).rejects.toThrow(/containment reference/);
    expect(list(shelf).get(0) === dune).toBe(true);
  });

  it('leaves the proxies of a reference with resolveProxies false in place, as EMF', async () => {
    const { set, proxy, holder, pinned, list, notifications } = openSet();
    const dune = proxy('b#Dune');
    list(pinned).add(dune);
    notifications.length = 0;

    await set.resolveFeature(holder, pinned);

    expect(list(pinned).get(0) === dune).toBe(true);
    expect(notifications.map((n) => n.eventType)).toEqual([]);
  });

  it('leaves a derived reference alone, whose value it could not replace', async () => {
    const { set } = openSet();
    const ecore = EcorePackageImpl.eINSTANCE;
    const attr = new EAttributeImpl();
    const int = createProxy(ecore.getEDataType(), URI.parse(`${ecore.getNsURI()}#//EInt`));
    attr.setEType(int as never);
    const notifications: Notification[] = [];
    attr.onDidChange((n) => notifications.push(n));

    expect((await set.resolveFeature(attr, ecore.getEAttribute_EAttributeType())) === int).toBe(true);
    expect(notifications.map((n) => n.eventType)).toEqual([]);
  });

  it('replaces a proxy in a reference typed EObject by an object of any class', async () => {
    const { set, proxy, holder, anything, titleOf } = openSet();
    holder.eSet(anything, proxy('b#Nature'));

    await set.resolveFeature(holder, anything);

    expect(titleOf(holder.eGet(anything) as EObject)).toBe('Nature');
  });

  it("treats the EObject of a copy of Ecore as any other class, as EMF's isInstance", async () => {
    const { set, proxy, holder, anything } = openSet();
    const copy = new EPackageImpl();
    copy.setName('ecore');
    copy.setNsURI(EcorePackageImpl.eINSTANCE.getNsURI());
    const copiedEObject = new EClassImpl();
    copiedEObject.setName('EObject');
    copy.getEClassifiers().add(copiedEObject);
    copiedEObject.setEPackage(copy);
    anything.setEType(copiedEObject);
    const nature = proxy('b#Nature');
    holder.eSet(anything, nature);

    await expect(set.resolveFeature(holder, anything)).rejects.toThrow(
      "The proxy 'mem:/b#Nature' in 'anything' stands for a Journal, not a EObject."
    );
    expect(holder.eGet(anything) === nature).toBe(true);
  });

  it('lets cached computed values see the replacement', async () => {
    const { set } = openSet();
    const ecore = EcorePackageImpl.eINSTANCE;
    const attr = new EAttributeImpl();
    attr.setDefaultValueLiteral('5');
    attr.setEType(createProxy(ecore.getEDataType(), URI.parse(`${ecore.getNsURI()}#//EInt`)) as never);
    expect(attr.getDefaultValue()).toBeUndefined();

    await set.resolveFeature(attr, ecore.getETypedElement_EType());

    expect(attr.getEType() === ecore.getEInt()).toBe(true);
    expect(attr.getDefaultValue()).toBe(5);
  });
});

describe('ResourceSet.resolveAll()', () => {
  it('replaces the proxies of an object and its contents and returns those it could not', async () => {
    const { set, proxy, holder, reader, favourite, read, shelf, list, titleOf } = openSet();
    const child = createInstanceOf(reader);
    child.eSet(favourite, proxy('b#Dune'));
    list(shelf).add(child);
    holder.eSet(favourite, proxy('b#Emma'));
    const missing = proxy('missing#Emma');
    list(read).addAll([proxy('b#Dune'), missing]);

    const unresolved = await set.resolveAll(holder);

    expect(titleOf(holder.eGet(favourite) as EObject)).toBe('Emma');
    expect(titleOf(child.eGet(favourite) as EObject)).toBe('Dune');
    expect(list(read).toArray().map(titleOf)).toEqual(['Dune', 'proxy']);
    expect(
      unresolved.map((u) => [u.holder === holder, u.feature.getName(), u.proxy === missing, u.error.message])
    ).toEqual([[true, 'read', true, "Cannot read 'mem:/missing'."]]);
  });

  it('replaces the proxies of every root of a resource', async () => {
    const { set, proxy, reader, favourite, titleOf } = openSet();
    const resource = set.createResource(URI.parse('mem:/a'));
    const first = createInstanceOf(reader);
    const second = createInstanceOf(reader);
    first.eSet(favourite, proxy('b#Dune'));
    second.eSet(favourite, proxy('b#Emma'));
    resource.getContents().addAll([first, second]);

    expect(messagesOf(await set.resolveAll(resource))).toEqual([]);

    expect(titleOf(first.eGet(favourite) as EObject)).toBe('Dune');
    expect(titleOf(second.eGet(favourite) as EObject)).toBe('Emma');
  });

  it('replaces proxies into a registered package and skips references with resolveProxies false', async () => {
    const { set, proxy, holder, pinned, list } = openSet();
    const ecore = EcorePackageImpl.eINSTANCE;
    const attr = new EAttributeImpl();
    attr.setEType(createProxy(ecore.getEDataType(), URI.parse(`${ecore.getNsURI()}#//EInt`)) as never);
    const dune = proxy('b#Dune');
    list(pinned).add(dune);

    expect(messagesOf(await set.resolveAll(attr))).toEqual([]);
    expect(messagesOf(await set.resolveAll(holder))).toEqual([]);

    expect(attr.getEType() === ecore.getEInt()).toBe(true);
    expect(list(pinned).get(0) === dune).toBe(true);
  });

  it('reports a containment proxy and a proxy for an object of another type', async () => {
    const { set, proxy, holder, favourite, shelf, list } = openSet();
    holder.eSet(favourite, proxy('b#Nature'));
    list(shelf).add(proxy('b#Dune'));

    const unresolved = await set.resolveAll(holder);

    expect(unresolved.map((u) => [u.feature.getName(), u.error.message])).toEqual([
      ['favourite', "The proxy 'mem:/b#Nature' in 'favourite' stands for a Journal, not a Book."],
      ['shelf', "The proxy 'mem:/b#Dune' in 'shelf' is held by a containment reference; these are not replaced."],
    ]);
  });
});
