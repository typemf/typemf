import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadEcorePackage } from '../ecore-loader.js';
import { generate } from '../generate.js';
import { GeneratedFile } from '../generated-file.js';
import { typescriptTemplateSet } from '../typescript-template-set.js';

const SHAPES = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="shapes" nsURI="https://typemf.dev/test/shapes" nsPrefix="shp">
  <eClassifiers xsi:type="ecore:EClass" name="Shape"/>
  <eClassifiers xsi:type="ecore:EEnum" name="Color">
    <eLiterals name="RED"/>
  </eClassifiers>
</ecore:EPackage>
`;

/** References a class of shapes.ecore by name, an enum by position, and a class of Ecore. */
const DRAWING = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="drawing" nsURI="https://typemf.dev/test/drawing" nsPrefix="drw">
  <eClassifiers xsi:type="ecore:EClass" name="Canvas">
    <eStructuralFeatures xsi:type="ecore:EReference" name="shape" eType="ecore:EClass shapes.ecore#//Shape"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="color">
      <eType xsi:type="ecore:EEnum" href="shapes.ecore#//@eClassifiers.1"/>
    </eStructuralFeatures>
    <eStructuralFeatures xsi:type="ecore:EReference" name="element"
        eType="ecore:EClass http://www.eclipse.org/emf/2002/Ecore#//EModelElement"/>
  </eClassifiers>
</ecore:EPackage>
`;

const SHAPES_NS_URI = 'https://typemf.dev/test/shapes';

describe('references to classifiers of another .ecore file', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), '.tmp-package-imports-'));
    await writeFile(join(dir, 'shapes.ecore'), SHAPES, 'utf-8');
    await writeFile(join(dir, 'drawing.ecore'), DRAWING, 'utf-8');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const generateFile = async (name: string, packageImports: Record<string, string> = {}) =>
    generate(await loadEcorePackage(join(dir, `${name}.ecore`)), typescriptTemplateSet, {
      'package-imports': packageImports,
    });

  const content = (files: GeneratedFile[], path: string) => files.find((f) => f.path === path)!.content;

  async function writeAll(files: GeneratedFile[], folder: string, transform = false): Promise<string[]> {
    const paths: string[] = [];
    for (const file of files) {
      const path = join(dir, folder, transform ? file.path.replace(/\.ts$/, '.js') : file.path);
      const text = transform
        ? ts.transpileModule(file.content, {
            compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
          }).outputText
        : file.content;
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, text, 'utf-8');
      paths.push(path);
    }
    return paths;
  }

  it('imports the types of a package from its location relative to the generated package', async () => {
    const files = await generateFile('drawing', { [SHAPES_NS_URI]: '../shapes' });
    const api = content(files, 'types/Canvas.ts');
    expect(api).toContain("import { Color } from '../../shapes/types/Color.js';");
    expect(api).toContain("import { Shape } from '../../shapes/types/Shape.js';");
    expect(api).toContain("import { EModelElement, EObject } from '@typemf/core';");
    const packageImpl = content(files, 'impl/DrawingPackageImpl.ts');
    expect(packageImpl).toContain("import { ShapesPackageImpl } from '../../shapes/impl/ShapesPackageImpl.js';");
    expect(packageImpl).toContain('setEType(ShapesPackageImpl.eINSTANCE.getShape())');
  });

  it('imports everything from a module name', async () => {
    const files = await generateFile('drawing', { [SHAPES_NS_URI]: '@acme/shapes' });
    expect(content(files, 'types/Canvas.ts')).toContain("import { Color, Shape } from '@acme/shapes';");
    expect(content(files, 'impl/DrawingPackageImpl.ts')).toContain("import { ShapesPackageImpl } from '@acme/shapes';");
  });

  it('fails when the option has no entry for a referenced package', async () => {
    await expect(generateFile('drawing')).rejects.toThrow(
      `The package '${SHAPES_NS_URI}' is referenced, but the "package-imports" option has no entry for it.`
    );
  });

  it('rejects a supertype from another package', async () => {
    await writeFile(
      join(dir, 'drawing.ecore'),
      DRAWING.replace('name="Canvas">', 'name="Canvas" eSuperTypes="shapes.ecore#//Shape">'),
      'utf-8'
    );
    await expect(generateFile('drawing', { [SHAPES_NS_URI]: '../shapes' })).rejects.toThrow(
      'Canvas: the supertype Shape belongs to another package, which is not supported yet'
    );
  });

  it('type-checks and wires the types of the other package', async () => {
    const shapes = await generateFile('shapes');
    const drawing = await generateFile('drawing', { [SHAPES_NS_URI]: '../shapes' });

    const program = ts.createProgram([...(await writeAll(shapes, 'shapes')), ...(await writeAll(drawing, 'drawing'))], {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      strict: true,
      skipLibCheck: true,
      noEmit: true,
    });
    const diagnostics = ts.getPreEmitDiagnostics(program);
    expect(diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))).toEqual([]);

    // Folders next to each other, like the TypeScript files, so the relative imports hold.
    await writeAll(shapes, 'js/shapes', true);
    await writeAll(drawing, 'js/drawing', true);
    const drawingPkg = (await import(join(dir, 'js/drawing/impl/DrawingPackageImpl.js'))).DrawingPackageImpl.eINSTANCE;
    const shapesPkg = (await import(join(dir, 'js/shapes/impl/ShapesPackageImpl.js'))).ShapesPackageImpl.eINSTANCE;
    expect(drawingPkg.getCanvas_Shape().getEType()).toBe(shapesPkg.getShape());
    expect(drawingPkg.getCanvas_Color().getEType()).toBe(shapesPkg.getColor());
    // An enum attribute starts with the first literal of the other package's enum.
    const canvas = drawingPkg.getEFactoryInstance().create(drawingPkg.getCanvas());
    expect(canvas.getColor()).toBe('RED');
    expect(canvas.eIsSet(drawingPkg.getCanvas_Color())).toBe(false);
  });
});

