import { BasicEList, EList, EObject, EObjectSerializer, ResourceImpl, URI } from '@typemf/core';

/**
 * The webview's resource for one host object (`typemf-host:/<id>`): its only root is the object
 * itself.
 *
 * The same object is usually also contained by another webview object, as on the host. Core's
 * contents list would remove it from that container when the load adds it (EMF does the same for
 * a containment without proxy resolution), and the edit relay would send that removal to the
 * host as if the user had made it. This resource keeps the object where it is, which is
 * containment across resources for every containment, as the webview's one-resource-per-object
 * design needs. Nothing here is ever saved.
 *
 * Unlike core's resources, adding an object here does not make this resource its owner, and the
 * root's `eResource()` stays `undefined` (core does not publish the method that records it);
 * nothing in the webview asks for it. It extends `ResourceImpl` only because the resource set
 * calls a method core does not publish (#89): `load` mirrors `ResourceImpl`'s, so a change to how
 * core loads (for example recording a failed load in `getErrors()`) has to be made here too.
 */
export class HostObjectResource extends ResourceImpl {
  private readonly roots: EList<EObject> = new BasicEList<EObject>();
  private hostLoaded = false;
  private hostLoadInProgress: Promise<void> | undefined;

  constructor(uri: URI, serializer: EObjectSerializer) {
    super(uri, serializer);
  }

  override getContents(): EList<EObject> {
    return this.roots;
  }

  override isLoaded(): boolean {
    return this.hostLoaded;
  }

  // As in ResourceImpl: concurrent resolve() calls into the same object share one load.
  override async load(): Promise<void> {
    if (this.hostLoadInProgress) return this.hostLoadInProgress;
    this.hostLoadInProgress = this.doLoadHostObject();
    try {
      await this.hostLoadInProgress;
    } finally {
      this.hostLoadInProgress = undefined;
    }
  }

  private async doLoadHostObject(): Promise<void> {
    const converter = this.getResourceSet()?.getUriConverterRegistry().getConverter(this.getURI());
    if (!converter) throw new Error(`No UriConverter handles '${this.getURI().toString()}'.`);
    const bytes = await converter.readBinary(this.getURI());
    this.getErrors().length = 0;
    this.getWarnings().length = 0;
    const loaded = await this.getSerializer().deserialize(bytes, this);
    this.roots.clear();
    for (const root of loaded) this.roots.add(root);
    this.hostLoaded = true;
  }

  override async save(): Promise<void> {
    throw new Error('A host object is saved by the host, never from the webview.');
  }

  override unload(): void {
    this.roots.clear();
    this.hostLoaded = false;
  }
}
