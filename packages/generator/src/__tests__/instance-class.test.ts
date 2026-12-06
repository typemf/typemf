import {
  DynamicEFactoryImpl,
  EAnnotationImpl,
  EAttributeImpl,
  EClassImpl,
  EcorePackageImpl,
  EDataType,
  EDataTypeImpl,
  EPackageImpl,
  setDetailValue,
} from '@typemf/core';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GeneratedFile } from '../generated-file.js';
import { loadEcorePackage } from '../ecore-loader.js';
import { generate } from '../generate.js';
import { beanGetterName, isPrimitiveValueType, primitiveDefaultValue } from '../typescript-filters.js';
import { typescriptTemplateSet } from '../typescript-template-set.js';

/**
 * Data types known by their Java instance class (#110): their TypeScript type, import, default and
 * getter name come from Ecore's data type of the same class, as EMF's generator uses the class.
 */
void EcorePackageImpl.eINSTANCE;

function buildModel() {
  const pkg = new EPackageImpl();
  pkg.setName('shop');
  pkg.setNsURI('http://example.org/shop110');
  pkg.setNsPrefix('shop');
  pkg.setEFactoryInstance(new DynamicEFactoryImpl());
  const dataType = (name: string, instanceClassName: string, typeDetail?: string) => {
    const d = new EDataTypeImpl();
    d.setName(name);
    d.setInstanceClassName(instanceClassName);
    if (typeDetail !== undefined) {
      const annotation = new EAnnotationImpl();
      annotation.setSource('https://typemf.dev/generator');
      setDetailValue(annotation.getDetails(), 'type', typeDetail);
      d.getEAnnotations().add(annotation);
    }
    pkg.getEClassifiers().add(d);
    return d;
  };
  const types = {
    Percent: dataType('Percent', 'int'),
    Count: dataType('Count', 'java.lang.Integer'),
    Typed: dataType('Typed', 'java.lang.Object', 'string'),
    Res: dataType('Res', 'org.eclipse.emf.ecore.resource.Resource'),
    Flag: dataType('Flag', 'boolean'),
    FlagObject: dataType('FlagObject', 'java.lang.Boolean'),
    Ch: dataType('Ch', 'char'),
    Day: dataType('Day', 'java.util.Date'),
    Score: (() => {
      // Only instanceTypeName: its erasure is the class, as in EMF.
      const d = new EDataTypeImpl();
      d.setName('Score');
      d.setInstanceTypeName('int');
      pkg.getEClassifiers().add(d);
      return d;
    })(),
  };
  const item = new EClassImpl();
  item.setName('Item');
  pkg.getEClassifiers().add(item);
  const attr = (name: string, type: EDataType, literal?: string) => {
    const a = new EAttributeImpl();
    a.setName(name);
    a.setEType(type);
    if (literal !== undefined) a.setDefaultValueLiteral(literal);
    item.getEStructuralFeatures().add(a);
    return a;
  };
  const features = {
    pct: attr('pct', types.Percent),
    pct5: attr('pct5', types.Percent, '5'),
    count: attr('count', types.Count),
    typed: attr('typed', types.Typed),
    res: attr('res', types.Res),
    flag: attr('flag', types.Flag),
    flagObject: attr('flagObject', types.FlagObject),
    ch: attr('ch', types.Ch),
    day: attr('day', types.Day),
    score: attr('score', types.Score),
  };
  return { pkg, types, item, features };
}

describe('filters for a data type known by its instance class', () => {
  it("default a user's int, boolean and char as EMF's generated classes", () => {
    const { types, features } = buildModel();
    expect(isPrimitiveValueType(types.Percent)).toBe(true);
    expect(isPrimitiveValueType(types.Flag)).toBe(true);
    expect(isPrimitiveValueType(types.Ch)).toBe(true);
    expect(isPrimitiveValueType(types.Count)).toBe(false);
    expect(isPrimitiveValueType(types.FlagObject)).toBe(false);
    expect(primitiveDefaultValue(features.pct)).toBe('0');
    expect(primitiveDefaultValue(features.pct5)).toBe('5');
    expect(primitiveDefaultValue(features.flag)).toBe('false');
    expect(eval(primitiveDefaultValue(features.ch))).toBe('\u0000');
  });

  it("reads a char's defaultValueLiteral as EMF reads a character", () => {
    const ch = new EAttributeImpl();
    ch.setName('ch');
    ch.setEType(EcorePackageImpl.eINSTANCE.getEChar());
    ch.setDefaultValueLiteral('65');
    expect(eval(primitiveDefaultValue(ch))).toBe('A');
    ch.setDefaultValueLiteral('x');
    expect(eval(primitiveDefaultValue(ch))).toBe('x');
  });

  it("names the getter of a user's boolean isX, and of java.lang.Boolean getX, as EMF", () => {
    const { features } = buildModel();
    expect(beanGetterName(features.flag)).toBe('isFlag');
    expect(beanGetterName(features.flagObject)).toBe('getFlagObject');
  });
});

