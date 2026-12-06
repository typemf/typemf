import { BasicEList } from './BasicEList.js';
import { EObjectImpl } from './EObjectImpl.js';
import { getEcorePackageRef } from './EcorePackageRef.js';
import { EAnnotation } from '../types/EAnnotation.js';
import { EClass } from '../types/EClass.js';
import { EList } from '../types/EList.js';
import { EModelElement } from '../types/EModelElement.js';
import { EStructuralFeature } from '../types/EStructuralFeature.js';

/** The base of every metamodel element. It can carry annotations. */
export class EModelElementImpl extends EObjectImpl implements EModelElement {
  private _eAnnotationsCache: BasicEList<EAnnotation> | undefined;

  private get _eAnnotations(): BasicEList<EAnnotation> {
    this._eAnnotationsCache ??= new BasicEList<EAnnotation>(this, getEcorePackageRef().getEModelElement_EAnnotations());
    return this._eAnnotationsCache;
  }

  eClass(): EClass {
    return getEcorePackageRef().getEModelElement();
  }

  getEAnnotations(): EList<EAnnotation> {
    return this._eAnnotations;
  }
  getEAnnotation(source: string): EAnnotation | undefined {
    return this.getEAnnotations()
      .filter((ann) => ann.getSource() === source)
      .at(0);
  }

  eGet(feature: EStructuralFeature): unknown {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 0:
        return this._eAnnotations;
      case -1:
        throw new Error(`The feature '${String(feature.getName())}' is not a valid feature`);
      default:
        throw new Error(`EModelElement has no feature with id ${String(this.eDerivedStructuralFeatureID(feature))}`);
    }
  }

  eSet(feature: EStructuralFeature, value: unknown): void {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 0: {
        const list = this._eAnnotations;
        list.clear();
        list.addAll((value ?? []) as Iterable<EAnnotation>);
        return;
      }

      case -1:
        throw new Error(`The feature '${String(feature.getName())}' is not a valid changeable feature`);
      default:
        throw new Error(`EModelElement has no feature with id ${String(this.eDerivedStructuralFeatureID(feature))}`);
    }
  }
  eBasicSetValue(feature: EStructuralFeature | number, _value: unknown): void {
    const featureId = typeof feature === 'number' ? feature : this.eDerivedStructuralFeatureID(feature);
    switch (featureId) {
      default:
        throw new Error(`Feature ${String(featureId)} on EModelElement is many-valued or unknown.`);
    }
  }

  /** @internal The list of the many-valued feature `featureId`, for bootstrapping the package. */
  eBootstrapList(featureId: number): BasicEList<unknown> {
    switch (featureId) {
      case 0:
        this._eAnnotationsCache ??= new BasicEList<EAnnotation>(this);
        return this._eAnnotationsCache;
      default:
        throw new Error(`Feature ${String(featureId)} on EModelElement is single-valued or unknown.`);
    }
  }

  eIsSet(feature: EStructuralFeature): boolean {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 0:
        return this._eAnnotationsCache !== undefined && this._eAnnotationsCache.size() !== 0;
      case -1:
        throw new Error(`The feature '${String(feature.getName())}' is not a valid feature`);
      default:
        throw new Error(`EModelElement has no feature with id ${String(this.eDerivedStructuralFeatureID(feature))}`);
    }
  }

  eUnset(feature: EStructuralFeature): void {
    switch (this.eDerivedStructuralFeatureID(feature)) {
      case 0:
        this._eAnnotations.clear();
        return;

      case -1:
        throw new Error(`The feature '${String(feature.getName())}' is not a valid changeable feature`);
      default:
        throw new Error(`EModelElement has no feature with id ${String(this.eDerivedStructuralFeatureID(feature))}`);
    }
  }
}