const ecoreFile = (name: string, body: string) => `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"
    name="${name}" nsURI="https://typemf.dev/test/${name}" nsPrefix="${name}">
${body}
</ecore:EPackage>
`;

const ESTRING = 'ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString';

/** `a.ecore` and `b.ecore` refer to each other, by type, opposite, key and container (#37). */
const CYCLE_A = ecoreFile(
  'a',
  `  <eClassifiers xsi:type="ecore:EClass" name="Node">
    <eStructuralFeatures xsi:type="ecore:EReference" name="label" eType="ecore:EClass b.ecore#//Label"
        eOpposite="b.ecore#//Label/owner"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="labels" upperBound="-1" eType="ecore:EClass b.ecore#//Label"
        containment="true" eOpposite="b.ecore#//Label/node" eKeys="b.ecore#//Label/text"/>
  </eClassifiers>`
);

const CYCLE_B = ecoreFile(
  'b',
  `  <eClassifiers xsi:type="ecore:EClass" name="Label">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="text" eType="${ESTRING}"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="owner" eType="ecore:EClass a.ecore#//Node"
        eOpposite="a.ecore#//Node/label"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="node" eType="ecore:EClass a.ecore#//Node"
        eOpposite="a.ecore#//Node/labels"/>
  </eClassifiers>`
);

