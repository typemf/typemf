import {
  createInstanceOf,
  EList,
  DynamicEFactoryImpl,
  EAttributeImpl,
  EcorePackageImpl,
  EClassImpl,
  EDataType,
  EDataTypeImpl,
  EPackageImpl,
  EReferenceImpl,
} from '@typemf/core';
import { encodeAttributeValue } from '@typemf/json';
import { describe, expect, it } from 'vitest';
import { ApplyEditRequest } from '../host-message-protocol.js';
import { handleApplyEditRequest } from '../handle-apply-edit-request.js';
import { ObjectIdMap } from '../object-id-map.js';
import { UndoableEdit } from '../undoable-edit.js';

void EcorePackageImpl.eINSTANCE;

function buildFixture() {
  const eString = new EDataTypeImpl();
  eString.setName('EString');

  const bookClass = new EClassImpl();
  bookClass.setName('Book');
  const titleAttr = new EAttributeImpl();
  titleAttr.setName('title');
  titleAttr.setEType(eString);
  titleAttr.setFeatureID(0);
  bookClass.getEStructuralFeatures().add(titleAttr);

  const libraryClass = new EClassImpl();
  libraryClass.setName('Library');
  const booksRef = new EReferenceImpl();
  booksRef.setName('books');
  booksRef.setEType(bookClass);
  booksRef.setContainment(true);
  booksRef.setUpperBound(-1);
  booksRef.setFeatureID(0);
  libraryClass.getEStructuralFeatures().add(booksRef);

  const pkg = new EPackageImpl();
  pkg.setName('library');
  pkg.setNsURI('https://example.com/library');
  pkg.getEClassifiers().add(bookClass);
  pkg.getEClassifiers().add(libraryClass);
  bookClass.setEPackage(pkg);
  libraryClass.setEPackage(pkg);
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());

  return { bookClass, libraryClass, titleAttr, booksRef };
}

describe('handleApplyEditRequest', () => {
  it('SET applies a primitive value', () => {
    const { bookClass, titleAttr } = buildFixture();
    const book = createInstanceOf(bookClass);
    const objectIds = new ObjectIdMap();
    const objectId = objectIds.idFor(book);
    const featureId = objectIds.idFor(titleAttr);

    const request: ApplyEditRequest = {
      type: 'typemf/applyEdit',
      requestId: 'r1',
      objectId,
      featureId,
      eventType: 'SET',
      value: { primitive: 'Dune' },
    };
    const response = handleApplyEditRequest(request, { objectIds });

    expect(response.type).toBe('typemf/applyEditResult');
    expect(book.eGet(titleAttr)).toBe('Dune');
  });

  it('UNSET clears a previously-set value', () => {
    const { bookClass, titleAttr } = buildFixture();
    const book = createInstanceOf(bookClass);
    book.eSet(titleAttr, 'Dune');
    const objectIds = new ObjectIdMap();
    const objectId = objectIds.idFor(book);
    const featureId = objectIds.idFor(titleAttr);

    const request: ApplyEditRequest = {
      type: 'typemf/applyEdit',
      requestId: 'r2',
      objectId,
      featureId,
      eventType: 'UNSET',
    };
    handleApplyEditRequest(request, { objectIds });

    expect(book.eIsSet(titleAttr)).toBe(false);
  });

  it('ADD appends a referenced object to a many-valued feature', () => {
    const { libraryClass, booksRef, bookClass } = buildFixture();
    const library = createInstanceOf(libraryClass);
    const book = createInstanceOf(bookClass);
    const objectIds = new ObjectIdMap();
    const libraryId = objectIds.idFor(library);
    const featureId = objectIds.idFor(booksRef);
    const bookId = objectIds.idFor(book);

    const request: ApplyEditRequest = {
      type: 'typemf/applyEdit',
      requestId: 'r3',
      objectId: libraryId,
      featureId,
      eventType: 'ADD',
      value: { ref: bookId },
    };
    handleApplyEditRequest(request, { objectIds });

    expect([...(library.eGet(booksRef) as Iterable<unknown>)]).toEqual([book]);
  });

  it('ADD with a position inserts at that index', () => {
    const { libraryClass, booksRef, bookClass } = buildFixture();
    const library = createInstanceOf(libraryClass);
    const book1 = createInstanceOf(bookClass);
    const book2 = createInstanceOf(bookClass);
    const book3 = createInstanceOf(bookClass);
    (library.eGet(booksRef) as { add(v: unknown): void }).add(book1);
    (library.eGet(booksRef) as { add(v: unknown): void }).add(book3);
    const objectIds = new ObjectIdMap();
    const libraryId = objectIds.idFor(library);
    const featureId = objectIds.idFor(booksRef);
    const book2Id = objectIds.idFor(book2);

    const request: ApplyEditRequest = {
      type: 'typemf/applyEdit',
      requestId: 'r4',
      objectId: libraryId,
      featureId,
      eventType: 'ADD',
      value: { ref: book2Id },
      position: 1,
    };
    handleApplyEditRequest(request, { objectIds });

    expect([...(library.eGet(booksRef) as Iterable<unknown>)]).toEqual([book1, book2, book3]);
  });

  it('REMOVE removes a referenced object from a many-valued feature', () => {
    const { libraryClass, booksRef, bookClass } = buildFixture();
    const library = createInstanceOf(libraryClass);
    const book1 = createInstanceOf(bookClass);
    const book2 = createInstanceOf(bookClass);
    (library.eGet(booksRef) as { add(v: unknown): void }).add(book1);
    (library.eGet(booksRef) as { add(v: unknown): void }).add(book2);
    const objectIds = new ObjectIdMap();
    const libraryId = objectIds.idFor(library);
    const featureId = objectIds.idFor(booksRef);
    const book1Id = objectIds.idFor(book1);

    const request: ApplyEditRequest = {
      type: 'typemf/applyEdit',
      requestId: 'r5',
      objectId: libraryId,
      featureId,
      eventType: 'REMOVE',
      value: { ref: book1Id },
    };
    handleApplyEditRequest(request, { objectIds });

    expect([...(library.eGet(booksRef) as Iterable<unknown>)]).toEqual([book2]);
  });

  it('returns an ApplyEditError for an unknown objectId', () => {
    const objectIds = new ObjectIdMap();
    const request: ApplyEditRequest = {
      type: 'typemf/applyEdit',
      requestId: 'r6',
      objectId: 'not-real',
      featureId: 'also-not-real',
      eventType: 'UNSET',
    };
    const response = handleApplyEditRequest(request, { objectIds });
    expect(response.type).toBe('typemf/applyEditError');
  });

  it('returns an ApplyEditError for an unknown featureId', () => {
    const { bookClass } = buildFixture();
    const book = createInstanceOf(bookClass);
    const objectIds = new ObjectIdMap();
    const objectId = objectIds.idFor(book);
    const request: ApplyEditRequest = {
      type: 'typemf/applyEdit',
      requestId: 'r7',
      objectId,
      featureId: 'not-real',
      eventType: 'UNSET',
    };
    const response = handleApplyEditRequest(request, { objectIds });
    expect(response.type).toBe('typemf/applyEditError');
  });

  it('returns an ApplyEditError for an unknown referenced id', () => {
    const { bookClass, titleAttr, libraryClass, booksRef } = buildFixture();
    const library = createInstanceOf(libraryClass);
    const objectIds = new ObjectIdMap();
    const libraryId = objectIds.idFor(library);
    const featureId = objectIds.idFor(booksRef);
    void bookClass;
    void titleAttr;

    const request: ApplyEditRequest = {
      type: 'typemf/applyEdit',
      requestId: 'r8',
      objectId: libraryId,
      featureId,
      eventType: 'ADD',
      value: { ref: 'never-existed' },
    };
    const response = handleApplyEditRequest(request, { objectIds });
    expect(response.type).toBe('typemf/applyEditError');
  });
});

