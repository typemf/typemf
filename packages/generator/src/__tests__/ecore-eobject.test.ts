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

  it('as a supertype is kept, as EMF (#36)', async () => {
    const pkg = await loadEcoreText(
      ecoreText(
        'sub',
        `<eClassifiers xsi:type="ecore:EClass" name="Node" eSuperTypes="http://www.eclipse.org/emf/2002/Ecore#//EObject"/>`
      )
    );
    const superTypes = (pkg.getEClassifier('Node') as EClass).getESuperTypes();
    expect(superTypes.size()).toBe(1);
    expect(superTypes.get(0)).toBe(ecore.getEObject());

    generated = await generateModule(pkg);
    expect(generated.content('types/Node.ts')).toContain('export interface Node extends EObject {');
    expect(generated.typeErrors()).toBe('');
  });
});

describe("a user's class named EObject (#28)", () => {
  it('stops the generation, as its name is taken', async () => {
    const pkg = await loadEcoreText(
      ecoreText(
        'user',
        `<eClassifiers xsi:type="ecore:EClass" name="EObject"/><eClassifiers xsi:type="ecore:EClass" name="Other"/>`
      )
    );

    await expect(generateModule(pkg)).rejects.toThrow(
      /1 unresolved problem.*\n {2}- EObject: the name is that of the type every generated class extends$/
    );
  });
});
