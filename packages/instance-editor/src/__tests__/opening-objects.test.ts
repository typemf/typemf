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
import { handleCreateChildRequest } from '../handle-create-child-request.js';
import { isApplyEditRequest, isCreateChildRequest } from '../host-message-protocol.js';
import { ObjectIdMap } from '../object-id-map.js';
import { registerHostProtocol, resolveHostObject, uriForId } from '../snapshot-serializer.js';
import { snapshotObject } from '../snapshot-object.js';
import { WebviewObjectRegistry } from '../webview-object-registry.js';

const ecore = EcorePackageImpl.eINSTANCE;

/** Serves the host document's text under `mem:/<name>`. */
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

/** Serves a fresh snapshot of every object the host has an id for, as the extension does. */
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

/** `Library.books` (containment) with the opposite `Book.library`. */
function buildShelfPackage(): EPackageImpl {
  const library = new EClassImpl();
  library.setName('Library');
  const book = new EClassImpl();
  book.setName('Book');

  const title = new EAttributeImpl();
  title.setName('title');
  title.setEType(ecore.getEString());
  title.setFeatureID(0);
  book.getEStructuralFeatures().add(title);

  const books = new EReferenceImpl();
  books.setName('books');
  books.setEType(book);
  books.setUpperBound(-1);
  books.setContainment(true);
  books.setFeatureID(0);
  library.getEStructuralFeatures().add(books);

  const libraryRef = new EReferenceImpl();
  libraryRef.setName('library');
  libraryRef.setEType(library);
  libraryRef.setFeatureID(1);
  book.getEStructuralFeatures().add(libraryRef);

  books.setEOpposite(libraryRef);
  libraryRef.setEOpposite(books);

  const pkg = new EPackageImpl();
  pkg.setName('shelf');
  pkg.setNsURI('https://example.org/shelf');
  pkg.setNsPrefix('shelf');
  pkg.getEClassifiers().add(library);
  pkg.getEClassifiers().add(book);
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  return pkg;
}

/** A host document and a webview copy of it, connected as in the editor. */
async function openDocument(fileName: string, text: string, ...packages: EPackageImpl[]) {
  const registry = new EPackageRegistryImpl();
  registry.register(ecore);
  for (const pkg of packages) registry.register(pkg);
  const hostSet = new ResourceSetImpl(registry);
  registerXmiFormat(hostSet.getResourceFactoryRegistry());
  hostSet.getUriConverterRegistry().register(new InMemoryUriConverter(text));
  const document = hostSet.createResource(URI.parse(`mem:/${fileName}`))!;
  await document.load();
  expect(document.getErrors()).toEqual([]);
  const hostRoot = document.getContents().get(0);

  const hostIds = new ObjectIdMap();
  const sent: unknown[] = [];
  // Hands a request to create a child to the host's handler, as the extension does.
  const editRelay: EditRelay = new EditRelay({
    postMessage: (m) => {
      sent.push(m);
      if (isCreateChildRequest(m)) editRelay.handleMessage(handleCreateChildRequest(m, { objectIds: hostIds }));
    },
  });
  const webviewRegistry = new WebviewObjectRegistry();
  const webviewSet = new ResourceSetImpl();
  registerHostProtocol(webviewSet.getResourceFactoryRegistry(), webviewRegistry, editRelay);
  webviewSet.getUriConverterRegistry().register(new LiveHostUriConverter(hostIds));

  const before = await serialize(document);
  const webviewRoot = (await webviewSet.getResource(uriForId(hostIds.idFor(hostRoot)), true))!.getContents().get(0);

  return {
    hostRoot,
    hostIds,
    webviewSet,
    webviewRoot,
    /** Adds a new child of class `hostEClass` to `owner.<featureName>`, as **+ Add** does. */
    addChild: async (owner: EObject, featureName: string, hostEClass: EClass) => {
      const feature = owner.eClass().getEStructuralFeature(featureName)!;
      const ownerId = webviewRegistry.hostIdFor(owner)!;
      const childId = await editRelay.createChild(
        ownerId,
        webviewRegistry.hostIdFor(feature)!,
        hostIds.idFor(hostEClass)
      );
      const child = (await webviewSet.getResource(uriForId(childId), true))!.getContents().get(0);
      editRelay.suppressNext(owner);
      (owner.eGet(feature) as EList<EObject>).add(child);
      await flushMicrotasks();
      return child;
    },
    /** The edits sent to the host so far. */
    sentEdits: () => sent.filter(isApplyEditRequest),
    /** Opens an object as the tree does when it is expanded or selected. */
    open: async (obj: EObject) => {
      const opened = obj.eIsProxy() ? await webviewSet.resolve(obj) : obj;
      await flushMicrotasks();
      return opened;
    },
    /** What opening sent to the host, and whether the host document is unchanged. */
    expectUnchanged: async () => {
      await flushMicrotasks();
      expect(sent.filter(isApplyEditRequest)).toEqual([]);
      expect(await serialize(document)).toBe(before);
    },
  };
}