/**
 * A `Library` whose non-unique `notes` of type `eType` (`EString` by default) holds `values`
 * (`a, b, a` by default), with a builder for requests to change it.
 */
function buildNotesFixture<T = string>(
  eType: EDataType = EcorePackageImpl.eINSTANCE.getEString(),
  values: T[] = ['a', 'b', 'a'] as T[]
) {
  const libraryClass = new EClassImpl();
  libraryClass.setName('Library');
  const notesAttr = new EAttributeImpl();
  notesAttr.setName('notes');
  notesAttr.setEType(eType);
  notesAttr.setUpperBound(-1);
  notesAttr.setUnique(false);
  notesAttr.setFeatureID(0);
  libraryClass.getEStructuralFeatures().add(notesAttr);
  const pkg = new EPackageImpl();
  pkg.setName('notes');
  pkg.setNsURI('https://example.com/notes');
  pkg.getEClassifiers().add(libraryClass);
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());

  const library = createInstanceOf(libraryClass);
  const notes = library.eGet(notesAttr) as EList<T>;
  notes.addAll(values);
  const objectIds = new ObjectIdMap();
  const request = (fields: Partial<ApplyEditRequest>): ApplyEditRequest => ({
    type: 'typemf/applyEdit',
    requestId: 'r',
    objectId: objectIds.idFor(library),
    featureId: objectIds.idFor(notesAttr),
    eventType: 'SET',
    ...fields,
  });
  /** `value` as the webview sends it. */
  const wire = (value: unknown) => ({ primitive: encodeAttributeValue(value, notesAttr) });
  return { notes, objectIds, request, wire };
}

