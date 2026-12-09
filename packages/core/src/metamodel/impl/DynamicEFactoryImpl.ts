import { EClass } from '../types/EClass.js';
import { EObject } from '../types/EObject.js';
import { DynamicEObjectImpl } from './DynamicEObjectImpl.js';
import { EFactoryImpl } from './EFactoryImpl.js';

/**
 * A factory for any class, needing no generated code: it creates a {@link DynamicEObjectImpl}.
 * Set it on a package loaded from a `.ecore` file with `setEFactoryInstance()`.
 */
export class DynamicEFactoryImpl extends EFactoryImpl {
  /**
   * Creates a dynamic instance of `eClass`, of any package. As EMF's reflective factory, it creates
   * an interface that is not abstract.
   *
   * @throws Error if `eClass` is abstract.
   */
  create(eClass: EClass): EObject {
    if (eClass.isAbstract()) {
      throw new Error(`Cannot create an instance of '${eClass.getName()}': it is abstract.`);
    }
    return new DynamicEObjectImpl(eClass);
  }
}
