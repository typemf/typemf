import { EClass, EcorePackageImpl } from '@typemf/core';
import { afterEach, describe, expect, it } from 'vitest';
import { generateModule, GeneratedModule, loadEcoreText } from './generated-module.js';

/** The package `name` with the content `classifiers`. */
const ecoreText = (name: string, classifiers: string) => `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="${name}" nsURI="https://example.org/${name}" nsPrefix="${name}">
  ${classifiers}
</ecore:EPackage>`;

const E_OBJECT = 'ecore:EClass http://www.eclipse.org/emf/2002/Ecore#//EObject';

const ecore = EcorePackageImpl.eINSTANCE;

describe("Ecore's EObject in a user's package (#87)", () => {
  let generated: GeneratedModule | undefined;

  afterEach(async () => {
    await generated?.dispose();
    generated = undefined;
  });

  it('is the type of a reference in the generated package and its code', async () => {
    generated = await generateModule(
      await loadEcoreText(
        ecoreText(
          'anyref',
          `<eClassifiers xsi:type="ecore:EClass" name="Holder">
    <eStructuralFeatures xsi:type="ecore:EReference" name="anything" upperBound="-1" eType="${E_OBJECT}"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="owned" eType="${E_OBJECT}" containment="true"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Other"/>`
        )
      )
    );

    const pkg = (await generated.load('impl/AnyrefPackageImpl.ts')).AnyrefPackageImpl.eINSTANCE;
    expect(pkg.getHolder_Anything().getEType()).toBe(ecore.getEObject());
    expect(pkg.getHolder_Owned().getEType()).toBe(ecore.getEObject());
    expect(generated.content('types/Holder.ts')).toContain('getAnything(): EList<EObject>;');
    expect(generated.content('types/Holder.ts')).toContain('getOwned(): EObject | undefined;');
    expect(generated.typeErrors()).toBe('');
  });

  it('as a supertype is left out, as every class has it', async () => {
    const pkg = await loadEcoreText(
      ecoreText(
        'sub',
        `<eClassifiers xsi:type="ecore:EClass" name="Node" eSuperTypes="http://www.eclipse.org/emf/2002/Ecore#//EObject"/>`
      )
    );
    expect((pkg.getEClassifier('Node') as EClass).getESuperTypes().isEmpty()).toBe(true);

    generated = await generateModule(pkg);
    expect(generated.content('types/Node.ts')).toContain('export interface Node extends EObject {');
    expect(generated.typeErrors()).toBe('');
  });
});

describe("a user's class named EObject (#87)", () => {
  it('is not generated, and stands for the EObject of @typemf/core', async () => {
    const pkg = await loadEcoreText(
      ecoreText(
        'user',
        `<eClassifiers xsi:type="ecore:EClass" name="EObject">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="label" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString"/>
    <eOperations name="touch"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Holder" eSuperTypes="#//EObject">
    <eStructuralFeatures xsi:type="ecore:EReference" name="anything" upperBound="-1" eType="#//EObject"/>
  </eClassifiers>`
      )
    );
    expect(pkg.getEClassifiers().map((c) => c.getName())).toEqual(['Holder']);
    const holder = pkg.getEClassifier('Holder') as EClass;
    expect(holder.getESuperTypes().isEmpty()).toBe(true);
    expect(holder.getEStructuralFeature('anything')!.getEType()).toBeUndefined();

    const generated = await generateModule(pkg);
    try {
      expect(generated.files.map((f) => f.path)).not.toContain('types/EObject.ts');
      expect(generated.content('UserPackage.ts')).not.toContain('getEObject');
      expect(generated.content('UserFactory.ts')).not.toContain('createEObject');
      expect(generated.content('types/Holder.ts')).toContain('export interface Holder extends EObject {');
      expect(generated.content('types/Holder.ts')).toContain('getAnything(): EList<EObject>;');
      expect(generated.typeErrors()).toBe('');
    } finally {
      await generated.dispose();
    }
  });
});