describe('handleApplyEditRequest: list entries by position', () => {
  it('REMOVE with a position removes that entry, not the first equal one', () => {
    const { notes, objectIds, request } = buildNotesFixture();

    const response = handleApplyEditRequest(request({ eventType: 'REMOVE', value: { primitive: 'a' }, position: 2 }), {
      objectIds,
    });

    expect(response.type).toBe('typemf/applyEditResult');
    expect(notes.toArray()).toEqual(['a', 'b']);
  });

  it('REMOVE without a position removes the first equal entry', () => {
    const { notes, objectIds, request } = buildNotesFixture();

    handleApplyEditRequest(request({ eventType: 'REMOVE', value: { primitive: 'a' } }), { objectIds });

    expect(notes.toArray()).toEqual(['b', 'a']);
  });

  it('SET with a position replaces that entry of the list', () => {
    const { notes, objectIds, request } = buildNotesFixture();
    let edit: UndoableEdit | undefined;

    const response = handleApplyEditRequest(
      request({ eventType: 'SET', value: { primitive: 'c' }, oldValue: { primitive: 'a' }, position: 2 }),
      { objectIds },
      (e) => (edit = e)
    );

    expect(response.type).toBe('typemf/applyEditResult');
    expect(notes.toArray()).toEqual(['a', 'b', 'c']);
    edit!.undo();
    expect(notes.toArray()).toEqual(['a', 'b', 'a']);
    edit!.redo();
    expect(notes.toArray()).toEqual(['a', 'b', 'c']);
  });

  it('MOVE moves the entry from its former position', () => {
    const { notes, objectIds, request } = buildNotesFixture();

    const response = handleApplyEditRequest(
      request({ eventType: 'MOVE', value: { primitive: 'b' }, position: 0, oldPosition: 1 }),
      { objectIds }
    );

    expect(response.type).toBe('typemf/applyEditResult');
    expect(notes.toArray()).toEqual(['b', 'a', 'a']);
  });

  const mismatches: Array<[string, Partial<ApplyEditRequest>]> = [
    ['REMOVE of another value', { eventType: 'REMOVE', value: { primitive: 'b' }, position: 2 }],
    ['REMOVE past the end', { eventType: 'REMOVE', value: { primitive: 'a' }, position: 3 }],
    [
      'SET over another value',
      { eventType: 'SET', value: { primitive: 'c' }, oldValue: { primitive: 'b' }, position: 0 },
    ],
    ['SET without the replaced value', { eventType: 'SET', value: { primitive: 'c' }, position: 0 }],
    ['MOVE of another value', { eventType: 'MOVE', value: { primitive: 'a' }, position: 0, oldPosition: 1 }],
    ['MOVE without a former position', { eventType: 'MOVE', value: { primitive: 'a' }, position: 1 }],
  ];
  for (const [name, fields] of mismatches) {
    it(`refuses a ${name} and leaves the list unchanged`, () => {
      const { notes, objectIds, request } = buildNotesFixture();
      let recorded = false;

      const response = handleApplyEditRequest(request(fields), { objectIds }, () => (recorded = true));

      expect(response.type).toBe('typemf/applyEditError');
      expect(notes.toArray()).toEqual(['a', 'b', 'a']);
      expect(recorded).toBe(false);
    });
  }
});

describe('handleApplyEditRequest: list entries of values that are objects', () => {
  const ecore = EcorePackageImpl.eINSTANCE;
  const day = (d: number) => new Date(Date.UTC(2026, 0, d));

  it('REMOVE with a position removes an EDate entry the webview sent as text', () => {
    const { notes, objectIds, request, wire } = buildNotesFixture(ecore.getEDate(), [day(1), day(2), day(1)]);

    const response = handleApplyEditRequest(request({ eventType: 'REMOVE', value: wire(day(1)), position: 2 }), {
      objectIds,
    });

    expect(response.type).toBe('typemf/applyEditResult');
    expect(notes.toArray().map((d) => d.getTime())).toEqual([day(1).getTime(), day(2).getTime()]);
  });

  it('SET with a position replaces an EDate entry the webview sent as text', () => {
    const { notes, objectIds, request, wire } = buildNotesFixture(ecore.getEDate(), [day(1), day(2), day(1)]);

    const response = handleApplyEditRequest(
      request({ eventType: 'SET', value: wire(day(3)), oldValue: wire(day(1)), position: 2 }),
      { objectIds }
    );

    expect(response.type).toBe('typemf/applyEditResult');
    expect(notes.toArray().map((d) => d.getTime())).toEqual([day(1), day(2), day(3)].map((d) => d.getTime()));
  });

  it('names the expected and the found value of a refused ELong edit', () => {
    const { notes, objectIds, request, wire } = buildNotesFixture(ecore.getELong(), [5n]);

    const response = handleApplyEditRequest(request({ eventType: 'REMOVE', value: wire(7n), position: 0 }), {
      objectIds,
    });

    expect(response.type).toBe('typemf/applyEditError');
    expect((response as { message: string }).message).toMatch(/expected "7" there, the document holds "5"/);
    expect(notes.toArray()).toEqual([5n]);
  });

  it('names the found EDate of a refused edit', () => {
    const { objectIds, request, wire } = buildNotesFixture(ecore.getEDate(), [day(1)]);

    const response = handleApplyEditRequest(request({ eventType: 'REMOVE', value: wire(day(2)), position: 0 }), {
      objectIds,
    });

    expect((response as { message: string }).message).toContain(String(wire(day(1)).primitive));
  });
});
