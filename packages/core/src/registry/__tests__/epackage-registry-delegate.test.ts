import { describe, expect, it } from 'vitest';
import { EcorePackageImpl } from '../../metamodel/impl/EcorePackageImpl.js';
import { EPackageImpl } from '../../metamodel/impl/EPackageImpl.js';
import { EPackageRegistryImpl } from '../epackage-registry-impl.js';

// Ecore must be initialized before metaclass instances can be created.
void EcorePackageImpl.eINSTANCE;

function pkg(nsURI: string): EPackageImpl {
  const p = new EPackageImpl();
  p.setNsURI(nsURI);
  return p;
}

describe('EPackageRegistryImpl with a delegate, as in EMF', () => {
  it('finds the packages of the delegate, and its own first', () => {
    const [a, b, otherB, c] = [pkg('a'), pkg('b'), pkg('b'), pkg('c')];
    const delegate = new EPackageRegistryImpl();
    delegate.register(a);
    delegate.register(b);
    const registry = new EPackageRegistryImpl(delegate);
    registry.register(otherB);
    registry.register(c);

    expect(['a', 'b', 'c', 'd'].map((nsURI) => registry.getPackage(nsURI))).toEqual([a, otherB, c, undefined]);
    expect(['a', 'b', 'c', 'd'].map((nsURI) => registry.containsPackage(nsURI))).toEqual([true, true, true, false]);
    expect(registry.getAllPackages()).toEqual([a, otherB, c]);
  });

  it('leaves the delegate as it is', () => {
    const delegate = new EPackageRegistryImpl();
    let calls = 0;
    const lazy = pkg('lazy');
    delegate.registerDescriptor('lazy', () => (calls++, lazy));
    const registry = new EPackageRegistryImpl(delegate);
    registry.register(pkg('a'));

    expect(registry.containsPackage('lazy')).toBe(true);
    expect(calls).toBe(0);
    expect(registry.getPackage('lazy')).toBe(lazy);
    registry.unregister('lazy');
    expect(delegate.getPackage('lazy')).toBe(lazy);
    expect(calls).toBe(1);
    expect(delegate.containsPackage('a')).toBe(false);
  });
});
