import { EPackage } from '../metamodel/types/EPackage.js';
import { EPackageDescriptor, EPackageRegistry } from './epackage-registry.js';

export class EPackageRegistryImpl implements EPackageRegistry {
  private readonly entries = new Map<string, EPackage | EPackageDescriptor>();

  /**
   * @param delegate where packages are looked up that are not registered here, as in EMF; nothing is
   *   registered there.
   */
  constructor(private readonly delegate?: EPackageRegistry) {}

  register(pkg: EPackage): void {
    const nsURI = pkg.getNsURI();
    if (!nsURI) {
      throw new Error(
        `Cannot register EPackage '${pkg.getName()}': it has no nsURI set. ` +
          'Every registrable EPackage needs a unique namespace URI - see setNsURI().'
      );
    }
    this.entries.set(nsURI, pkg);
  }

  registerDescriptor(nsURI: string, descriptor: EPackageDescriptor): void {
    this.entries.set(nsURI, descriptor);
  }

  unregister(nsURI: string): void {
    this.entries.delete(nsURI);
  }

  getPackage(nsURI: string): EPackage | undefined {
    const entry = this.entries.get(nsURI) ?? this.delegate?.getPackage(nsURI);
    if (typeof entry !== 'function') return entry;
    const pkg = entry();
    if (pkg.getNsURI() !== nsURI) {
      throw new Error(`The descriptor registered for '${nsURI}' returned a package with nsURI '${pkg.getNsURI()}'.`);
    }
    this.entries.set(nsURI, pkg);
    return pkg;
  }

  containsPackage(nsURI: string): boolean {
    return this.entries.has(nsURI) || (this.delegate?.containsPackage(nsURI) ?? false);
  }

  /** The packages of this registry and of its delegate; unlike EMF's `keySet()`, which lists its own only. */
  getAllPackages(): EPackage[] {
    const inherited = this.delegate?.getAllPackages().filter((pkg) => !this.entries.has(pkg.getNsURI() ?? '')) ?? [];
    return [...inherited, ...[...this.entries.keys()].map((nsURI) => this.getPackage(nsURI)!)];
  }
}