describe('.ecore files that refer to each other (#37)', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), '.tmp-package-cycle-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /**
   * Writes the `.ecore` files `models` (name → content), generates each one with a `package-imports`
   * entry for every other, type-checks the TypeScript and writes the transpiled JavaScript into
   * `copies` folders, so that each copy has its own module instances. Returns the copies' folders.
   */
  async function generateAll(models: Record<string, string>, copies: string[]): Promise<string[]> {
    const names = Object.keys(models);
    for (const name of names) await writeFile(join(dir, `${name}.ecore`), models[name]!, 'utf-8');
    const tsPaths: string[] = [];
    const generated = new Map<string, GeneratedFile[]>();
    for (const name of names) {
      const imports = Object.fromEntries(
        names.filter((other) => other !== name).map((other) => [`https://typemf.dev/test/${other}`, `../${other}`])
      );
      const files = generate(await loadEcorePackage(join(dir, `${name}.ecore`)), typescriptTemplateSet, {
        'package-imports': imports,
      });
      generated.set(name, files);
      for (const file of files) {
        const path = join(dir, 'ts', name, file.path);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, file.content, 'utf-8');
        tsPaths.push(path);
      }
    }
    const program = ts.createProgram(tsPaths, {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      strict: true,
      skipLibCheck: true,
      noEmit: true,
    });
    expect(ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))).toEqual(
      []
    );
    for (const copy of copies) {
      for (const [name, files] of generated) {
        for (const file of files) {
          const path = join(dir, copy, name, file.path.replace(/\.ts$/, '.js'));
          await mkdir(dirname(path), { recursive: true });
          const { outputText } = ts.transpileModule(file.content, {
            compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
          });
          await writeFile(path, outputText, 'utf-8');
        }
      }
    }
    return copies.map((copy) => join(dir, copy));
  }

  /** `toBe` for Ecore objects: a failure names the check instead of printing the metamodel. */
  const same = (actual: unknown, expected: unknown, what: string) => expect(actual === expected, what).toBe(true);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the generated package's class, loaded at run time
  const packageOf = async (folder: string, name: string): Promise<any> => {
    const className = `${name.toUpperCase()}PackageImpl`;
    return (await import(join(folder, name, 'impl', `${className}.js`)))[className];
  };

  it('generates two files that refer to each other, usable in either order', async () => {
    const [aFirst, bFirst] = await generateAll({ a: CYCLE_A, b: CYCLE_B }, ['js-a-first', 'js-b-first']);

    for (const [folder, first] of [
      [aFirst!, 'a'],
      [bFirst!, 'b'],
    ] as const) {
      const firstPkg = (await packageOf(folder, first)).eINSTANCE;
      expect(firstPkg.getName()).toBe(first);
      const a = (await packageOf(folder, 'a')).eINSTANCE;
      const b = (await packageOf(folder, 'b')).eINSTANCE;

      same(a.getNode_Label().getEType(), b.getLabel(), 'a.getNode_Label().getEType()');
      same(b.getLabel_Owner().getEType(), a.getNode(), 'b.getLabel_Owner().getEType()');
      same(a.getNode_Label().getEOpposite(), b.getLabel_Owner(), 'a.getNode_Label().getEOpposite()');
      same(b.getLabel_Owner().getEOpposite(), a.getNode_Label(), 'b.getLabel_Owner().getEOpposite()');
      same(a.getNode_Labels().getEOpposite(), b.getLabel_Node(), 'a.getNode_Labels().getEOpposite()');
      same(a.getNode_Labels().getEKeys().size(), 1, 'number of keys');
      same(a.getNode_Labels().getEKeys().get(0), b.getLabel_Text(), 'key');
      expect(b.getLabel_Node().isContainer()).toBe(true);

      const node = a.getEFactoryInstance().create(a.getNode());
      const label = b.getEFactoryInstance().create(b.getLabel());
      node.setLabel(label);
      same(label.getOwner(), node, 'label.getOwner()');
      const child = b.getEFactoryInstance().create(b.getLabel());
      node.getLabels().add(child);
      same(child.eContainer(), node, 'child.eContainer()');
      same(child.getNode(), node, 'child.getNode()');
    }
  });

  it('takes a custom factory in the first init(), and setEFactoryInstance() for the others', async () => {
    const [folder] = await generateAll({ a: CYCLE_A, b: CYCLE_B }, ['js']);
    const factoryOf = async (name: string) => {
      const className = `${name.toUpperCase()}FactoryImpl`;
      return new (await import(join(folder!, name, 'impl', `${className}.js`)))[className]();
    };
    const fA = await factoryOf('a');
    const fB = await factoryOf('b');

    const a = (await packageOf(folder!, 'a')).init(fA);
    same(a.getEFactoryInstance(), fA, 'factory of a');
    // Building a also built b, with b's own factory, so b's init() refuses another one.
    const B = await packageOf(folder!, 'b');
    expect(() => B.init(fB)).toThrow(/setEFactoryInstance/);
    const b = B.eINSTANCE;
    b.setEFactoryInstance(fB);
    same(b.getEFactoryInstance(), fB, 'factory of b');
    same(fB.getEPackage(), b, 'package of the factory of b');
    same(a.getEFactoryInstance(), fA, 'factory of a, after b');
    same(fB.create(b.getLabel()).eClass(), b.getLabel(), 'class of a label from the factory of b');
  });

  it('generates a cycle of three files', async () => {
    const link = (name: string, next: string) =>
      ecoreFile(
        name,
        `  <eClassifiers xsi:type="ecore:EClass" name="${name.toUpperCase()}">
    <eStructuralFeatures xsi:type="ecore:EReference" name="next" eType="ecore:EClass ${next}.ecore#//${next.toUpperCase()}"/>
  </eClassifiers>`
      );
    const [folder] = await generateAll({ a: link('a', 'b'), b: link('b', 'c'), c: link('c', 'a') }, ['js']);

    const a = (await packageOf(folder!, 'a')).eINSTANCE;
    const b = (await packageOf(folder!, 'b')).eINSTANCE;
    const c = (await packageOf(folder!, 'c')).eINSTANCE;
    same(a.getA_Next().getEType(), b.getB(), 'a.getA_Next().getEType()');
    same(b.getB_Next().getEType(), c.getC(), 'b.getB_Next().getEType()');
    same(c.getC_Next().getEType(), a.getA(), 'c.getC_Next().getEType()');
  });

  it('keeps a key into a package outside any cycle', async () => {
    const [folder] = await generateAll(
      {
        a: ecoreFile(
          'a',
          `  <eClassifiers xsi:type="ecore:EClass" name="Node">
    <eStructuralFeatures xsi:type="ecore:EReference" name="labels" upperBound="-1" eType="ecore:EClass b.ecore#//Label"
        containment="true" eKeys="b.ecore#//Label/text"/>
  </eClassifiers>`
        ),
        b: ecoreFile(
          'b',
          `  <eClassifiers xsi:type="ecore:EClass" name="Label">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="text" eType="${ESTRING}"/>
  </eClassifiers>`
        ),
      },
      ['js']
    );

    const a = (await packageOf(folder!, 'a')).eINSTANCE;
    const b = (await packageOf(folder!, 'b')).eINSTANCE;
    same(a.getNode_Labels().getEKeys().size(), 1, 'number of keys');
    same(a.getNode_Labels().getEKeys().get(0), b.getLabel_Text(), 'key');
  });

  it('leaves no half-built package behind when init() fails', async () => {
    const [folder] = await generateAll(
      {
        a: ecoreFile(
          'a',
          `  <eClassifiers xsi:type="ecore:EClass" name="Node">
    <eStructuralFeatures xsi:type="ecore:EReference" name="labels" upperBound="-1" eType="ecore:EClass b.ecore#//Label"
        containment="true" eKeys="b.ecore#//Label/text"/>
  </eClassifiers>`
        ),
        b: ecoreFile(
          'b',
          `  <eClassifiers xsi:type="ecore:EClass" name="Label">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="text" eType="${ESTRING}"/>
  </eClassifiers>`
        ),
      },
      ['js']
    );
    // b's code as generated from an older b.ecore, without the accessor a needs.
    const bPath = join(folder!, 'b', 'impl', 'BPackageImpl.js');
    const bCode = await readFile(bPath, 'utf-8');
    expect(bCode).toContain('getLabel_Text() {');
    await writeFile(bPath, bCode.replace('getLabel_Text() {', 'getLabel_Old() {'), 'utf-8');

    const A = await packageOf(folder!, 'a');
    expect(() => A.eINSTANCE).toThrow(/getLabel_Text/);
    expect(() => A.eINSTANCE).toThrow(/getLabel_Text/);
  });

  it('keeps a key into Ecore', async () => {
    const [folder] = await generateAll(
      {
        a: ecoreFile(
          'a',
          `  <eClassifiers xsi:type="ecore:EClass" name="Registry">
    <eStructuralFeatures xsi:type="ecore:EReference" name="classes" upperBound="-1"
        eType="ecore:EClass http://www.eclipse.org/emf/2002/Ecore#//EClass" containment="true"
        eKeys="http://www.eclipse.org/emf/2002/Ecore#//ENamedElement/name"/>
  </eClassifiers>`
        ),
      },
      ['js']
    );

    // Ecore as the generated code imports it: EClass's `name`, inherited from ENamedElement.
    const classes = (await packageOf(folder!, 'a')).eINSTANCE.getRegistry_Classes();
    const name = classes.getEReferenceType().getEStructuralFeature('name');
    same(name.getEContainingClass().getName(), 'ENamedElement', 'class of name');
    same(classes.getEKeys().size(), 1, 'number of keys');
    same(classes.getEKeys().get(0), name, 'key');
  });
});
