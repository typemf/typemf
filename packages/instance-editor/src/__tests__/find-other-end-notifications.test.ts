import {
  createInstanceOf,
  DynamicEFactoryImpl,
  EcorePackageImpl,
  EClassImpl,
  EList,
  EObject,
  EOperationImpl,
  EPackageImpl,
  EParameterImpl,
  EReferenceImpl,
  Notification,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { findOtherEndNotifications } from '../find-other-end-notifications.js';

void EcorePackageImpl.eINSTANCE;

/** Records the notifications of `objects`, in the order they fire. */
function record(...objects: EObject[]): Notification[] {
  const notifications: Notification[] = [];
  for (const obj of objects) obj.onDidChange((n) => notifications.push(n));
  return notifications;
}

/** Book.authors and Author.books, opposites of each other, neither a containment. */
function buildManyToMany() {
  const bookClass = new EClassImpl();
  bookClass.setName('Book');
  const authorClass = new EClassImpl();
  authorClass.setName('Author');
  const authors = new EReferenceImpl();
  authors.setName('authors');
  authors.setEType(authorClass);
  authors.setUpperBound(-1);
  const books = new EReferenceImpl();
  books.setName('books');
  books.setEType(bookClass);
  books.setUpperBound(-1);
  authors.setEOpposite(books);
  books.setEOpposite(authors);
  bookClass.getEStructuralFeatures().add(authors);
  authorClass.getEStructuralFeatures().add(books);
  const pkg = new EPackageImpl();
  pkg.setName('library');
  pkg.setNsURI('https://example.com/other-ends');
  pkg.getEClassifiers().addAll([bookClass, authorClass]);
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  return { book: createInstanceOf(bookClass), author: createInstanceOf(authorClass), authors };
}

describe('findOtherEndNotifications', () => {
  it('picks the eOperation back-link, not the eParameters change, when adding or removing a parameter', () => {
    const operation = new EOperationImpl();
    const parameter = new EParameterImpl();
    const notifications = record(operation, parameter);

    operation.getEParameters().add(parameter);
    operation.getEParameters().remove(parameter);

    expect(notifications.map((n) => `${n.eventType} ${n.feature?.getName()}`)).toEqual([
      'SET eOperation',
      'ADD eParameters',
      'SET eOperation',
      'REMOVE eParameters',
    ]);
    expect([...findOtherEndNotifications(notifications)].sort()).toEqual([0, 2]);
  });

  it('picks the earlier end of a link between two non-containment references', () => {
    const { book, author, authors } = buildManyToMany();
    const notifications = record(book, author);

    (book.eGet(authors) as EList<EObject>).add(author);

    expect(notifications.map((n) => `${n.eventType} ${n.feature?.getName()}`)).toEqual(['ADD books', 'ADD authors']);
    expect([...findOtherEndNotifications(notifications)]).toEqual([0]);
  });

  it('pairs a merged SET of a moved child with both the old container’s REMOVE and the new one’s ADD (#102)', () => {
    const [from, to] = [new EOperationImpl(), new EOperationImpl()];
    const parameter = new EParameterImpl();
    from.getEParameters().add(parameter);
    const notifications = record(from, to, parameter);

    to.getEParameters().add(parameter);

    expect(notifications.map((n) => `${n.eventType} ${n.feature?.getName()}`)).toEqual([
      'REMOVE eParameters',
      'SET eOperation',
      'ADD eParameters',
    ]);
    expect(notifications[1]!.oldValue).toBe(from);
    expect(notifications[1]!.newValue).toBe(to);
    expect([...findOtherEndNotifications(notifications)]).toEqual([1]);
  });

  it('picks nothing in changes to unrelated objects', () => {
    const operation = new EOperationImpl();
    const notifications = record(operation);

    operation.getEParameters().add(new EParameterImpl());
    operation.getEParameters().add(new EParameterImpl());

    expect(findOtherEndNotifications(notifications).size).toBe(0);
  });
});
