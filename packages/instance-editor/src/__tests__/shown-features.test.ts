import { EcorePackageImpl } from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { shownFeatures } from '../shown-features.js';

const ecore = EcorePackageImpl.eINSTANCE;
const names = (eClass = ecore.getEAnnotation(), showDerived = false) =>
  shownFeatures(eClass, showDerived).map((f) => f.getName());

describe('shownFeatures', () => {
  it('leaves out the reference to the container', () => {
    expect(names()).not.toContain('eModelElement');
    expect(names()).toEqual(['contents', 'details', 'eAnnotations', 'references', 'source']);
  });

  it('lists derived features only when asked to', () => {
    expect(names(ecore.getEClass())).not.toContain('eAllStructuralFeatures');
    expect(names(ecore.getEClass(), true)).toContain('eAllStructuralFeatures');
  });

  it('leaves out the reference to the container also among derived features', () => {
    expect(names(ecore.getEAttribute(), true)).not.toContain('eContainingClass');
  });
});
