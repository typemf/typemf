import {
  createInstanceOf,
  DynamicEFactoryImpl,
  EAttribute,
  EClass,
  EcorePackageImpl,
  EObject,
  EPackage,
  EReference,
  loadEPackage,
  loadEPackages,
  ResourceSetImpl,
  URI,
  UriConverter,
} from '@typemf/core';
import { describe, expect, it } from 'vitest';
import { registerXmiFormat } from '../xmi-resource-factory.js';

class InMemoryUriConverter implements UriConverter {
  private readonly store = new Map<string, Uint8Array>();
  readonly reads: string[] = [];
  canHandle(uri: URI): boolean {
    return uri.getScheme() === 'mem';
  }
  async readBinary(uri: URI): Promise<Uint8Array> {
    this.reads.push(uri.trimFragment().toString());
    const content = this.store.get(uri.trimFragment().toString());
    if (!content) throw new Error(`No content stored for '${uri.toString()}'.`);
    return content;
  }
  async writeBinary(uri: URI, content: Uint8Array): Promise<void> {
    this.store.set(uri.trimFragment().toString(), content);
  }
  async exists(uri: URI): Promise<boolean> {
    return this.store.has(uri.trimFragment().toString());
  }
  put(uri: string, text: string): void {
    this.store.set(uri, new TextEncoder().encode(text));
  }
  text(uri: string): string {
    return new TextDecoder().decode(this.store.get(uri));
  }
}

const ECORE = 'http://www.eclipse.org/emf/2002/Ecore';

/** A `.ecore` document of the package `name` with the nsURI `https://example.org/<name>`. */
const ecore = (name: string, content: string) => `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="${ECORE}" name="${name}" nsURI="https://example.org/${name}" nsPrefix="${name}">${content}</ecore:EPackage>`;

/** An instance document whose root is of the package `pkg`. */
const instance = (pkg: string, element: string) => `<?xml version="1.0" encoding="UTF-8"?>
<${pkg}:${element.replace(/^(\w+)/, `$1 xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:${pkg}="https://example.org/${pkg}"`)}/>`;

const attribute = (name: string, type = 'EString') =>
  `<eStructuralFeatures xsi:type="ecore:EAttribute" name="${name}" eType="ecore:EDataType ${ECORE}#//${type}"/>`;

/** A resource set without any package, and the files it reads: `mem:/<name>`. */
function setup(files: Record<string, string>) {
  const converter = new InMemoryUriConverter();
  for (const [name, text] of Object.entries(files)) converter.put(`mem:/${name}`, text);
  const set = new ResourceSetImpl();
  set.getUriConverterRegistry().register(converter);
  registerXmiFormat(set.getResourceFactoryRegistry());
  const uri = (name: string) => URI.parse(`mem:/${name}`);
  return { set, converter, uri, load: (name: string) => loadEPackage(set, uri(name)) };
}

const classOf = (pkg: EPackage | undefined, name: string) => pkg!.getEClassifier(name) as EClass;
const messages = (problems: { uri: URI; message: string }[]) =>
  problems.map((p) => `${p.uri.toString().replace('mem:/', '')}: ${p.message}`);