describe('generated code for data types known by their instance class', () => {
  let dir: string;
  let files: GeneratedFile[];
  const content = (path: string) => files.find((f) => f.path === path)!.content;

  beforeAll(async () => {
    dir = await mkdtemp(join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), '.tmp-generated-'));
    files = generate(buildModel().pkg, typescriptTemplateSet, {});
    for (const file of files) {
      const tsPath = join(dir, file.path);
      await mkdir(dirname(tsPath), { recursive: true });
      await writeFile(tsPath, file.content, 'utf-8');
    }
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("uses the TypeScript type of Ecore's data type of the same class, a type detail first", () => {
    const api = content('types/Item.ts');
    expect(api).toContain('getPct(): number;');
    expect(api).toContain('getCount(): number | undefined;');
    expect(api).toContain('getTyped(): string | undefined;');
    expect(api).toContain('getRes(): Resource | undefined;');
    expect(api).toContain('isFlag(): boolean;');
    expect(api).toContain('getFlagObject(): boolean | undefined;');
    expect(api).toContain('getCh(): string;');
    expect(api).toContain('getDay(): Date | undefined;');
    expect(api).toContain('getScore(): number;');
    expect(api).toMatch(/import \{[^}]*\bResource\b[^}]*\} from '@typemf\/core';/);
  });

  it("starts a user's int at 0 and its defaultValueLiteral", () => {
    const impl = content('impl/ItemImpl.ts');
    expect(impl).toMatch(/private _pct: number = 0;/);
    expect(impl).toMatch(/private _pct5: number = 5;/);
    expect(impl).toMatch(/private _score: number = 0;/);
  });

  it('sets instanceClassName in the generated package', () => {
    const impl = content('impl/ShopPackageImpl.ts');
    expect(impl).toMatch(/_Percent\.setInstanceClassName\(["']int["']\)/);
    expect(impl).toMatch(/_Res\.setInstanceClassName\(["']org\.eclipse\.emf\.ecore\.resource\.Resource["']\)/);
    expect(impl).toMatch(/_Score\.setInstanceTypeName\(["']int["']\)/);
    expect(impl).not.toMatch(/_Score\.setInstanceClassName/);
  });

  it('type-checks', () => {
    const program = ts.createProgram(
      files.map((f) => join(dir, f.path)),
      {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
        noEmit: true,
      }
    );
    const diagnostics = ts.getPreEmitDiagnostics(program);
    const formatted = ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCurrentDirectory: () => dir,
      getCanonicalFileName: (f) => f,
      getNewLine: () => '\n',
    });
    expect(diagnostics, formatted).toHaveLength(0);
  });
});

describe('a .ecore data type with only instanceTypeName', () => {
  it('is read by the loader and generated as the type of its erasure', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'typemf-110-'));
    try {
      const path = join(dir, 'score.ecore');
      await writeFile(
        path,
        `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="score" nsURI="http://example.org/score110" nsPrefix="score">
  <eClassifiers xsi:type="ecore:EDataType" name="Score" instanceTypeName="int"/>
  <eClassifiers xsi:type="ecore:EClass" name="Game">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="score" eType="#//Score"/>
  </eClassifiers>
</ecore:EPackage>
`,
        'utf-8'
      );
      const pkg = await loadEcorePackage(path);
      expect(pkg.getEClassifier('Score')!.getInstanceTypeName()).toBe('int');
      const files = generate(pkg, typescriptTemplateSet, {});
      const content = (p: string) => files.find((f) => f.path === p)!.content;
      expect(content('types/Game.ts')).toContain('getScore(): number;');
      expect(content('impl/ScorePackageImpl.ts')).toMatch(/_Score\.setInstanceTypeName\(["']int["']\)/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
