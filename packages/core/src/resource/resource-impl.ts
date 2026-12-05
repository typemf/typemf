import { EList } from '../metamodel/types/EList.js';
import { EObject } from '../metamodel/types/EObject.js';
import { BasicEList } from '../metamodel/impl/BasicEList.js';
import { EObjectImpl } from '../metamodel/impl/EObjectImpl.js';
import { runInNotificationChain } from '../metamodel/impl/NotificationChain.js';
import { Diagnostic } from './diagnostic.js';
import { EObjectSerializer } from './serializer.js';
import { Resource } from './resource.js';
import { ResourceSet } from './resource-set.js';
import { associateRoot, dissociateRoot, getResourceOf } from './resource-utils.js';
import { URI } from './uri.js';
import { UriConverter } from './uri-converter.js';

/**
 * getContents() as a unique list that sets each root's resource (see EObject.eResource()). EMF
 * semantics: adding an object makes this resource its sole owner - if it was contained elsewhere,
 * it is detached from that container first; if it was itself a root of a different resource, it
 * is removed from that resource's own contents first. Adding an object already a root of *this*
 * resource does nothing (add) or throws (addAt, set at another index), so a root can never appear
 * twice; addUnique behaves as add.
 */
class ResourceContentsList extends BasicEList<EObject> {
  constructor(private readonly owningResource: Resource) {
    super();
  }

  // Taking an object from its container notifies the container and the object: each change runs
  // as one operation (see runInNotificationChain), whose notifications come after its last change.
  override add(item: EObject): boolean {
    return runInNotificationChain(() => {
      if (this.contains(item)) return false;
      this.detachFromCurrentOwner(item);
      super.add(item);
      associateRoot(item, this.owningResource);
      return true;
    });
  }

  override addUnique(item: EObject): void {
    this.add(item);
  }

  override addAt(index: number, item: EObject): void {
    if (index < 0 || index > this.size() || !Number.isInteger(index)) {
      throw new RangeError(`EList index ${index} out of bounds (size ${this.size()})`);
    }
    if (this.contains(item)) throw new Error("The 'no duplicates' constraint is violated");
    runInNotificationChain(() => {
      this.detachFromCurrentOwner(item);
      super.addAt(index, item);
      associateRoot(item, this.owningResource);
    });
  }

  override set(index: number, item: EObject): EObject {
    const old = this.get(index);
    if (item === old) return super.set(index, item);
    if (this.contains(item)) throw new Error("The 'no duplicates' constraint is violated");
    return runInNotificationChain(() => {
      this.detachFromCurrentOwner(item);
      super.set(index, item);
      dissociateRoot(old);
      associateRoot(item, this.owningResource);
      return old;
    });
  }

  private detachFromCurrentOwner(item: EObject): void {
    const container = item.eContainer();
    if (container) {
      (item as EObjectImpl).eBasicDetachFromContainer();
      return;
    }
    const oldResource = getResourceOf(item);
    if (oldResource && oldResource !== this.owningResource) {
      oldResource.getContents().remove(item);
    }
  }

  override addAll(items: Iterable<EObject>): boolean {
    // Copied first: `items` may be the live list of a container that adding takes them from.
    const copy = [...items];
    return runInNotificationChain(() => {
      let changed = false;
      for (const item of copy) changed = this.add(item) || changed;
      return changed;
    });
  }

  override remove(item: EObject): boolean {
    const removed = super.remove(item);
    if (removed) dissociateRoot(item);
    return removed;
  }

  override removeAt(index: number): EObject {
    const item = super.removeAt(index);
    dissociateRoot(item);
    return item;
  }

  override removeAll(items: Iterable<EObject>): boolean {
    const before = this.toArray();
    const removed = super.removeAll(items);
    for (const item of before) {
      if (!this.contains(item)) dissociateRoot(item);
    }
    return removed;
  }

  override clear(): void {
    for (const item of this.toArray()) dissociateRoot(item);
    super.clear();
  }
}

export class ResourceImpl implements Resource {
  private readonly contents: ResourceContentsList = new ResourceContentsList(this);
  private loaded = false;
  private readonly errorList: Diagnostic[] = [];
  private readonly warningList: Diagnostic[] = [];
  private resourceSet: ResourceSet | undefined;
  private loadInProgress: Promise<void> | undefined;

  constructor(
    private uri: URI,
    private readonly serializer: EObjectSerializer,
    private readonly uriConverter?: UriConverter
  ) {}

  getURI(): URI {
    return this.uri;
  }

  setURI(uri: URI): void {
    this.uri = uri;
  }

  getContents(): EList<EObject> {
    return this.contents;
  }

  getResourceSet(): ResourceSet | undefined {
    return this.resourceSet;
  }

  getSerializer(): EObjectSerializer {
    return this.serializer;
  }

  /** @internal */
  eSetResourceSet(resourceSet: ResourceSet | undefined): void {
    this.resourceSet = resourceSet;
  }

  getErrors(): Diagnostic[] {
    return this.errorList;
  }

  getWarnings(): Diagnostic[] {
    return this.warningList;
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  // A load already in progress is shared: a self-referential model can trigger many concurrent
  // resolve() calls into the same resource. A load() awaited from inside this resource's own
  // deserialize() would still deadlock.
  async load(): Promise<void> {
    if (this.loadInProgress) return this.loadInProgress;
    this.loadInProgress = this.doLoad();
    try {
      await this.loadInProgress;
    } finally {
      this.loadInProgress = undefined;
    }
  }

  private async doLoad(): Promise<void> {
    const converter = this.resolveUriConverter();
    const bytes = await converter.readBinary(this.uri);
    this.errorList.length = 0;
    this.warningList.length = 0;
    const roots = await this.serializer.deserialize(bytes, this);
    this.contents.clear();
    this.contents.addAll(roots);
    this.loaded = true;
  }

  async save(): Promise<void> {
    const converter = this.resolveUriConverter();
    const bytes = await this.serializer.serialize(this.contents.toArray(), this);
    await converter.writeBinary(this.uri, bytes);
  }

  unload(): void {
    this.contents.clear();
    this.loaded = false;
  }

  private resolveUriConverter(): UriConverter {
    const converter = this.uriConverter ?? this.resourceSet?.getUriConverterRegistry().getConverter(this.uri);
    if (!converter) {
      throw new Error(
        `Resource '${this.uri.toString()}' has no UriConverter available. Either construct it with one ` +
          "explicitly, or register one that handles this URI's scheme via the owning ResourceSet's " +
          "getUriConverterRegistry().register(...) (e.g. with @typemf/node's NodeFileUriConverter)."
      );
    }
    return converter;
  }
}
