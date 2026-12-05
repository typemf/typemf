import {
  createInstanceOf,
  DynamicEFactoryImpl,
  EAttributeImpl,
  EClassImpl,
  EcorePackageImpl,
  EDataType,
  EList,
  EObject,
  EPackageImpl,
  EReferenceImpl,
  EStructuralFeature,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { EditRelay } from '../edit-relay.js';
import { handleApplyEditRequest } from '../handle-apply-edit-request.js';
import { ApplyEditRequest, isApplyEditRequest, isEditRelayFailedMessage } from '../host-message-protocol.js';
import { ObjectIdMap } from '../object-id-map.js';
import { WebviewObjectRegistry } from '../webview-object-registry.js';

const ecore = EcorePackageImpl.eINSTANCE;

/**
 * Book: count EInt, label EString (default 'none'), reviewer Writer, notes EString[*] (not
 * unique), authors Writer[*] <-> Writer.writes, mainAuthor Writer <-> Writer.main.
 */
function buildMetamodel() {
  const book = new EClassImpl();
  book.setName('Book');
  const writer = new EClassImpl();
  writer.setName('Writer');
  const own = <F extends EAttributeImpl | EReferenceImpl>(owner: EClassImpl, feature: F, name: string, id: number) => {
    feature.setName(name);
    feature.setFeatureID(id);
    owner.getEStructuralFeatures().add(feature);
    return feature;
  };
  const attr = (name: string, id: number, type: EDataType, many = false) => {
    const a = new EAttributeImpl();
    a.setEType(type);
    if (many) a.setUpperBound(-1);
    return own(book, a, name, id);
  };
  const ref = (owner: EClassImpl, name: string, id: number, type: EClassImpl, many = false) => {
    const r = new EReferenceImpl();
    r.setEType(type);
    if (many) r.setUpperBound(-1);
    return own(owner, r, name, id);
  };
  attr('count', 0, ecore.getEInt());
  attr('label', 1, ecore.getEString()).setDefaultValueLiteral('none');
  ref(book, 'reviewer', 2, writer);
  attr('notes', 3, ecore.getEString(), true).setUnique(false);
  const authors = ref(book, 'authors', 4, writer, true);
  const writes = ref(writer, 'writes', 0, book, true);
  authors.setEOpposite(writes);
  writes.setEOpposite(authors);
  const mainAuthor = ref(book, 'mainAuthor', 5, writer);
  const main = ref(writer, 'main', 1, book, true);
  mainAuthor.setEOpposite(main);
  main.setEOpposite(mainAuthor);
  const pkg = new EPackageImpl();
  pkg.setName('lib');
  pkg.setNsURI('https://example.org/lib');
  pkg.getEClassifiers().addAll([book, writer]);
  book.setEPackage(pkg);
  writer.setEPackage(pkg);
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  return { book, writer };
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

/**
 * A host model and a webview copy of it, built side by side (the metamodel is shared), with every
 * webview object attached to the relay as reconstruction does. `make` creates a pair; `both`
 * applies the same setup to the host object and its copy, before the relay listens.
 */
function connect() {
  const { book, writer } = buildMetamodel();
  const hostIds = new ObjectIdMap();
  const sent: unknown[] = [];
  const editRelay = new EditRelay({ postMessage: (m) => sent.push(m) });
  const registry = new WebviewObjectRegistry();
  for (const feature of [...book.getEStructuralFeatures(), ...writer.getEStructuralFeatures()]) {
    registry.record(feature, hostIds.idFor(feature));
  }
  const pairs: Array<{ host: EObject; web: EObject }> = [];
  const hostOf = (web: unknown): unknown => pairs.find((p) => p.web === web)?.host ?? web;
  return {
    make: (kind: 'Book' | 'Writer') => {
      const eClass = kind === 'Book' ? book : writer;
      const pair = { host: createInstanceOf(eClass), web: createInstanceOf(eClass) };
      pairs.push(pair);
      registry.record(pair.web, hostIds.idFor(pair.host));
      return pair;
    },
    /** Sets `feature` of both objects of `pair`, mapping webview values to host values. */
    both: (pair: { host: EObject; web: EObject }, name: string, value: unknown) => {
      const feature = pair.web.eClass().getEStructuralFeature(name)!;
      pair.web.eSet(feature, value);
      pair.host.eSet(feature, Array.isArray(value) ? value.map(hostOf) : hostOf(value));
    },
    attach: () => {
      for (const { web } of pairs) editRelay.attachTo(web, registry);
    },
    /** Relays what the webview changed, then applies every request to the host. */
    relayed: async (): Promise<ApplyEditRequest[]> => {
      await flushMicrotasks();
      expect(sent.filter(isEditRelayFailedMessage)).toEqual([]);
      const requests = sent.filter(isApplyEditRequest);
      sent.length = 0;
      for (const request of requests) {
        expect(handleApplyEditRequest(request, { objectIds: hostIds }).type).toBe('typemf/applyEditResult');
      }
      return requests;
    },
    feature: (obj: EObject, name: string): EStructuralFeature => obj.eClass().getEStructuralFeature(name)!,
    idOf: (host: EObject) => hostIds.idFor(host),
  };
}

const summary = (request: ApplyEditRequest) =>
  `${request.eventType} ${JSON.stringify(request.value)} ${request.position ?? '-'}`;

describe('EditRelay: eUnset in the webview reaches the host as UNSET (#102)', () => {
  it('of a dynamic EInt attribute: UNSET, not SET 0, and the host object is unset', async () => {
    const c = connect();
    const b = c.make('Book');
    c.both(b, 'count', 5);
    c.attach();
    b.web.eUnset(c.feature(b.web, 'count'));
    const requests = await c.relayed();
    expect(requests.map((r) => r.eventType)).toEqual(['UNSET']);
    expect(b.host.eIsSet(c.feature(b.host, 'count'))).toBe(false);
  });

  it('of an attribute with a default value literal: UNSET', async () => {
    const c = connect();
    const b = c.make('Book');
    c.both(b, 'label', 'x');
    c.attach();
    b.web.eUnset(c.feature(b.web, 'label'));
    expect((await c.relayed()).map((r) => r.eventType)).toEqual(['UNSET']);
    expect(b.host.eIsSet(c.feature(b.host, 'label'))).toBe(false);
  });

  it('of a reference: UNSET', async () => {
    const c = connect();
    const b = c.make('Book');
    const w = c.make('Writer');
    c.both(b, 'reviewer', w.web);
    c.attach();
    b.web.eUnset(c.feature(b.web, 'reviewer'));
    expect((await c.relayed()).map((r) => r.eventType)).toEqual(['UNSET']);
    expect(b.host.eGet(c.feature(b.host, 'reviewer'))).toBeUndefined();
  });

  // eSet of the default (0, 'none') leaves a dynamic attribute unset, as EMF (#51), so there is
  // nothing to unset, and both sides stay unset.
  it('of an EInt attribute set to its default 0 sends nothing, and both objects stay unset', async () => {
    const c = connect();
    const b = c.make('Book');
    c.both(b, 'count', 0);
    c.attach();
    b.web.eUnset(c.feature(b.web, 'count'));
    expect(await c.relayed()).toEqual([]);
    expect(b.host.eIsSet(c.feature(b.host, 'count'))).toBe(false);
    expect(b.web.eIsSet(c.feature(b.web, 'count'))).toBe(false);
  });

  it("of an attribute set to its default literal 'none' sends nothing, and both objects stay unset", async () => {
    const c = connect();
    const b = c.make('Book');
    c.both(b, 'label', 'none');
    c.attach();
    b.web.eUnset(c.feature(b.web, 'label'));
    expect(await c.relayed()).toEqual([]);
    expect(b.host.eIsSet(c.feature(b.host, 'label'))).toBe(false);
  });

  it('eSet of the default on a dynamic object unsets it, and reaches the host as UNSET (#51)', async () => {
    const c = connect();
    const b = c.make('Book');
    c.both(b, 'count', 5);
    c.attach();
    b.web.eSet(c.feature(b.web, 'count'), 0);
    expect((await c.relayed()).map((r) => r.eventType)).toEqual(['UNSET']);
    expect(b.host.eIsSet(c.feature(b.host, 'count'))).toBe(false);
    expect(b.host.eGet(c.feature(b.host, 'count'))).toBe(0);
  });
});

describe('EditRelay: a touch SET is not relayed (#102, Q-102-16 a)', () => {
  it('eSet of the value an attribute or a reference already has sends nothing to the host', async () => {
    const c = connect();
    const b = c.make('Book');
    const w = c.make('Writer');
    c.both(b, 'count', 5);
    c.both(b, 'reviewer', w.web);
    c.attach();
    const received: string[] = [];
    b.web.onDidChange((n) => received.push(n.eventType));
    b.web.eSet(c.feature(b.web, 'count'), 5);
    b.web.eSet(c.feature(b.web, 'reviewer'), w.web);
    expect(received).toEqual(['SET', 'SET']); // the webview itself still hears them
    expect(await c.relayed()).toEqual([]);
  });

  // The bigint field commits undefined on every blur of an empty field.
  it('eSet(f, undefined) of an unset attribute or reference sends nothing to the host', async () => {
    const c = connect();
    const b = c.make('Book');
    c.attach();
    const received: string[] = [];
    b.web.onDidChange((n) => received.push(`${n.eventType} ${String(n.wasSet)}`));
    b.web.eSet(c.feature(b.web, 'count'), undefined);
    b.web.eSet(c.feature(b.web, 'reviewer'), undefined);
    expect(received).toEqual(['SET false', 'SET false']);
    expect(await c.relayed()).toEqual([]);
  });

  // 'label' has a default its type lacks: eSet(label, undefined) keeps it set without a value, as
  // EMF's NIL (#51), so it is a change, and the host ends in the same state.
  it('eSet(f, undefined) of an attribute with a default of its own reaches the host as SET (#51)', async () => {
    const c = connect();
    const b = c.make('Book');
    c.attach();
    b.web.eSet(c.feature(b.web, 'label'), undefined);
    expect((await c.relayed()).map((r) => r.eventType)).toEqual(['SET']);
    expect(b.host.eIsSet(c.feature(b.host, 'label'))).toBe(true);
    expect(b.host.eGet(c.feature(b.host, 'label'))).toBeUndefined();
  });

  it('eUnset of an already unset attribute with a default sends nothing to the host', async () => {
    const c = connect();
    const b = c.make('Book');
    c.attach();
    const received: string[] = [];
    b.web.onDidChange((n) => received.push(`${n.eventType} ${String(n.newValue)} ${String(n.wasSet)}`));
    b.web.eUnset(c.feature(b.web, 'count'));
    b.web.eUnset(c.feature(b.web, 'label'));
    expect(received).toEqual(['SET 0 false', 'SET none false']);
    expect(await c.relayed()).toEqual([]);
  });

  it('a SET in a list of the element already there is still relayed', async () => {
    const c = connect();
    const b = c.make('Book');
    c.both(b, 'notes', ['x']);
    c.attach();
    (b.web.eGet(c.feature(b.web, 'notes')) as EList<string>).set(0, 'x');
    expect((await c.relayed()).map((r) => r.eventType)).toEqual(['SET']);
  });
});

describe('EditRelay: bulk list operations reach the host element by element (#102)', () => {
  it('addAll relays one ADD per element, with positions', async () => {
    const c = connect();
    const b = c.make('Book');
    c.both(b, 'notes', ['x']);
    c.attach();
    (b.web.eGet(c.feature(b.web, 'notes')) as EList<string>).addAll(['a', 'b']);
    expect((await c.relayed()).map(summary)).toEqual(['ADD {"primitive":"a"} 1', 'ADD {"primitive":"b"} 2']);
    expect((b.host.eGet(c.feature(b.host, 'notes')) as EList<string>).toArray()).toEqual(['x', 'a', 'b']);
  });

  it('clear of a list with opposites relays the owner’s removals only', async () => {
    const c = connect();
    const w = c.make('Writer');
    const [b1, b2] = [c.make('Book'), c.make('Book')];
    c.both(w, 'writes', [b1.web, b2.web]);
    c.attach();
    (w.web.eGet(c.feature(w.web, 'writes')) as EList<EObject>).clear();
    const requests = await c.relayed();
    expect(requests.map((r) => `${r.objectId} ${summary(r)}`)).toEqual([
      `${c.idOf(w.host)} REMOVE {"ref":"${c.idOf(b1.host)}"} 0`,
      `${c.idOf(w.host)} REMOVE {"ref":"${c.idOf(b2.host)}"} 0`,
    ]);
    expect((w.host.eGet(c.feature(w.host, 'writes')) as EList<EObject>).size()).toBe(0);
    expect((b1.host.eGet(c.feature(b1.host, 'authors')) as EList<EObject>).size()).toBe(0);
  });

  it('a one-to-many addAll taking elements from another owner relays only the edited list’s ADDs', async () => {
    const c = connect();
    const [w1, w2] = [c.make('Writer'), c.make('Writer')];
    const [b1, b2] = [c.make('Book'), c.make('Book')];
    c.both(w1, 'main', [b1.web, b2.web]);
    c.attach();
    (w2.web.eGet(c.feature(w2.web, 'main')) as EList<EObject>).addAll([b1.web, b2.web]);
    const requests = await c.relayed();
    expect(requests.map((r) => `${r.objectId} ${summary(r)}`)).toEqual([
      `${c.idOf(w2.host)} ADD {"ref":"${c.idOf(b1.host)}"} 0`,
      `${c.idOf(w2.host)} ADD {"ref":"${c.idOf(b2.host)}"} 1`,
    ]);
    expect((w1.host.eGet(c.feature(w1.host, 'main')) as EList<EObject>).size()).toBe(0);
    expect((w2.host.eGet(c.feature(w2.host, 'main')) as EList<EObject>).toArray()).toEqual([b1.host, b2.host]);
  });
});