async function serialize(resource: Resource): Promise<string> {
  return new TextDecoder().decode(await resource.getSerializer().serialize(resource.getContents().toArray(), resource));
}

function names(list: Iterable<EObject>): string[] {
  return [...list].map((obj) => (obj.eIsProxy() ? '(proxy)' : String(obj.eGet(ecore.getENamedElement_Name()))));
}

const HEADER =
  'xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
  'xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"';

/**
 * A library whose author wrote both its books: `Book.authors` (upper bound `upperBound`) is the
 * opposite of the many-valued `Author.books`, neither a containment.
 */
async function openAuthorAndBooks(upperBound: number) {
  const shelf = buildShelfPackage();
  const library = shelf.getEClassifier('Library') as EClass;
  const book = shelf.getEClassifier('Book') as EClass;
  const author = new EClassImpl();
  author.setName('Author');
  shelf.getEClassifiers().add(author);

  const libraryAuthors = new EReferenceImpl();
  libraryAuthors.setName('authors');
  libraryAuthors.setEType(author);
  libraryAuthors.setContainment(true);
  libraryAuthors.setUpperBound(-1);
  libraryAuthors.setFeatureID(1);
  library.getEStructuralFeatures().add(libraryAuthors);

  const authors = new EReferenceImpl();
  authors.setName('authors');
  authors.setEType(author);
  authors.setUpperBound(upperBound);
  authors.setFeatureID(2);
  book.getEStructuralFeatures().add(authors);
  const books = new EReferenceImpl();
  books.setName('books');
  books.setEType(book);
  books.setUpperBound(-1);
  books.setFeatureID(0);
  author.getEStructuralFeatures().add(books);
  authors.setEOpposite(books);
  books.setEOpposite(authors);

  const editor = await openDocument(
    'opposites.xmi',
    `<shelf:Library ${HEADER} xmlns:shelf="https://example.org/shelf">` +
      '<authors books="//@books.0 //@books.1"/>' +
      '<books title="A" authors="//@authors.0"/><books title="B" authors="//@authors.0"/>' +
      '</shelf:Library>',
    shelf
  );
  const root = editor.webviewRoot;
  const proxiesOf = (name: string) => root.eGet(root.eClass().getEStructuralFeature(name)!) as EList<EObject>;
  return {
    ...editor,
    authorProxy: () => proxiesOf('authors').get(0),
    bookProxies: () => proxiesOf('books').toArray(),
    booksOf: (author: EObject) => author.eGet(author.eClass().getEStructuralFeature('books')!) as EList<EObject>,
    /** A book's authors, as a list for either upper bound. */
    authorsOf: (book: EObject): unknown[] => {
      const value = book.eGet(book.eClass().getEStructuralFeature('authors')!);
      return upperBound === 1 ? [value] : (value as EList<EObject>).toArray();
    },
  };
}

