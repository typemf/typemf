import {
  DynamicEFactoryImpl,
  EAttributeImpl,
  EClass,
  EClassImpl,
  EcorePackageImpl,
  EList,
  EObject,
  EPackageImpl,
  EPackageRegistryImpl,
  EReferenceImpl,
  Resource,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { registerXmiFormat } from '@typemf/xmi';
import { describe, expect, it } from 'vitest';
import { EditRelay } from '../edit-relay.js';
import { handleApplyEditRequest } from '../handle-apply-edit-request.js';
import { isApplyEditRequest } from '../host-message-protocol.js';
import { ObjectIdMap } from '../object-id-map.js';
import { registerHostProtocol, uriForId } from '../snapshot-serializer.js';
import { snapshotObject } from '../snapshot-object.js';
import { WebviewObjectRegistry } from '../webview-object-registry.js';

const ecore = EcorePackageImpl.eINSTANCE;

class InMemoryUriConverter implements UriConverter {
  constructor(private readonly text: string) {}
  canHandle(uri: URI): boolean {
    return uri.getScheme() === 'mem';
  }
  async readBinary(): Promise<Uint8Array> {
    return new TextEncoder().encode(this.text);
  }
  async writeBinary(): Promise<void> {}
  async exists(): Promise<boolean> {
    return true;
  }
}

class LiveHostUriConverter implements UriConverter {
  constructor(private readonly hostIds: ObjectIdMap) {}
  canHandle(uri: URI): boolean {
    return uri.getScheme() === 'typemf-host';
  }
  async readBinary(uri: URI): Promise<Uint8Array> {
    const obj = this.hostIds.objectFor(uri.getPath().replace(/^\//, ''));
    if (!obj) throw new Error(`no object known for '${uri.toString()}'`);
    return new TextEncoder().encode(JSON.stringify(snapshotObject(obj, this.hostIds)));
  }
  async writeBinary(): Promise<void> {
    throw new Error('not supported');
  }
  async exists(uri: URI): Promise<boolean> {
    return this.hostIds.objectFor(uri.getPath().replace(/^\//, '')) !== undefined;
  }
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

/** `Library.notes: EString[*]` with `unique="false"`, `Library.tags: EString[*]` unique. */
function buildNotesPackage(): EPackageImpl {
  const library = new EClassImpl();
  library.setName('Library');
  const notes = new EAttributeImpl();
  notes.setName('notes');
  notes.setEType(ecore.getEString());
  notes.setUpperBound(-1);
  notes.setUnique(false);
  notes.setFeatureID(0);
  library.getEStructuralFeatures().add(notes);
  const tags = new EAttributeImpl();
  tags.setName('tags');
  tags.setEType(ecore.getEString());
  tags.setUpperBound(-1);
  tags.setFeatureID(1);
  library.getEStructuralFeatures().add(tags);

  const pkg = new EPackageImpl();
  pkg.setName('notes');
  pkg.setNsURI('https://example.org/notes');
  pkg.setNsPrefix('notes');
  pkg.getEClassifiers().add(library);
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  return pkg;
}

/**
 * `Library.books` and `Library.writers` (containments), and `Book.writers: Writer[*]` with the
 * opposite `Writer.books: Book[*]`.
 */
function buildWritersPackage(): EPackageImpl {
  const pkg = new EPackageImpl();
  pkg.setName('writers');
  pkg.setNsURI('https://example.org/writers');
  pkg.setNsPrefix('writers');
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  const newClass = (name: string): EClass => {
    const eClass = new EClassImpl();
    eClass.setName(name);
    pkg.getEClassifiers().add(eClass);
    return eClass;
  };
  const library = newClass('Library');
  const book = newClass('Book');
  const writer = newClass('Writer');
  const reference = (owner: EClass, name: string, type: EClass, id: number, containment = false) => {
    const ref = new EReferenceImpl();
    ref.setName(name);
    ref.setEType(type);
    ref.setUpperBound(-1);
    ref.setContainment(containment);
    ref.setFeatureID(id);
    owner.getEStructuralFeatures().add(ref);
    return ref;
  };
  reference(library, 'books', book, 0, true);
  reference(library, 'writers', writer, 1, true);
  const bookWriters = reference(book, 'writers', writer, 0);
  const writerBooks = reference(writer, 'books', book, 0);
  bookWriters.setEOpposite(writerBooks);
  writerBooks.setEOpposite(bookWriters);
  return pkg;
}

/** A host document and a webview copy of it; the host applies every relayed edit. */
async function openDocument(text: string, pkg: EPackageImpl) {
  const sent: unknown[] = [];
  const registry = new EPackageRegistryImpl();
  registry.register(ecore);
  registry.register(pkg);
  const hostSet = new ResourceSetImpl(registry);
  registerXmiFormat(hostSet.getResourceFactoryRegistry());
  hostSet.getUriConverterRegistry().register(new InMemoryUriConverter(text));
  const document = hostSet.createResource(URI.parse('mem:/library.xmi'))!;
  await document.load();
  expect(document.getErrors()).toEqual([]);
  const hostRoot = document.getContents().get(0);

  const hostIds = new ObjectIdMap();
  const editRelay: EditRelay = new EditRelay({
    postMessage: (m) => {
      sent.push(m);
      if (isApplyEditRequest(m)) editRelay.handleMessage(handleApplyEditRequest(m, { objectIds: hostIds }));
    },
  });
  const webviewRegistry = new WebviewObjectRegistry();
  const webviewSet = new ResourceSetImpl();
  registerHostProtocol(webviewSet.getResourceFactoryRegistry(), webviewRegistry, editRelay);
  webviewSet.getUriConverterRegistry().register(new LiveHostUriConverter(hostIds));
  const webviewRoot = (await webviewSet.getResource(uriForId(hostIds.idFor(hostRoot)), true))!.getContents().get(0);
  return {
    document,
    hostRoot,
    webviewRoot,
    /** The edits sent to the host so far. */
    sentEdits: () => sent.filter(isApplyEditRequest),
    /** Opens an object as the tree does when it is expanded or selected. */
    open: async (obj: EObject) => {
      const opened = obj.eIsProxy() ? await webviewSet.resolve(obj) : obj;
      await flushMicrotasks();
      return opened;
    },
  };
}

function listOf(obj: EObject, featureName: string): EList<unknown> {
  return obj.eGet(obj.eClass().getEStructuralFeature(featureName)!) as EList<unknown>;
}

/** The indexes in `all` of the elements of `list`: plain numbers, so a failure prints no objects. */
function indexesIn(list: EList<unknown>, all: readonly EObject[]): number[] {
  return list.toArray().map((item) => all.indexOf(item as EObject));
}

async function serialize(resource: Resource): Promise<string> {
  return new TextDecoder().decode(await resource.getSerializer().serialize(resource.getContents().toArray(), resource));
}

const DOCUMENT = (feature: string) =>
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<notes:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:notes="https://example.org/notes">\n' +
  `  <${feature}>a</${feature}>\n  <${feature}>b</${feature}>\n  <${feature}>a</${feature}>\n` +
  '</notes:Library>\n';

describe('editing an entry of a list with a duplicate', () => {
  for (const feature of ['notes', 'tags']) {
    it(`keeps the order when the last entry of '${feature}' is changed, as the entry editor does`, async () => {
      const { document, hostRoot, webviewRoot } = await openDocument(DOCUMENT(feature), buildNotesPackage());
      const list = listOf(webviewRoot, feature);
      expect(list.toArray()).toEqual(['a', 'b', 'a']);

      list.set(2, 'c');
      await flushMicrotasks();

      expect(list.toArray()).toEqual(['a', 'b', 'c']);
      expect(listOf(hostRoot, feature).toArray()).toEqual(['a', 'b', 'c']);
      expect(await serialize(document)).toContain(
        `<${feature}>a</${feature}><${feature}>b</${feature}><${feature}>c</${feature}>`
      );
    });

    it(`removes the entry of '${feature}' the remove button is on`, async () => {
      const { hostRoot, webviewRoot } = await openDocument(DOCUMENT(feature), buildNotesPackage());
      const list = listOf(webviewRoot, feature);

      list.removeAt(2);
      await flushMicrotasks();

      expect(list.toArray()).toEqual(['a', 'b']);
      expect(listOf(hostRoot, feature).toArray()).toEqual(['a', 'b']);
    });

    it(`replaces an entry of '${feature}' with removeAt() and addAt()`, async () => {
      const { hostRoot, webviewRoot } = await openDocument(DOCUMENT(feature), buildNotesPackage());
      const list = listOf(webviewRoot, feature);

      list.removeAt(2);
      list.addAt(2, 'c');
      await flushMicrotasks();

      expect(list.toArray()).toEqual(['a', 'b', 'c']);
      expect(listOf(hostRoot, feature).toArray()).toEqual(['a', 'b', 'c']);
    });

    it(`moves an entry of '${feature}'`, async () => {
      const { hostRoot, webviewRoot } = await openDocument(DOCUMENT(feature), buildNotesPackage());
      const list = listOf(webviewRoot, feature);

      list.move(1, 0);
      await flushMicrotasks();

      expect(list.toArray()).toEqual(['b', 'a', 'a']);
      expect(listOf(hostRoot, feature).toArray()).toEqual(['b', 'a', 'a']);
    });
  }
});

/**
 * Opens the writers, as the tree does when the library is expanded. The webview can only relay a
 * change of a reference to an object it has opened: it knows no host id for a proxy.
 */
async function openWriters(webviewRoot: EObject, open: (obj: EObject) => Promise<EObject>): Promise<EObject[]> {
  const writers: EObject[] = [];
  for (const writer of listOf(webviewRoot, 'writers').toArray() as EObject[]) writers.push(await open(writer));
  return writers;
}

describe('editing a reference list with an opposite', () => {
  const WRITERS =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<writers:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:writers="https://example.org/writers">\n' +
    '  <books writers="//@writers.0 //@writers.1"/>\n' +
    '  <writers books="//@books.0"/>\n' +
    '  <writers books="//@books.0"/>\n' +
    '  <writers/>\n' +
    '</writers:Library>\n';

  it('relays set() as one SET of the edited end, and the host updates both ends', async () => {
    const { hostRoot, webviewRoot, open, sentEdits } = await openDocument(WRITERS, buildWritersPackage());
    const [, , third] = await openWriters(webviewRoot, open);
    const book = await open(listOf(webviewRoot, 'books').get(0) as EObject);

    (listOf(book, 'writers') as EList<EObject>).set(0, third!);
    await flushMicrotasks();

    expect(sentEdits().map((e) => [e.eventType, e.position])).toEqual([['SET', 0]]);
    const hostBook = listOf(hostRoot, 'books').get(0) as EObject;
    const hostWriters = listOf(hostRoot, 'writers').toArray() as EObject[];
    expect(indexesIn(listOf(hostBook, 'writers'), hostWriters)).toEqual([2, 1]);
    expect(listOf(hostWriters[0]!, 'books').size()).toBe(0);
    expect(indexesIn(listOf(hostWriters[2]!, 'books'), [hostBook])).toEqual([0]);
  });

  it('removes the entry at the position of the remove button', async () => {
    const { hostRoot, webviewRoot, open } = await openDocument(WRITERS, buildWritersPackage());
    await openWriters(webviewRoot, open);
    const book = await open(listOf(webviewRoot, 'books').get(0) as EObject);

    listOf(book, 'writers').removeAt(1);
    await flushMicrotasks();

    const hostBook = listOf(hostRoot, 'books').get(0) as EObject;
    const hostWriters = listOf(hostRoot, 'writers').toArray() as EObject[];
    expect(indexesIn(listOf(hostBook, 'writers'), hostWriters)).toEqual([0]);
    expect(listOf(hostWriters[1]!, 'books').size()).toBe(0);
  });
});