describe('loadEPackage', () => {
  it('gives a package whose instances can be created and loaded (#28)', async () => {
    const { set, uri, load } = setup({
      'library.ecore': ecore(
        'library',
        `<eClassifiers xsi:type="ecore:EClass" name="Book">${attribute('title')}${attribute('pages', 'EInt')}</eClassifiers>`
      ),
      'book.xmi': instance('library', 'Book title="Moby Dick" pages="635"'),
    });

    const { ePackage, packages, problems } = await load('library.ecore');

    expect(problems).toEqual([]);
    expect(packages).toEqual([ePackage]);
    const book = classOf(ePackage, 'Book');
    expect(book.getClassifierID()).toBe(0);
    expect(book.getEStructuralFeatures().map((f) => f.getFeatureID())).toEqual([0, 1]);
    expect(book.getEStructuralFeature('title')!.getEType()).toBe(EcorePackageImpl.eINSTANCE.getEString());
    expect(createInstanceOf(book).eClass()).toBe(book);

    const root = (await set.getResource(uri('book.xmi'), true))!.getContents().get(0);
    expect(root.eGet(book.getEStructuralFeature('title')!)).toBe('Moby Dick');
    expect(root.eGet(book.getEStructuralFeature('pages')!)).toBe(635);
  });

  it('prepares subpackages', async () => {
    const { set, uri, load } = setup({
      'a.ecore': ecore(
        'a',
        `<eClassifiers xsi:type="ecore:EClass" name="Base">${attribute('name')}</eClassifiers>
        <eSubpackages name="sub" nsURI="https://example.org/sub" nsPrefix="sub">
          <eClassifiers xsi:type="ecore:EClass" name="Derived" eSuperTypes="#//Base">${attribute('more')}</eClassifiers>
        </eSubpackages>`
      ),
      'd.xmi': instance('sub', 'Derived name="n" more="m"'),
    });

    const { ePackage, packages, problems } = await load('a.ecore');

    expect(problems).toEqual([]);
    const sub = ePackage!.getESubpackages().get(0);
    expect(packages).toEqual([ePackage, sub]);
    expect(classOf(sub, 'Derived').getEStructuralFeature('more')!.getFeatureID()).toBe(1);
    const root = (await set.getResource(uri('d.xmi'), true))!.getContents().get(0);
    expect(root.eGet(classOf(sub, 'Derived').getEStructuralFeature('name')!)).toBe('n');
  });

  it('resolves every reference of two files that refer to each other', async () => {
    const { load } = setup({
      'a.ecore': ecore(
        'a',
        `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="b.ecore#//BaseB">
          ${attribute('own')}
          <eStructuralFeatures xsi:type="ecore:EReference" name="toB" eType="ecore:EClass b.ecore#//B" eOpposite="b.ecore#//B/toA"/>
          <eStructuralFeatures xsi:type="ecore:EReference" name="keyed" upperBound="-1" eType="ecore:EClass b.ecore#//B" eKeys="b.ecore#//B/name"/>
          <eStructuralFeatures xsi:type="ecore:EReference" name="box">
            <eGenericType eClassifier="ecore:EClass b.ecore#//Box"><eTypeArguments eClassifier="ecore:EClass b.ecore#//B"/></eGenericType>
          </eStructuralFeatures>
          <eOperations name="run" eExceptions="b.ecore#//Failure">
            <eParameters name="p" eType="ecore:EClass b.ecore#//B"/>
          </eOperations>
        </eClassifiers>
        <eClassifiers xsi:type="ecore:EClass" name="Bounded">
          <eTypeParameters name="T"><eBounds eClassifier="ecore:EClass b.ecore#//B"/></eTypeParameters>
        </eClassifiers>`
      ),
      'b.ecore': ecore(
        'b',
        `<eClassifiers xsi:type="ecore:EClass" name="BaseB">${attribute('inherited')}</eClassifiers>
        <eClassifiers xsi:type="ecore:EClass" name="B">
          ${attribute('name')}
          <eStructuralFeatures xsi:type="ecore:EReference" name="toA" eType="ecore:EClass a.ecore#//A" eOpposite="a.ecore#//A/toB"/>
        </eClassifiers>
        <eClassifiers xsi:type="ecore:EClass" name="Box"><eTypeParameters name="T"/></eClassifiers>
        <eClassifiers xsi:type="ecore:EDataType" name="Failure" instanceClassName="java.lang.Exception"/>`
      ),
    });

    const { ePackage: a, packages, problems } = await load('a.ecore');

    expect(problems).toEqual([]);
    expect(packages.map((p) => p.getName())).toEqual(['a', 'b']);
    const b = packages[1]!;
    const classA = classOf(a, 'A');
    const classB = classOf(b, 'B');
    expect(classA.getESuperTypes().toArray()).toEqual([classOf(b, 'BaseB')]);
    expect(classA.getEStructuralFeature('own')!.getFeatureID()).toBe(1);
    const toB = classA.getEStructuralFeature('toB') as EReference;
    const toA = classB.getEStructuralFeature('toA') as EReference;
    expect(toB.getEType()).toBe(classB);
    expect(toB.getEOpposite()).toBe(toA);
    expect(toA.getEType()).toBe(classA);
    expect(toA.getEOpposite()).toBe(toB);
    expect((classA.getEStructuralFeature('keyed') as EReference).getEKeys().toArray()).toEqual([
      classB.getEStructuralFeature('name'),
    ]);
    const box = classA.getEStructuralFeature('box')!;
    expect(box.getEType()).toBe(classOf(b, 'Box'));
    expect(box.getEGenericType()!.getETypeArguments().get(0).getEClassifier()).toBe(classB);
    const run = classA.getEOperations().get(0);
    expect(run.getEExceptions().toArray()).toEqual([b.getEClassifier('Failure')]);
    expect(run.getEParameters().get(0).getEType()).toBe(classB);
    const bound = classOf(a, 'Bounded').getETypeParameters().get(0).getEBounds().get(0);
    expect(bound.getEClassifier()).toBe(classB);
    expect(createInstanceOf(classB).eClass()).toBe(classB);
  });

  it('adds generic supertypes and exceptions to eSuperTypes and eExceptions', async () => {
    const { load } = setup({
      'a.ecore': ecore(
        'a',
        `<eClassifiers xsi:type="ecore:EClass" name="Component"><eTypeParameters name="T"/>${attribute('name')}</eClassifiers>
        <eClassifiers xsi:type="ecore:EClass" name="Function">
          <eGenericSuperTypes eClassifier="#//Component"><eTypeArguments eClassifier="#//Function"/></eGenericSuperTypes>
          ${attribute('own')}
          <eOperations name="run"><eGenericExceptions eClassifier="#//Failure"/></eOperations>
        </eClassifiers>
        <eClassifiers xsi:type="ecore:EDataType" name="Failure" instanceClassName="java.lang.Exception"/>`
      ),
    });

    const { ePackage, problems } = await load('a.ecore');

    expect(problems).toEqual([]);
    const fn = classOf(ePackage, 'Function');
    expect(fn.getESuperTypes().toArray()).toEqual([classOf(ePackage, 'Component')]);
    expect(fn.getEAllStructuralFeatures().map((f) => `${f.getName()} ${f.getFeatureID()}`)).toEqual([
      'name 0',
      'own 1',
    ]);
    expect(fn.getEOperations().get(0).getEExceptions().toArray()).toEqual([ePackage!.getEClassifier('Failure')]);
  });

  it('leaves the references of annotations alone', async () => {
    const { load, converter } = setup({
      'a.ecore': ecore('a', `<eAnnotations source="s" references="other.ecore#//X"/>`),
    });

    const { problems } = await load('a.ecore');

    expect(problems).toEqual([]);
    expect(converter.reads).toEqual(['mem:/a.ecore']);
  });

  it('uses a registered package, and leaves it alone', async () => {
    const files = {
      'a.ecore': ecore('a', `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="https://example.org/b#//B"/>`),
      'b.ecore': ecore('b', `<eClassifiers xsi:type="ecore:EClass" name="B"/>`),
    };
    const other = setup(files);
    const b = (await other.load('b.ecore')).ePackage!;
    const factory = b.getEFactoryInstance();
    const { set, load } = setup(files);
    set.getPackageRegistry().register(b);

    const { ePackage, packages, problems } = await load('a.ecore');

    expect(problems).toEqual([]);
    expect(packages).toEqual([ePackage]);
    expect(classOf(ePackage, 'A').getESuperTypes().get(0)).toBe(classOf(b, 'B'));
    expect(b.getEFactoryInstance()).toBe(factory);
  });

  it('registers what it loads, but replaces no registered package', async () => {
    const files = { 'a.ecore': ecore('a', '') };
    const first = (await setup(files).load('a.ecore')).ePackage!;
    const { set, load } = setup(files);
    set.getPackageRegistry().register(first);

    const { ePackage } = await load('a.ecore');

    expect(ePackage).not.toBe(first);
    expect(set.getPackageRegistry().getPackage('https://example.org/a')).toBe(first);
  });

  it('keeps a factory a package has', async () => {
    const { set, uri, load } = setup({ 'a.ecore': ecore('a', '') });
    set.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);
    const pkg = (await set.getResource(uri('a.ecore'), true))!.getContents().get(0) as EPackage;
    const factory = new DynamicEFactoryImpl();
    pkg.setEFactoryInstance(factory);

    expect((await load('a.ecore')).ePackage!.getEFactoryInstance()).toBe(factory);
  });

  describe('problems', () => {
    it('a file that is missing', async () => {
      const { load } = setup({});

      const { ePackage, packages, problems } = await load('a.ecore');

      expect(ePackage).toBeUndefined();
      expect(packages).toEqual([]);
      expect(messages(problems)).toEqual(["a.ecore: Cannot be read: No content stored for 'mem:/a.ecore'."]);
    });

    it('a file that is not XML', async () => {
      const { load } = setup({ 'a.ecore': 'no XML' });

      const { ePackage, problems } = await load('a.ecore');

      expect(ePackage).toBeUndefined();
      expect(problems.length).toBeGreaterThan(0);
    });

    it('a root that is not a package', async () => {
      const { load } = setup({
        'a.ecore': `<ecore:EClass xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:ecore="${ECORE}" name="A"/>`,
      });

      const { ePackage, problems } = await load('a.ecore');

      expect(ePackage).toBeUndefined();
      expect(messages(problems)).toEqual(['a.ecore: The root is of the class EClass, not EPackage.']);
    });

    it('a reference in the file that leads nowhere', async () => {
      const { load } = setup({
        'a.ecore': ecore('a', `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="#//Nope"/>`),
      });

      const { ePackage, problems } = await load('a.ecore');

      expect(messages(problems)).toEqual([
        "a.ecore: Unresolved same-document reference '#//Nope' on feature 'eSuperTypes': no object matches this fragment in this document.",
      ]);
      expect(createInstanceOf(classOf(ePackage, 'A')).eClass().getName()).toBe('A');
    });

    it('a reference in the file to an object of the wrong class', async () => {
      const { load } = setup({
        'a.ecore': ecore(
          'a',
          `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="#//D"/><eClassifiers xsi:type="ecore:EDataType" name="D"/>`
        ),
      });

      const { ePackage, problems } = await load('a.ecore');

      expect(messages(problems)).toEqual([
        "a.ecore: Reference '#//D' on feature 'eSuperTypes' left out: it leads to an object of the class EDataType, not EClass.",
      ]);
      expect(classOf(ePackage, 'A').getESuperTypes().isEmpty()).toBe(true);
    });

    it('references into a missing file, once, and the package is still usable', async () => {
      const { load } = setup({
        'a.ecore': ecore(
          'a',
          `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="missing.ecore#//X missing.ecore#//Y">${attribute('name')}
            <eStructuralFeatures xsi:type="ecore:EReference" name="r" eType="ecore:EClass missing.ecore#//X"/>
          </eClassifiers>`
        ),
      });

      const { ePackage, problems } = await load('a.ecore');

      expect(messages(problems)).toEqual([
        "missing.ecore: Cannot be read (referred to by mem:/a.ecore): No content stored for 'mem:/missing.ecore'.",
      ]);
      const a = classOf(ePackage, 'A');
      const obj = createInstanceOf(a);
      obj.eSet(a.getEStructuralFeature('name')!, 'n');
      expect(obj.eGet(a.getEStructuralFeature('name')!)).toBe('n');
    });

    it('a reference into another file that leads nowhere or to an object of the wrong class', async () => {
      const { load } = setup({
        'a.ecore': ecore(
          'a',
          `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="b.ecore#//Nope"/><eClassifiers xsi:type="ecore:EClass" name="B" eSuperTypes="b.ecore#//D"/>`
        ),
        'b.ecore': ecore('b', `<eClassifiers xsi:type="ecore:EDataType" name="D"/>`),
      });

      const { problems } = await load('a.ecore');

      expect(messages(problems)).toEqual([
        expect.stringMatching(/^a\.ecore: A\.eSuperTypes: .*b\.ecore#\/\/Nope/),
        expect.stringMatching(/^a\.ecore: B\.eSuperTypes: .*EDataType, not an? EClass/),
      ]);
    });

    it('a reference that leads nowhere next to one into a missing file, without the missing file again', async () => {
      const { load } = setup({
        'a.ecore': ecore(
          'a',
          `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="missing.ecore#//X b.ecore#//Nope"/>`
        ),
        'b.ecore': ecore('b', `<eClassifiers xsi:type="ecore:EClass" name="B"/>`),
      });

      const { problems } = await load('a.ecore');

      expect(messages(problems)).toEqual([
        expect.stringMatching(/^missing\.ecore: Cannot be read/),
        expect.stringMatching(/^a\.ecore: A\.eSuperTypes: Could not resolve proxy .*b\.ecore#\/\/Nope[^]*$/),
      ]);
      expect(messages(problems)[1]).not.toMatch(/missing\.ecore/);
    });

    it('the errors of a file it refers to', async () => {
      const { load } = setup({
        'a.ecore': ecore('a', `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="b.ecore#//B"/>`),
        'b.ecore': ecore('b', `<eClassifiers xsi:type="ecore:EClass" name="B" eSuperTypes="#//Nope"/>`),
      });

      expect(messages((await load('a.ecore')).problems)).toEqual([expect.stringMatching(/^b\.ecore: .*#\/\/Nope/)]);
    });

    it('not for classes that are their own supertypes', async () => {
      const { load } = setup({
        'a.ecore': ecore(
          'a',
          `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="#//B"/><eClassifiers xsi:type="ecore:EClass" name="B" eSuperTypes="#//A"/>`
        ),
      });

      expect((await load('a.ecore')).problems).toEqual([]);
    });
  });
});

describe('generic types in .ecore files (#66)', () => {
  const generic = `<eGenericType eClassifier="ecore:EDataType ${ECORE}#//EJavaClass"><eTypeArguments/></eGenericType>`;
  const book = (feature: string) =>
    ecore('lib', `<eClassifiers xsi:type="ecore:EClass" name="Book">${feature}</eClassifiers>`);

  async function saved(feature: string) {
    const { set, converter, uri, load } = setup({ 'a.ecore': book(feature) });
    const { ePackage, problems } = await load('a.ecore');
    expect(problems).toEqual([]);
    await (await set.getResource(uri('a.ecore'), true))!.save();
    return { kind: classOf(ePackage, 'Book').getEStructuralFeature('kind')!, text: converter.text('mem:/a.ecore') };
  }

  it('are kept, and saved without an eType', async () => {
    let text = `<eStructuralFeatures xsi:type="ecore:EAttribute" name="kind">${generic}</eStructuralFeatures>`;
    for (let i = 0; i < 2; i++) {
      const result = await saved(text);
      expect(result.kind.getEType()).toBe(EcorePackageImpl.eINSTANCE.getEJavaClass());
      expect(result.kind.getEGenericType()!.getETypeArguments().size()).toBe(1);
      expect(result.text).not.toContain('eType=');
      expect(result.text).toMatch(
        /<eGenericType eClassifier="ecore:EDataType [^"]*#\/\/EJavaClass">\s*<eTypeArguments\/>/
      );
      text = /<eStructuralFeatures[^]*<\/eStructuralFeatures>/.exec(result.text)![0];
    }
  });

  it.each([
    [
      'an attribute',
      `<eStructuralFeatures xsi:type="ecore:EAttribute" name="kind" eType="ecore:EDataType ${ECORE}#//EJavaObject">${generic}</eStructuralFeatures>`,
    ],
    [
      'an element',
      `<eStructuralFeatures xsi:type="ecore:EAttribute" name="kind"><eType xsi:type="ecore:EDataType" href="${ECORE}#//EJavaObject"/>${generic}</eStructuralFeatures>`,
    ],
  ])('win over an eType in %s, as TypeMF saved them before', async (_, feature) => {
    const { kind } = await saved(feature);
    expect(kind.getEType()).toBe(EcorePackageImpl.eINSTANCE.getEJavaClass());
    expect(kind.getEGenericType()!.getETypeArguments().size()).toBe(1);
  });

  it('without type arguments are saved as an eType, as EMF does', async () => {
    const { text } = await saved(
      `<eStructuralFeatures xsi:type="ecore:EAttribute" name="kind"><eGenericType eClassifier="ecore:EDataType ${ECORE}#//EString"/></eStructuralFeatures>`
    );
    expect(text).toContain(`eType="ecore:EDataType ${ECORE}#//EString"`);
    expect(text).not.toContain('eGenericType');
  });

  it('are the eType that ResourceSet.resolveFeature returns', async () => {
    const { set, uri } = setup({
      'a.ecore': book(`<eStructuralFeatures xsi:type="ecore:EAttribute" name="kind">${generic}</eStructuralFeatures>`),
    });
    set.getPackageRegistry().register(EcorePackageImpl.eINSTANCE);
    const pkg = (await set.getResource(uri('a.ecore'), true))!.getContents().get(0) as EPackage;
    const kind = classOf(pkg, 'Book').getEStructuralFeature('kind')!;
    expect(kind.getEType()!.eIsProxy()).toBe(true);

    const type = await set.resolveFeature(kind, EcorePackageImpl.eINSTANCE.getETypedElement_EType());

    expect(type).toBe(EcorePackageImpl.eINSTANCE.getEJavaClass());
    expect(kind.getEType()).toBe(type);
    expect(kind.getEGenericType()!.getETypeArguments().size()).toBe(1);
  });

  it('that are a type parameter make a containment reference one to EObject', async () => {
    const { set, uri, load } = setup({
      'a.ecore': ecore(
        'a',
        `<eClassifiers xsi:type="ecore:EClass" name="Box"><eTypeParameters name="T"/>
          <eStructuralFeatures xsi:type="ecore:EReference" name="content" containment="true"><eGenericType eTypeParameter="#//Box/T"/></eStructuralFeatures>
        </eClassifiers>`
      ),
      'a.xmi': instance('a', 'Box').replace(
        '/>',
        '><content xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="a:Box"/></a:Box>'
      ),
    });
    const { ePackage } = await load('a.ecore');
    const content = classOf(ePackage, 'Box').getEStructuralFeature('content') as EReference;
    expect(content.getEReferenceType()).toBe(EcorePackageImpl.eINSTANCE.getEObject());
    const box = (await set.getResource(uri('a.xmi'), true))!.getContents().get(0);
    expect((box.eGet(content) as EObject).eClass()).toBe(classOf(ePackage, 'Box'));
  });
});

describe('xsi:schemaLocation', () => {
  it('names a subpackage by its fragment, as EMF does', async () => {
    const { set, converter, uri, load } = setup({
      'a.ecore': ecore(
        'a',
        `<eSubpackages name="sub" nsURI="https://example.org/sub" nsPrefix="sub"><eClassifiers xsi:type="ecore:EClass" name="S"/></eSubpackages>`
      ),
    });
    const { ePackage } = await load('a.ecore');
    const resource = set.createResource(uri('s.xmi'));
    resource.getContents().add(createInstanceOf(classOf(ePackage!.getESubpackages().get(0), 'S')));

    await resource.save();

    expect(converter.text('mem:/s.xmi')).toContain('xsi:schemaLocation="https://example.org/sub a.ecore#//sub"');
  });
});

describe('a reference to an object of the wrong class in the same document', () => {
  it('is left out, with an error', async () => {
    const { set, uri, load } = setup({
      'a.ecore': ecore(
        'a',
        `<eClassifiers xsi:type="ecore:EClass" name="A">
          <eStructuralFeatures xsi:type="ecore:EReference" name="b" eType="#//B"/>
          <eStructuralFeatures xsi:type="ecore:EReference" name="any" eType="ecore:EClass ${ECORE}#//EObject"/>
        </eClassifiers>
        <eClassifiers xsi:type="ecore:EClass" name="B"/>`
      ),
      'a.xmi': instance('a', 'A b="/" any="/"'),
    });
    const { ePackage } = await load('a.ecore');
    const a = classOf(ePackage, 'A');

    const resource = (await set.getResource(uri('a.xmi'), true))!;

    const root = resource.getContents().get(0);
    expect(resource.getErrors().map((e) => e.message)).toEqual([
      "Reference '/' on feature 'b' left out: it leads to an object of the class A, not B.",
    ]);
    expect(root.eGet(a.getEStructuralFeature('b')!)).toBeUndefined();
    expect(root.eGet(a.getEStructuralFeature('any')!)).toBe(root);
  });
});

describe('loadEPackages', () => {
  const files = {
    'a.ecore': ecore('a', `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="https://example.org/b#//B"/>`),
    'b.ecore': ecore('b', `<eClassifiers xsi:type="ecore:EClass" name="B">${attribute('name')}</eClassifiers>`),
    'a.xmi': instance('a', 'A name="hello"'),
  };

  it.each([
    ['a.ecore', 'b.ecore'],
    ['b.ecore', 'a.ecore'],
  ])('resolves references by nsURI between %s and %s', async (...names) => {
    const { set, uri } = setup(files);

    const { ePackages, packages, problems } = await loadEPackages(set, names.map(uri));

    expect(problems).toEqual([]);
    expect(ePackages.map((p) => `${p?.getName()}.ecore`)).toEqual(names);
    expect(packages).toEqual(ePackages);
    const resource = (await set.getResource(uri('a.xmi'), true))!;
    expect(resource.getWarnings()).toEqual([]);
    const root: EObject = resource.getContents().get(0);
    const name = root.eClass().getEStructuralFeature('name') as EAttribute;
    expect(root.eGet(name)).toBe('hello');
    expect(name.getFeatureID()).toBe(0);
  });

  it('registers a file that is given before one that another file refers to', async () => {
    const { set, uri } = setup({
      'a.ecore': ecore('a', `<eClassifiers xsi:type="ecore:EClass" name="A" eSuperTypes="copy/b.ecore#//B"/>`),
      'copy/b.ecore': files['b.ecore'],
      'b.ecore': files['b.ecore'],
    });

    const { ePackages, packages } = await loadEPackages(set, ['a.ecore', 'b.ecore'].map(uri));

    expect(packages.map((p) => p.getName())).toEqual(['a', 'b', 'b']);
    expect(set.getPackageRegistry().getPackage('https://example.org/b')).toBe(ePackages[1]);
  });

  it('loads the other files when one has no package', async () => {
    const { set, uri } = setup(files);

    const { ePackages, problems } = await loadEPackages(set, ['missing.ecore', 'b.ecore'].map(uri));

    expect(ePackages.map((p) => p?.getName())).toEqual([undefined, 'b']);
    expect(problems).toHaveLength(1);
  });
});