describe('opening objects in the webview', () => {
  it('leaves the annotations of an .ecore file in the document', async () => {
    const text =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<ecore:EPackage ${HEADER} name="numbers" nsURI="http://example.org/numbers" nsPrefix="numbers">` +
      `<eAnnotations source="http://example.org/notes"><details key="a" value="1"/></eAnnotations>` +
      `<eClassifiers xsi:type="ecore:EDataType" name="Ratio" instanceClassName="double">` +
      `<eAnnotations source="https://typemf.dev/generator"><details key="type" value="number"/></eAnnotations>` +
      `</eClassifiers>` +
      `</ecore:EPackage>`;
    const editor = await openDocument('numbers.ecore', text);

    const openAll = async (obj: EObject): Promise<void> => {
      const opened = await editor.open(obj);
      for (const child of [...opened.eContents()]) await openAll(child);
    };
    await openAll(editor.webviewRoot);

    await editor.expectUnchanged();
    expect((editor.webviewRoot.eGet(ecore.getEModelElement_EAnnotations()) as EList<EObject>).size()).toBe(1);
  });

  it('leaves books with a reference to their library in the library', async () => {
    const shelf = buildShelfPackage();
    const text =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<shelf:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:shelf="https://example.org/shelf">` +
      `<books title="A"/><books title="B"/>` +
      `</shelf:Library>`;
    const editor = await openDocument('library.xmi', text, shelf);

    const books = editor.webviewRoot.eGet(
      editor.webviewRoot.eClass().getEStructuralFeature('books')!
    ) as Iterable<EObject>;
    for (const book of [...books]) await editor.open(book);

    await editor.expectUnchanged();
    // Each book once, not once as a proxy and once more through its reference to the library.
    expect([...books]).toHaveLength(2);
  });

  it.each([1, -1])('keeps opposite list order when opening a reference with upper bound %s', async (upperBound) => {
    const editor = await openAuthorAndBooks(upperBound);
    const openedAuthor = await editor.open(editor.authorProxy());
    const authorBooks = editor.booksOf(openedAuthor);
    const [firstProxy, secondProxy] = authorBooks.toArray();
    expect(authorBooks.size()).toBe(2);

    const second = await editor.open(secondProxy!);
    expect(authorBooks.size()).toBe(2);
    expect(authorBooks.get(0)).toBe(firstProxy);
    expect(authorBooks.get(1)).toBe(second);
    const first = await editor.open(firstProxy!);
    expect(authorBooks.size()).toBe(2);
    expect(authorBooks.get(0)).toBe(first);
    expect(authorBooks.get(1)).toBe(second);

    for (const openedBook of [first, second]) {
      expect(editor.authorsOf(openedBook)).toHaveLength(1);
      expect(editor.authorsOf(openedBook)[0]).toBe(openedAuthor);
    }
    await editor.expectUnchanged();
  });

  it.each([1, -1])(
    'keeps opposite list order when opening the books before their author, upper bound %s',
    async (upperBound) => {
      const editor = await openAuthorAndBooks(upperBound);
      const [firstProxy, secondProxy] = editor.bookProxies();
      const first = await editor.open(firstProxy!);
      const second = await editor.open(secondProxy!);
      const openedAuthor = await editor.open(editor.authorProxy());

      const authorBooks = editor.booksOf(openedAuthor);
      expect(authorBooks.size()).toBe(2);
      expect(authorBooks.get(0)).toBe(first);
      expect(authorBooks.get(1)).toBe(second);
      // Each book's proxy for the author is replaced by the author, not joined by it.
      for (const openedBook of [first, second]) {
        expect(editor.authorsOf(openedBook)).toHaveLength(1);
        expect(editor.authorsOf(openedBook)[0]).toBe(openedAuthor);
      }
      await editor.expectUnchanged();
    }
  );

  it('leaves a feature in its class when a reference to it is followed first', async () => {
    const text =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<ecore:EPackage ${HEADER} name="tree" nsURI="http://example.org/tree" nsPrefix="tree">` +
      `<eAnnotations source="http://example.org/notes" references="#//Node/children"/>` +
      `<eClassifiers xsi:type="ecore:EClass" name="Node">` +
      `<eStructuralFeatures xsi:type="ecore:EAttribute" name="label" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString"/>` +
      `<eStructuralFeatures xsi:type="ecore:EReference" name="children" upperBound="-1" eType="#//Node" containment="true"/>` +
      `</eClassifiers>` +
      `</ecore:EPackage>`;
    const editor = await openDocument('tree.ecore', text);
    const hostAnnotation = (editor.hostRoot.eGet(ecore.getEModelElement_EAnnotations()) as EList<EObject>).get(0);
    const hostChildren = (hostAnnotation.eGet(ecore.getEAnnotation_References()) as EList<EObject>).get(0);

    await editor.open((editor.webviewRoot.eGet(ecore.getEModelElement_EAnnotations()) as EList<EObject>).get(0));
    // Following the reference, as the editor does: the outermost load is the feature itself.
    const children = await resolveHostObject(
      editor.webviewSet,
      ecore.getEReference(),
      editor.hostIds.idFor(hostChildren)
    );

    await editor.expectUnchanged();
    // The webview copy still matches the host, so later positional edits use the right indices.
    const node = children.eGet(ecore.getEStructuralFeature_EContainingClass()) as EClass | undefined;
    expect(node).toBeDefined();
    expect(names(node!.getEStructuralFeatures())).toEqual(['label', 'children']);
  });
});

describe('adding a child in the webview', () => {
  it('keeps a new annotation in its package', async () => {
    const text =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<ecore:EPackage ${HEADER} name="numbers" nsURI="http://example.org/numbers" nsPrefix="numbers"/>`;
    const editor = await openDocument('numbers.ecore', text);

    await editor.addChild(editor.webviewRoot, 'eAnnotations', ecore.getEAnnotation());

    expect(editor.sentEdits()).toEqual([]);
    expect((editor.hostRoot.eGet(ecore.getEModelElement_EAnnotations()) as EList<EObject>).size()).toBe(1);
    expect((editor.webviewRoot.eGet(ecore.getEModelElement_EAnnotations()) as EList<EObject>).size()).toBe(1);
  });

  it('keeps a new book with a reference to its library in the library', async () => {
    const shelf = buildShelfPackage();
    const text =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<shelf:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:shelf="https://example.org/shelf"/>`;
    const editor = await openDocument('library.xmi', text, shelf);
    const books = (root: EObject) => root.eGet(root.eClass().getEStructuralFeature('books')!) as EList<EObject>;

    await editor.addChild(editor.webviewRoot, 'books', shelf.getEClassifier('Book') as EClass);

    expect(editor.sentEdits()).toEqual([]);
    expect(books(editor.hostRoot).size()).toBe(1);
    expect(books(editor.webviewRoot).size()).toBe(1);
  });
});
