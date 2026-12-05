import {
  createInstanceOf,
  DynamicEFactoryImpl,
  EAttributeImpl,
  EClassImpl,
  EcorePackageImpl,
  EList,
  EObject,
  EPackageImpl,
  Notification,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { expandManyNotification } from '../expand-many-notification.js';

const ecore = EcorePackageImpl.eINSTANCE;

/** A `Library` with the unique `tags` and the non-unique `notes`, both `EString[*]`. */
function buildLibrary() {
  const library = new EClassImpl();
  library.setName('Library');
  const attr = (name: string, id: number, unique: boolean) => {
    const a = new EAttributeImpl();
    a.setName(name);
    a.setEType(ecore.getEString());
    a.setUpperBound(-1);
    a.setUnique(unique);
    a.setFeatureID(id);
    library.getEStructuralFeatures().add(a);
    return a;
  };
  const tags = attr('tags', 0, true);
  const notes = attr('notes', 1, false);
  const pkg = new EPackageImpl();
  pkg.setName('lib');
  pkg.setNsURI('https://example.org/lib');
  pkg.getEClassifiers().add(library);
  library.setEPackage(pkg);
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  const obj = createInstanceOf(library);
  return {
    obj,
    tags: obj.eGet(tags) as EList<string>,
    notes: obj.eGet(notes) as EList<string>,
  };
}

/** The notifications of `obj`, expanded when they are delivered, as `EditRelay.attachTo` does. */
function expandAtDelivery(obj: EObject): string[] {
  const expanded: string[] = [];
  obj.onDidChange((n) => {
    const list = obj.eGet(n.feature!) as EList<unknown>;
    for (const e of expandManyNotification(n, list)) expanded.push(show(e));
  });
  return expanded;
}

function show(n: Notification): string {
  return `${n.eventType} old=${String(n.oldValue)} new=${String(n.newValue)} pos=${n.position} wasSet=${n.wasSet}`;
}

function notification(
  eventType: Notification['eventType'],
  oldValue: unknown,
  newValue: unknown,
  position: number | undefined,
  wasSet: boolean
): Notification {
  const { obj } = buildLibrary();
  return {
    eventType,
    notifier: obj,
    feature: obj.eClass().getEStructuralFeature('tags'),
    oldValue,
    newValue,
    position,
    wasSet,
  };
}

describe('expandManyNotification (#102)', () => {
  it('expands an ADD_MANY on a unique list into one ADD per added element', () => {
    const { obj, tags } = buildLibrary();
    tags.add('p');
    const expanded = expandAtDelivery(obj);
    tags.addAll(['p', 'q', 'r']);
    expect(expanded).toEqual([
      'ADD old=undefined new=q pos=1 wasSet=true',
      'ADD old=undefined new=r pos=2 wasSet=true',
    ]);
  });

  it('takes the added elements from the list, not from newValue: notes.addAll(notes) adds two', () => {
    const { obj, notes } = buildLibrary();
    notes.addAll(['a', 'b']);
    const expanded = expandAtDelivery(obj);
    notes.addAll(notes);
    expect(notes.toArray()).toEqual(['a', 'b', 'a', 'b']);
    expect(expanded).toEqual([
      'ADD old=undefined new=a pos=2 wasSet=true',
      'ADD old=undefined new=b pos=3 wasSet=true',
    ]);
  });

  it('keeps wasSet of the first expanded notification; the later ones are true', () => {
    const { obj, tags } = buildLibrary();
    const expanded = expandAtDelivery(obj);
    tags.addAll(['p', 'q']);
    expect(expanded).toEqual([
      'ADD old=undefined new=p pos=0 wasSet=false',
      'ADD old=undefined new=q pos=1 wasSet=true',
    ]);
  });

  it('expands a REMOVE_MANY from clear into REMOVEs at 0', () => {
    const { obj, tags } = buildLibrary();
    tags.addAll(['p', 'q', 'r']);
    const expanded = expandAtDelivery(obj);
    tags.clear();
    expect(expanded).toEqual([
      'REMOVE old=p new=undefined pos=0 wasSet=true',
      'REMOVE old=q new=undefined pos=0 wasSet=true',
      'REMOVE old=r new=undefined pos=0 wasSet=true',
    ]);
  });

  it('expands a REMOVE_MANY from removeAll into REMOVEs at the positions as they are when each is removed', () => {
    const { obj, tags } = buildLibrary();
    tags.addAll(['a', 'b', 'c', 'd']);
    const expanded = expandAtDelivery(obj);
    tags.removeAll(['d', 'b']);
    expect(expanded).toEqual([
      'REMOVE old=b new=undefined pos=1 wasSet=true',
      'REMOVE old=d new=undefined pos=2 wasSet=true',
    ]);
  });

  it('expands a merged REMOVE_MANY by its positions, never by its own position (M1)', () => {
    const merged = notification('REMOVE_MANY', ['c1', 'c2', 'c4'], [0, 1, 3], 1, true);
    expect(expandManyNotification(merged, undefined).map(show)).toEqual([
      'REMOVE old=c1 new=undefined pos=0 wasSet=true',
      'REMOVE old=c2 new=undefined pos=0 wasSet=true',
      'REMOVE old=c4 new=undefined pos=1 wasSet=true',
    ]);
  });

  it('expands an empty REMOVE_MANY to nothing', () => {
    const { obj, tags } = buildLibrary();
    const expanded = expandAtDelivery(obj);
    tags.clear();
    expect(expanded).toEqual([]);
  });

  it('passes other notifications through', () => {
    const set = notification('SET', 'a', 'b', 0, true);
    expect(expandManyNotification(set, undefined)).toEqual([set]);
  });
});
