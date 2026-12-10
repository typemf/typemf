import { posix } from 'node:path';
import {
  generationContext,
  isExternal,
  isOutsideGeneration,
  isRelativeLocation,
  PACKAGE_IMPORTS_OPTION,
} from './generation-context.js';
import { inSameTree, packageFolder, packageLabel, packageTree } from './package-tree.js';
import { importCollector } from './import-collector.js';
import { readImportAnnotations } from './type-import-mapping.js';
import {
  detailValue,
  EAnnotation,
  EClass,
  EClassifier,
  EcorePackageImpl,
  EDataType,
  EEnum,
  EGenericType,
  EModelElement,
  ENamedElement,
  EObject,
  EObjectImpl,
  EOperation,
  EPackage,
  EPackageImpl,
  EStructuralFeature,
  ETypedElement,
  getEcoreDataType,
  isEDataType as isDataTypeObject,
  isEPackage,
} from '@typemf/core';

/** The generator's own annotation source. */
export const TYPEMF_GENERATOR_ANNOTATION_SOURCE = 'https://typemf.dev/generator';

/** Real EMF's own GenModel annotation source - where its GenModel keeps an operation's `body`. */
export const ECLIPSE_GENMODEL_ANNOTATION_SOURCE = 'http://www.eclipse.org/emf/2002/GenModel';

/** Real EMF's Ecore annotation source - the documentation fallback (real Ecore.ecore uses it for `constraints`). */
export const ECLIPSE_ECORE_ANNOTATION_SOURCE = 'http://www.eclipse.org/emf/2002/Ecore';

/**
 * The layering rule shared by everything that is read from an element's
 * annotations under a plain key: the `key` detail of the annotation with
 * source https://typemf.dev/generator first, then the same key in the
 * annotation with source `fallbackSource`. Which fallback source applies
 * is decided per thing being read (see documentationOf, operationBody),
 * not globally. Used as written - not checked, not interpreted; an empty
 * value counts as absent (so it falls through to the next layer).
 */
export function layeredAnnotationDetail(
  element: EModelElement,
  key: string,
  fallbackSource: string
): string | undefined {
  for (const source of [TYPEMF_GENERATOR_ANNOTATION_SOURCE, fallbackSource]) {
    const details = element.getEAnnotation(source)?.getDetails();
    const value = details && detailValue(details, key);
    if (value !== undefined && value !== '') return value;
  }
  return undefined;
}

/**
 * An element's documentation: the `documentation` detail, layered - the
 * typemf generator annotation first, the annotation with source
 * http://www.eclipse.org/emf/2002/Ecore as the fallback.
 *
 * NOTE: real EMF keeps `documentation` in the GenModel source
 * (http://www.eclipse.org/emf/2002/GenModel), not the Ecore one - so that
 * is deliberately NOT read here: documentation an EMF-authored .ecore
 * carries under GenModel is ignored unless it is also supplied under one
 * of the two sources above.
 */
export function documentationOf(element: EModelElement): string | undefined {
  return layeredAnnotationDetail(element, 'documentation', ECLIPSE_ECORE_ANNOTATION_SOURCE);
}

/** Lines of generated doc comments are wrapped to this width, indentation included. */
const DOC_COMMENT_WIDTH = 100;

/**
 * Renders a JSDoc block from documentationOf(), or '' if there is none. Lines longer than
 * {@link DOC_COMMENT_WIDTH} are wrapped at spaces; shorter lines are kept as written. Has no
 * trailing newline, since every template puts the declaration on the next line itself.
 */
export function docComment(element: EModelElement, indent = ''): string {
  const doc = documentationOf(element)?.trim();
  if (!doc) return '';
  const single = `${indent}/** ${doc} */`;
  if (!doc.includes('\n') && single.length <= DOC_COMMENT_WIDTH) return single;
  const width = DOC_COMMENT_WIDTH - `${indent} * `.length;
  const lines = doc.split('\n').flatMap((line) => wrapLine(line, width));
  const body = lines.map((line) => (line === '' ? `${indent} *` : `${indent} * ${line}`)).join('\n');
  return `${indent}/**\n${body}\n${indent} */`;
}

/** `line` split at spaces into lines of at most `width` characters; a longer word stays whole. */
function wrapLine(line: string, width: number): string[] {
  if (line.length <= width) return [line];
  const lines: string[] = [];
  let current = '';
  for (const word of line.split(' ')) {
    if (current !== '' && current.length + 1 + word.length > width) {
      lines.push(current);
      current = word;
    } else {
      current = current === '' ? word : `${current} ${word}`;
    }
  }
  lines.push(current);
  return lines;
}

/**
 * An operation's body, in strict priority order:
 *
 *  1. the `body` detail of the annotation with source
 *     https://typemf.dev/generator
 *  2. the `body` detail of the annotation with source
 *     http://www.eclipse.org/emf/2002/GenModel
 *
 * Used as written - not checked, not interpreted; an empty value counts
 * as absent (the operation then gets the throwing stub). Note the second
 * layer is real EMF's own key, where the value is Java source: a real
 * EMF-authored .ecore that carries Java bodies there will have that Java
 * emitted verbatim unless a layer-1 body overrides it - which is the
 * point of the ordering, and the reason a layer-1 body should be added
 * to any operation whose GenModel body isn't valid TypeScript.
 *
 * (Earlier versions read a per-template-set key, `body:typescript`, on
 * the reasoning that one shared key would be ambiguous across multiple
 * target languages. Replaced on request by these two layers.)
 */
export function operationBody(operation: EOperation): string | undefined {
  return layeredAnnotationDetail(operation, 'body', ECLIPSE_GENMODEL_ANNOTATION_SOURCE);
}

/**
 * The annotation source for a structural feature's own custom getter/setter/unsetter
 * bodies: `get`, `set`, `unset` and `isSet` details of the annotation with source
 * https://typemf.dev/generator/feature. Deliberately NOT layered with a
 * GenModel fallback (unlike documentationOf/operationBody) - this source
 * was specified on its own, with no second layer requested.
 */
export const FEATURE_ANNOTATION_SOURCE = 'https://typemf.dev/generator/feature';

function featureDetail(feature: EStructuralFeature, key: string): string | undefined {
  const details = feature.getEAnnotation(FEATURE_ANNOTATION_SOURCE)?.getDetails();
  const value = details && detailValue(details, key);
  return value !== undefined && value !== '' ? value : undefined;
}

/**
 * A feature's custom getter body (`get` detail), used verbatim as the body
 * of its bean getter method - and, so reflective access agrees with the
 * real implementation (the bug found and fixed for
 * EClass.getEAllStructuralFeatures: the generated eGet used to read the
 * STORED FIELD directly, bypassing any computed getter entirely), as what
 * `eGet` calls too. A feature with a custom getter has NO stored field at
 * all - there is nothing for the old field-reading shape to read.
 */
export function featureGetter(feature: EStructuralFeature): string | undefined {
  return featureDetail(feature, 'get');
}

/**
 * A feature's custom setter body (`set` detail), used verbatim as the body
 * of its bean setter method, and what `eSet` delegates to reflectively -
 * replacing the default oldValue/eBasicSetValue/eDidAdd/eDidRemove
 * machinery entirely, since a custom setter defines the feature's true
 * write semantics itself. Only meaningful for a SINGLE-valued feature: a
 * many-valued feature never has a setter method to begin with (real EMF
 * convention - the getter's EList is mutated directly), so a `set` on one
 * stops the generation (findFeatureAnnotationProblems, in validate).
 */
export function featureSetter(feature: EStructuralFeature): string | undefined {
  return featureDetail(feature, 'set');
}

/**
 * A feature's custom unset body (`unset` detail), used verbatim as the body
 * of its case in the generated `eUnset` - replacing the default field reset
 * and its UNSET/SET notification, as EMF's hand-written unsetEType() etc. do
 * (they call the setter with null). Like `set`, only meaningful for a
 * SINGLE-valued feature: a many-valued feature is unset by clearing its list,
 * so an `unset` on one stops the generation (findFeatureAnnotationProblems).
 */
export function featureUnsetter(feature: EStructuralFeature): string | undefined {
  return featureDetail(feature, 'unset');
}

/** The body of a feature's case in the generated `eIsSet` (`isSet` detail), instead of the test whether its value is the default. */
export function featureIsSet(feature: EStructuralFeature): string | undefined {
  return featureDetail(feature, 'isSet');
}

/**
 * Whether a feature with both a custom getter and a custom setter genuinely needs its own backing
 * field - true only when at least one of the two bodies actually references it (`this._name`).
 * EEnumLiteral.literal's getter/setter do ("this._literal ?? this.getName()", "this._literal =
 * value") - it needs a field. A feature whose getter/setter delegate entirely to a DIFFERENT
 * feature (e.g. a "shout" getter/setter that only ever reads/writes "raw") does not - declaring an
 * unused field for it would be dead weight, and checking `eIsSet`/`eUnset` against that field would
 * be flatly wrong (the field never changes, so "is set" would never reflect reality). Found by
 * running this exact case: an earlier version of this rule declared a field for EVERY getter+setter
 * pair unconditionally, breaking any feature that delegates to another one entirely.
 */
export function customBodyNeedsOwnField(feature: EStructuralFeature): boolean {
  const getter = featureGetter(feature);
  const setter = featureSetter(feature);
  if (!getter && !setter) return false;
  const ownFieldRef = new RegExp(`\\bthis\\._${feature.getName()}\\b`);
  return (getter !== undefined && ownFieldRef.test(getter)) || (setter !== undefined && ownFieldRef.test(setter));
}

/**
 * Whether a single-valued feature has no setter at all: either a
 * trivialDerivedFormula (pre-existing, hard-coded), or a custom getter
 * with no custom setter (a feature computed by featureGetter, and nothing
 * says how to write it back). A many-valued feature is unaffected by this
 * (it never has a setter regardless).
 */
export function isReadOnlyFeature(feature: EStructuralFeature): boolean {
  return (
    trivialDerivedFormula(feature) !== undefined ||
    (featureGetter(feature) !== undefined && featureSetter(feature) === undefined)
  );
}

/**
 * A changeable=false feature that isn't otherwise read-only (not derived, no custom getter) still
 * needs a real setter SOMEWHERE - real EMF's own convention (matches this session's earlier
 * containerClass work): a plain, impl-only setter that bypasses eSet/eDidAdd/eDidRemove entirely
 * (direct field assignment, no notification), reachable only by callers with the concrete impl type
 * (bootstrap code, the loader), never through the public interface or reflective eSet.
 */
export function needsImplOnlySetter(feature: EStructuralFeature): boolean {
  return !isReadOnlyFeature(feature) && !feature.isChangeable();
}

/** Feature get/set/unset annotations that cannot work: a `set` or `unset` on a many-valued feature, which has no setter and is unset by clearing its list (see featureSetter and featureUnsetter). The template set's `validate` reports them, so generation stops instead of ignoring the body. */
export function findFeatureAnnotationProblems(pkg: EPackage): string[] {
  const problems: string[] = [];
  for (const classifier of pkg.getEClassifiers()) {
    if (!isEClass(classifier)) continue;
    for (const feature of classifier.getEStructuralFeatures()) {
      if (feature.isMany() && featureSetter(feature) !== undefined) {
        problems.push(
          `${classifier.getName()}.${feature.getName()}: has a \`set\` annotation, but is many-valued - many-valued features never have a setter`
        );
      }
      if (feature.isMany() && featureUnsetter(feature) !== undefined) {
        problems.push(
          `${classifier.getName()}.${feature.getName()}: has an \`unset\` annotation, but is many-valued - many-valued features are unset by clearing their list`
        );
      }
    }
  }
  return problems;
}

/**
 * Real, correct formula bodies for the four derived ETypedElement/
 * EReference features that are trivially computable from the same
 * instance's OTHER stored fields - deliberately NOT extended to the
 * ~14 traversal-based derived features real Ecore.ecore also has
 * (eAllSuperTypes, eAllStructuralFeatures, ...): those would need a real,
 * generically-applicable traversal algorithm, which risks exactly the
 * kind of rushed, undertested logic this project has repeatedly caught
 * bugs in when attempted under time pressure. Applied only at the bean
 * accessor level (getMany(), not the reflective eGet() switch) - a
 * narrow, deliberate, documented inconsistency between the two access
 * paths for just these four features, not a general pattern.
 */
const TRIVIAL_DERIVED_FORMULAS: Record<string, string> = {
  many: 'this.getUpperBound() === -1 || this.getUpperBound() > 1',
  // Verified directly against real EMF's own ETypedElementImpl.isRequired()
  // source (org.eclipse.emf.ecore.impl) while implementing the equivalent
  // reflective dispatch in @typemf/core: it is exactly `lowerBound >= 1`,
  // with NO `!many` check. An earlier version of this formula incorrectly
  // added one; caught only because the hand-written @typemf/core port
  // (built independently, then checked against the same source) disagreed
  // with this file.
  required: 'this.getLowerBound() >= 1',
  container: '(this.getEOpposite()?.isContainment() ?? false)',
  eReferenceType: '(this.getEType() as EClass | undefined)',
  eAttributeType: '(this.getEType() as EDataType | undefined)',
};

/** The real formula body for a trivially-computable derived feature, or undefined if `feature` isn't one of the four. */
export function trivialDerivedFormula(feature: EStructuralFeature): string | undefined {
  if (!feature.isDerived()) return undefined;
  return TRIVIAL_DERIVED_FORMULAS[feature.getName()!];
}

/**
 * The TypeScript type name for a classifier's scalar form (no EList
 * wrapping). `undefined`, a feature without a type, reads as @typemf/core's
 * EObject.
 */
export function tsScalarType(type: EClassifier | ETypedElement | undefined): string {
  if (type !== undefined && isTypedElement(type)) return tsTypeReference(type.getEType(), type.getEGenericType());
  return tsTypeReference(type, undefined);
}

/** ETypedElement vs EClassifier - only a typed element has getEType(). */
function isTypedElement(x: EClassifier | ETypedElement): x is ETypedElement {
  return 'getEType' in x;
}

/**
 * The TypeScript text for a reference to `classifier`, including type
 * arguments when the classifier is generic (declares eTypeParameters):
 * one argument per declared parameter, in order - the corresponding
 * eTypeArgument of `genericType` where it is present and bound (to a
 * classifier, or to an enclosing type parameter), and `unknown` where it
 * is missing or unbound (Ecore's `<eTypeArguments/>`). So an EJavaClass
 * used with no argument at all and one used with an explicitly empty
 * argument both read `TypeScriptClass<unknown>`, and EJavaClass<EString>
 * reads `TypeScriptClass<string>` (through the argument's own datatype
 * resolution).
 */
function tsTypeReference(classifier: EClassifier | undefined, genericType: EGenericType | undefined): string {
  const base = tsBaseType(classifier);
  const parameterCount = typeParameterCount(classifier);
  if (parameterCount === 0) return base;
  // The bound of a type parameter: the interface generated for it has no type parameters (#38).
  if (genericType?.getETypeParameter() !== undefined && classifier && isEClass(classifier)) return base;
  const given = genericType?.getETypeArguments();
  const args: string[] = [];
  for (let i = 0; i < parameterCount; i++) {
    const argument = given !== undefined && i < given.size() ? given.get(i) : undefined;
    args.push(argument === undefined ? 'unknown' : tsGenericArgument(argument));
  }
  return `${base}<${args.join(', ')}>`;
}

/**
 * The number of type parameters of `classifier`. Ecore's `EJavaClass` has its `T` in `Ecore.ecore`,
 * but core's generated Ecore package, which a user's model refers to, describes no type parameters
 * (#38): it counts one, so that its type reads `TypeScriptClass<unknown>` as documented above.
 */
export function typeParameterCount(classifier: EClassifier | undefined): number {
  const count = classifier?.getETypeParameters().size() ?? 0;
  if (count === 0 && classifier && isEcoreClassifier(classifier) && classifier.getName() === 'EJavaClass') return 1;
  return count;
}

function tsGenericArgument(argument: EGenericType): string {
  const classifier = argument.getEClassifier();
  if (classifier) return tsTypeReference(classifier, argument);
  const parameter = argument.getETypeParameter();
  if (parameter) return parameter.getName()!;
  return 'unknown';
}

/**
 * Every classifier bound anywhere inside `genericType`'s type arguments,
 * recursively (not `genericType`'s own classifier - that is the element's
 * eType, handled separately) - needed so the templates can register the
 * imports the emitted type arguments require.
 */
export function genericArgumentClassifiers(genericType: EGenericType | undefined): EClassifier[] {
  const result: EClassifier[] = [];
  const visit = (gt: EGenericType) => {
    for (const argument of gt.getETypeArguments()) {
      const classifier = argument.getEClassifier();
      if (classifier) result.push(classifier);
      visit(argument);
    }
  };
  if (genericType) visit(genericType);
  return result;
}

/** The type's own name/text with no type arguments: EObject for an absent type, the layered datatype text, or the classifier's name. */
function tsBaseType(classifier: EClassifier | undefined): string {
  if (!classifier) {
    // Emitting a bare "EObject" is a real reference to the foundational
    // type - record it, same as any other emitted type.
    importCollector.add({ name: 'EObject', location: 'types', foundational: true });
    return 'EObject';
  }
  if (isEDataType(classifier)) return tsPrimitiveType(classifier);
  // EClass or EEnum: the generated api-layer type shares the classifier's own name. A classifier of
  // this package is imported by the templates (see referencedApiTypes), any other one here.
  if (isExternal(classifier)) return typeRef(classifier);
  return classifier.getName()!;
}

/**
 * The name of `classifier` in the generated code, as a type: its own name, or for a class of another
 * package whose name a class of this package (or an earlier one of another package) has,
 * `<Prefix>_<Name>`, as EMF's `GenPackage.getClassUniqueName()` (see classifierNames).
 */
export function typeName(classifier: EClassifier): string {
  if (!isExternal(classifier)) return classifier.getName()!;
  return classifierNames().types.get(classifier) ?? classifier.getName()!;
}

/** The name of `eClass`'s method in the Switch, without `case`: as {@link typeName}, but as EMF names its cases. */
export function caseName(eClass: EClass): string {
  return classifierNames().cases.get(eClass) ?? eClass.getName()!;
}

/**
 * {@link typeName} of `classifier`, an EClass or EEnum, whose import it registers: from the
 * generated package's `types/`, from `@typemf/core` for Ecore's, or through `package-imports` for
 * another package's, under that name.
 */
export function typeRef(classifier: EClassifier): string {
  const name = typeName(classifier);
  addClassifierImport(classifier, name, classifier.getName()!, 'types');
  return name;
}

/** The name of the `Impl` of `eClass` in the generated code, whose import it registers, as {@link typeRef}. */
export function implRef(eClass: EClass): string {
  const name = `${typeName(eClass)}Impl`;
  addClassifierImport(eClass, name, `${eClass.getName()}Impl`, 'impl');
  return name;
}

function addClassifierImport(
  classifier: EClassifier,
  name: string,
  exportName: string,
  folder: 'types' | 'impl'
): void {
  const alias = name === exportName ? {} : { exportName };
  if (!isExternal(classifier)) importCollector.add({ name, location: folder, foundational: false });
  else if (isEcoreClassifier(classifier)) importCollector.add({ name, ...alias, location: folder, foundational: true });
  else
    importCollector.add({
      name,
      ...alias,
      location: folder,
      foundational: false,
      from: otherPackageImport(classifier.getEPackage()!, folder, exportName),
    });
}

/**
 * The names of the classes of other packages in the code generated for the package, as types and
 * in the Switch, as EMF's `GenPackageImpl.SwitchHelper`: the classes of the package keep their
 * names; a class of another package gets its name if no class before it has it, else
 * `<Prefix>_<Name>`, the prefix being its package's name with a capital (`Base_Module`), else
 * `<Name>_1`, `<Name>_2`, …. The Switch
 * goes through the supertypes of the package's classes, in order; the types also through the types
 * of their features and operations, and count the package's enums as taken.
 */
function classifierNames(): ClassifierNames {
  generationContext.classifierNames ??= computeClassifierNames(generationContext.pkg!);
  return generationContext.classifierNames;
}

type ClassifierNames = NonNullable<typeof generationContext.classifierNames>;

function computeClassifierNames(pkg: EPackage): ClassifierNames {
  const isOther = (classifier: EClassifier) => classifier.getEPackage() !== pkg;
  const classes = eClassesOf(pkg);
  const superTypes: EClassifier[] = [];
  const referenced: EClassifier[] = [];
  const reference = (list: EClassifier[], classifier: EClassifier | undefined) => {
    if (
      classifier !== undefined &&
      (isEClass(classifier) || isEEnum(classifier)) &&
      isOther(classifier) &&
      !isEcoreEObject(classifier) &&
      !list.includes(classifier)
    )
      list.push(classifier);
  };
  for (const eClass of classes) for (const superType of eClass.getEAllSuperTypes()) reference(superTypes, superType);
  referenced.push(...superTypes);
  const referenceTyped = (element: ETypedElement) => {
    reference(referenced, element.getEType());
    for (const argument of genericArgumentClassifiers(element.getEGenericType())) reference(referenced, argument);
  };
  for (const eClass of classes) {
    for (const feature of eClass.getEAllStructuralFeatures()) referenceTyped(feature);
    for (const operation of eClass.getEAllOperations()) {
      referenceTyped(operation);
      for (const parameter of operation.getEParameters()) referenceTyped(parameter);
      for (const exception of operation.getEExceptions()) reference(referenced, exception);
    }
  }
  const enums = pkg.getEClassifiers().toArray().filter(isEEnum);
  return {
    types: uniqueNames([...classes, ...enums], referenced),
    cases: uniqueNames(classes, superTypes),
  };
}

function uniqueNames(own: EClassifier[], others: EClassifier[]): Map<EClassifier, string> {
  const taken = new Set(own.map((c) => c.getName()!));
  const names = new Map<EClassifier, string>();
  for (const classifier of others) {
    const name = classifier.getName()!;
    const alternate = `${ucfirst(classifier.getEPackage()!.getName() ?? '')}_${name}`;
    let chosen = !taken.has(name) ? name : !taken.has(alternate) ? alternate : undefined;
    // Both taken: `<Name>_1`, `<Name>_2`, …, as EMF's `GenBaseImpl.UniqueNameHelper.add`.
    for (let i = 1; chosen === undefined; i++) if (!taken.has(`${name}_${i}`)) chosen = `${name}_${i}`;
    taken.add(chosen);
    names.set(classifier, chosen);
  }
  return names;
}

/** Whether `classifier` is Ecore's EObject, as EMF's `GenClass.isEObject()`: not a user's class of that name. */
export function isEcoreEObject(classifier: EClassifier): boolean {
  return isEClass(classifier) && classifier.getName() === 'EObject' && isEcoreClassifier(classifier);
}

/** Whether `element` belongs to a package generated somewhere else: not in the tree being generated (#35). */
function isOfOtherGeneration(element: EObject): boolean {
  let owner: EObject | undefined = element;
  while (owner !== undefined && !isEPackage(owner)) owner = owner.eContainer();
  return isOutsideGeneration(owner as EPackage | undefined);
}

/** Whether `classifier` is one of Ecore's. */
export function isEcoreClassifier(classifier: EClassifier): boolean {
  return isEcorePackage(classifier.getEPackage());
}

/** Whether `pkg` is Ecore, also one read from a file. */
export function isEcorePackage(pkg: EPackage | undefined): boolean {
  return pkg?.getNsURI() === EcorePackageImpl.eINSTANCE.getNsURI();
}

/**
 * The module the generated file `file` of another package `pkg` is imported from, taken from the
 * `package-imports` option: the file inside a relative location, or the module itself.
 *
 * @throws Error if the option has no entry for `pkg`.
 */
function otherPackageImport(pkg: EPackage, folder: 'types' | 'impl', file: string): string {
  const nsURI = pkg.getNsURI() ?? '';
  const location = inSameTree(pkg, generationContext.pkg!)
    ? sameTreeLocation(pkg)
    : generationContext.packageImports.get(nsURI);
  if (location === undefined) {
    throw new Error(
      `The package '${nsURI}' is referenced, but the "${PACKAGE_IMPORTS_OPTION}" option has no entry for it.`
    );
  }
  if (!isRelativeLocation(location)) return location;
  const path = posix.join(location, folder, `${file}.js`);
  return path.startsWith('.') ? path : `./${path}`;
}

/**
 * The folder of `pkg`, a package of the same `.ecore` file as the one being generated (its root, a
 * subpackage, a sibling), as a `package-imports` location: relative to the output directory (#35).
 */
function sameTreeLocation(pkg: EPackage): string {
  return `./${packageFolder(pkg)}`;
}

/**
 * A message for each generic supertype of a class of `pkg` that is missing from its `eSuperTypes`.
 * Core counts its features, but the generated package registers only `eSuperTypes` (#38), so the
 * feature IDs in the generated code would not match those at runtime.
 */
export function findUnregisteredGenericSuperTypes(pkg: EPackage): string[] {
  const messages: string[] = [];
  for (const classifier of pkg.getEClassifiers()) {
    if (!isEClass(classifier)) continue;
    for (const generic of classifier.getEGenericSuperTypes()) {
      const superType = generic.getEClassifier();
      if (superType !== undefined && isEClass(superType) && !classifier.getESuperTypes().contains(superType))
        messages.push(
          `${classifier.getName()}: the generic supertype ${superType.getName()} is not in eSuperTypes, which is not supported yet`
        );
    }
  }
  return messages;
}

/**
 * The expression for a classifier of another package in the generated package class: the accessor
 * on that package's PackageImpl singleton, whose import it registers.
 */
export function otherPackageClassifierExpr(classifier: EClassifier): string {
  return `${otherPackageInstance(classifier)}.${classifierAccessor(classifier)}()`;
}

/**
 * The expression for a feature of another package in the generated package class, such as the
 * opposite or a key of a reference: the accessor on that package's PackageImpl singleton, whose
 * import it registers.
 */
export function otherPackageFeatureExpr(feature: EStructuralFeature): string {
  return `${otherPackageInstance(feature.getEContainingClass()!)}.${featureAccessor(feature)}()`;
}

/**
 * The expression for `feature` in a generated `Impl` of the package: through the package's own
 * reference, or for a feature of another package mixed in from a later supertype, through that
 * package's PackageImpl singleton, whose import it registers.
 */
export function featureRefExpr(feature: EStructuralFeature): string {
  if (isExternal(feature.getEContainingClass()!)) return otherPackageFeatureExpr(feature);
  const ref = `get${packageClassName(generationContext.pkg!)}Ref`;
  importCollector.add({
    name: ref,
    location: 'impl',
    file: `${packageClassName(generationContext.pkg!)}Ref`,
    foundational: false,
  });
  return `${ref}().${featureAccessor(feature)}()`;
}

/** `<X>PackageImpl.eINSTANCE` of the package of `classifier`, whose import it registers. */
function otherPackageInstance(classifier: EClassifier): string {
  return `${otherPackageClass(classifier.getEPackage()!)}.eINSTANCE`;
}

/** The PackageImpl class of another package `pkg`, whose import it registers. */
export function otherPackageClass(pkg: EPackage): string {
  const implName = isEcorePackage(pkg) ? 'EcorePackageImpl' : `${packageClassName(pkg)}Impl`;
  if (isEcorePackage(pkg)) importCollector.add({ name: implName, location: 'impl', foundational: true });
  else
    importCollector.add({
      name: implName,
      location: 'impl',
      foundational: false,
      from: otherPackageImport(pkg, 'impl', implName),
    });
  return implName;
}

export interface ResolvedDataTypeText {
  /** The TypeScript type text to emit wherever this datatype is used. */
  text: string;
  /** The import this use needs, if the datatype has import information that applies (see resolveDataTypeTs): the symbol and the module it comes from (see ImportEntry.from). Independent of where `text` came from. */
  importName?: string;
  importFrom?: string;
}

/**
 * The layered resolution of what TypeScript type text an EDataType
 * stands for, wherever it occurs (attribute/reference type, operation
 * return type, parameter type, ...), in strict priority order - and with
 * NO built-in knowledge of any datatype: every mapping comes from the
 * metamodel (or the mapping supplied alongside it), and a missing one is
 * a fix there, not something the generator papers over.
 *
 *  1. The `type` detail of the datatype's annotation with source
 *     https://typemf.dev/generator - the text, as written.
 *  2. The `type` detail of Ecore's datatype of the same Java class
 *     (getEcoreDataType: `instanceClassName="int"` gives EInt's `number`,
 *     `java.util.Date` EDate's `Date`) - as EMF's generator uses the
 *     instance class as the Java type.
 *  3. The datatype's `instanceClassName`, as written, if set.
 *  4. The datatype's name, as written.
 *
 * Separately from which layer supplied the text, the datatype's IMPORT
 * information (TypeImportMapping: the explicit mapping entry if there is
 * one, else its annotation with source https://typemf.dev/generator/import)
 * says what to import when it is used: its `type` symbol, from `from` if
 * the datatype is EXTERNAL (belongs to a package outside the tree being
 * generated, see isOutsideGeneration) or from `internal-from` (falling back
 * to `from`) if INTERNAL - also for a datatype of another package of the
 * same .ecore file, which is generated into the same output directory.
 * If the key that applies is absent, no import is registered - the text is
 * still emitted, so a missing import shows up as a compile error naming
 * the type.
 * When the text comes from Ecore's datatype (layer 2) and the datatype has no
 * import information of its own, Ecore's datatype's import applies, as an
 * external one (`Resource` from `@typemf/core`).
 *
 * Nothing is checked or interpreted.
 */
export function resolveDataTypeTs(dataType: EDataType): ResolvedDataTypeText {
  const { ecoreDataType, ...resolved } = resolveDataTypeText(dataType);
  const own = generationContext.typeImports.lookup(dataType);
  if (own !== undefined) {
    const source = isOutsideGeneration(dataType.getEPackage()) ? own.from : (own.internalFrom ?? own.from);
    if (source !== undefined) return { ...resolved, importName: own.type, importFrom: source };
    return resolved;
  }
  // The text is Ecore's datatype's: so is the import, from outside, as for any other package's type.
  const ecoreImport = ecoreDataType && generationContext.typeImports.lookup(ecoreDataType);
  if (ecoreImport?.from !== undefined)
    return { ...resolved, importName: ecoreImport.type, importFrom: ecoreImport.from };
  return resolved;
}

/** The `type` detail of a datatype's generator annotation, if it has a non-empty one. */
function typeDetail(dataType: EDataType): string | undefined {
  const details = dataType.getEAnnotation(TYPEMF_GENERATOR_ANNOTATION_SOURCE)?.getDetails();
  const type = details && detailValue(details, 'type');
  return type !== undefined && type !== '' ? type : undefined;
}

function resolveDataTypeText(dataType: EDataType): ResolvedDataTypeText & { ecoreDataType?: EDataType } {
  const annotated = typeDetail(dataType);
  if (annotated !== undefined) return { text: annotated };
  const ecoreDataType = getEcoreDataType(dataType);
  const ecoreText = ecoreDataType && typeDetail(ecoreDataType);
  if (ecoreDataType !== undefined && ecoreText !== undefined) return { text: ecoreText, ecoreDataType };
  const instanceClassName = dataType.getInstanceClassName();
  if (instanceClassName !== undefined && instanceClassName !== '') return { text: instanceClassName };
  return { text: dataType.getName()! };
}

/**
 * Registers the imports a body declares - an operation's, or (see
 * FEATURE_ANNOTATION_SOURCE) a feature's custom getter/setter: one
 * annotation with source https://typemf.dev/generator/import per import
 * (`type` = the symbol; `from` / `internal-from` reuse a datatype's detail
 * names, but NOT its external/internal MEANING - see below).
 *
 * The body of an element of the tree being generated (this package or
 * another package of its .ecore file, #35) becomes part of the generated
 * code: `internal-from` applies, falling back to `from`. The body of an
 * element of a package generated elsewhere - an operation or feature
 * mixed in from a later supertype of that package (#36) - is copied into
 * this package's code, so its imports come from outside, as a datatype of
 * another package's do (see resolveDataTypeTs): `from` applies. Returns '' - it
 * is called for its effect, from the template that emits the body.
 */
export function registerBodyImports(element: EModelElement): string {
  const external = isOfOtherGeneration(element);
  for (const entry of readImportAnnotations(element)) {
    const source = external ? entry.from : (entry.internalFrom ?? entry.from);
    if (source !== undefined)
      importCollector.add({ name: entry.type, location: 'root', foundational: false, from: source });
  }
  return '';
}

function tsPrimitiveType(dataType: EDataType): string {
  const resolved = resolveDataTypeTs(dataType);
  if (resolved.importName !== undefined && resolved.importFrom !== undefined) {
    importCollector.add({
      name: resolved.importName,
      location: 'root',
      foundational: false,
      from: resolved.importFrom,
    });
  }
  return resolved.text;
}

/**
 * The EDataTypes that map to real TypeScript primitives with a genuine
 * zero-value, mirroring real Java EMF's own primitive/wrapper distinction
 * exactly: EBoolean/EInt/ELong/EFloat/EDouble/EShort/EByte/EChar correspond
 * to Java's `boolean`/`int`/`long`/`float`/`double`/`short`/`byte`/`char`
 * (never null, always has a real default) - EBooleanObject/EIntegerObject/etc.
 * are the wrapper counterparts (can be null/absent) and are NOT included
 * here. EString is deliberately excluded too: `String` has no primitive
 * counterpart in Java at all. A datatype of the user's counts by its Java
 * class (getEcoreDataType): `instanceClassName="int"` is EInt.
 */
const PRIMITIVE_VALUE_DATATYPE_NAMES = new Set([
  'EBoolean',
  'EInt',
  'ELong',
  'EFloat',
  'EDouble',
  'EShort',
  'EByte',
  'EChar',
]);

/** The name of Ecore's datatype `classifier` stands for (see getEcoreDataType), if any. */
function ecoreDataTypeName(classifier: EClassifier | undefined): string | undefined {
  return classifier !== undefined && isEDataType(classifier) ? getEcoreDataType(classifier)?.getName() : undefined;
}

export function isPrimitiveValueType(classifier: EClassifier | undefined): boolean {
  return PRIMITIVE_VALUE_DATATYPE_NAMES.has(ecoreDataTypeName(classifier) ?? '');
}

/**
 * The value the text `literal` stands for, converted as core converts values of `ecoreDataType`.
 *
 * @throws Error if `literal` is not a value of the type.
 */
function defaultOfLiteral(ecoreDataType: EDataType, literal: string): unknown {
  return EcorePackageImpl.eINSTANCE.getEFactoryInstance()!.createFromString(ecoreDataType, literal);
}

/** A string, number, bigint or boolean as TypeScript source. */
function literalSource(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'bigint') return `${value}n`;
  // String(-0) is "0".
  return Object.is(value, -0) ? '-0' : String(value);
}

/**
 * The initial value of a stored field of a primitive data type, as TypeScript source: the
 * feature's `defaultValueLiteral` if it has one, else `false` for a boolean, `0n` for a long,
 * `'\u0000'` for a char and `0` for the other numeric types. The type is that of Ecore's data
 * type of the same Java class.
 *
 * @throws Error if the `defaultValueLiteral` is not a valid value of the type.
 */
export function primitiveDefaultValue(feature: ETypedElement): string {
  const literal =
    'getDefaultValueLiteral' in feature ? (feature as EStructuralFeature).getDefaultValueLiteral() : undefined;
  const type = getEcoreDataType(feature.getEType()!)!;
  if (literal !== undefined) {
    try {
      return literalSource(defaultOfLiteral(type, literal));
    } catch {
      throw new Error(`Invalid defaultValueLiteral '${literal}' for feature '${feature.getName()}'.`);
    }
  }
  switch (type.getName()) {
    case 'EBoolean':
      return 'false';
    case 'ELong':
      return '0n';
    case 'EChar':
      return "'\\u0000'";
    default:
      return '0';
  }
}

/** The test whether `value`, an expression for the value of a feature of a primitive data type, is not its default. */
export function primitiveIsNotDefault(feature: ETypedElement, value: string): string {
  return isNotLiteral(value, primitiveDefaultValue(feature), false);
}

/** The test whether the expression `value` is not `literal` (see literalSource); `signedZero`: -0 is not 0. */
function isNotLiteral(value: string, literal: string, signedZero: boolean): string {
  if (literal === 'NaN') return `!Number.isNaN(${value})`;
  if (signedZero && (literal === '0' || literal === '-0')) return `!Object.is(${value}, ${literal})`;
  return `${value} !== ${literal}`;
}

/** Ecore's data types, other than the primitive ones, whose values are strings, numbers, bigints or booleans. */
const LITERAL_DATATYPE_NAMES = new Set([
  'EBigDecimal',
  'EBigInteger',
  'EBooleanObject',
  'EByteObject',
  'ECharacterObject',
  'EDoubleObject',
  'EFloatObject',
  'EIntegerObject',
  'ELongObject',
  'EShortObject',
  'EString',
]);

/** How a generated class keeps the default of a single-valued attribute (see attributeDefault). */
export interface AttributeDefault {
  /** The default as TypeScript source. */
  value: string;
  /**
   * Where the default is: `field`, the field starts with it; `getter`, the field is `undefined`
   * while the attribute is unset, and the getter returns the default for it; `computed`, there is
   * no field, and a `get` body computes the value.
   */
  kind: 'field' | 'getter' | 'computed';
  /** Whether the attribute is never `undefined`. */
  required: boolean;
  /** The test whether the attribute is set, as TypeScript source. */
  isSet: string;
  /** Whether the default is read from the metadata, by static members of the class. */
  fromMetadata: boolean;
}

/** The enum literal an attribute of the type `eEnum` starts with, as in EMF: the one of its `defaultValueLiteral`, else the first one. */
function defaultEnumLiteral(feature: EStructuralFeature, eEnum: EEnum): string | undefined {
  const literals = eEnum.getELiterals().toArray();
  const declared = literals.find((literal) => literal.getLiteral() === feature.getDefaultValueLiteral());
  return (declared ?? literals[0])?.getName();
}

/** Ecore's data type that converts the default of an attribute of `type` to a literal, if its default is one. */
function literalDataType(type: EDataType): EDataType | undefined {
  const ecoreDataType = getEcoreDataType(type);
  if (ecoreDataType === undefined || !LITERAL_DATATYPE_NAMES.has(ecoreDataType.getName()!)) return undefined;
  // A `type` of the user's own may need other values than Ecore's data type.
  return type !== ecoreDataType && typeDetail(type) !== undefined ? undefined : ecoreDataType;
}

/**
 * The default of a single-valued attribute in the generated `Impl` of `eClass`, or `undefined` for
 * one without a default, for a primitive one (see primitiveDefaultValue) and for one whose `get`
 * body decides what it reads as. As in EMF, an enum has a default unless it has no literals, any
 * other type only with a `defaultValueLiteral`. It is written as a literal where the value has one,
 * and read from the metadata otherwise (`Date`, `Uint8Array`, data types of the user's).
 */
export function attributeDefault(feature: EStructuralFeature, eClass: EClass): AttributeDefault | undefined {
  const type = feature.getEType();
  if (type === undefined || feature.isMany() || isEReference(feature) || isPrimitiveValueType(type)) return undefined;
  if (trivialDerivedFormula(feature) !== undefined) return undefined;

  const unsettable = feature.isUnsettable();
  const computed = featureGetter(feature) !== undefined;
  if (computed && (unsettable || customBodyNeedsOwnField(feature))) return undefined;
  const kind = computed
    ? 'computed'
    : unsettable || featureSetter(feature) !== undefined || featureUnsetter(feature) !== undefined
      ? 'getter'
      : 'field';

  const field = `this._${feature.getName()}`;
  const current = computed ? `this.${beanGetterName(feature)}()` : field;
  const result = (value: string, isNotDefault: string, fromMetadata = false): AttributeDefault => ({
    value,
    kind,
    required: isEEnum(type),
    isSet: unsettable
      ? `${field} !== undefined`
      : kind === 'getter'
        ? `${field} !== undefined && ${isNotDefault}`
        : isNotDefault,
    fromMetadata,
  });

  if (isEEnum(type)) {
    const literal = defaultEnumLiteral(feature, type);
    if (literal === undefined) return undefined;
    const value = `${tsScalarType(feature)}.${literal}`;
    return result(value, `${current} !== ${value}`);
  }

  const literal = feature.getDefaultValueLiteral();
  if (literal === undefined || !isEDataType(type)) return undefined;
  const ecoreDataType = literalDataType(type);
  if (ecoreDataType !== undefined) {
    const value = literalSource(defaultOfLiteral(ecoreDataType, literal));
    const floatingPoint = /^E(Double|Float)Object$/.test(ecoreDataType.getName()!);
    return result(value, isNotLiteral(current, value, floatingPoint));
  }
  const statics = `${eClass.getName()}Impl.${feature.getName()}Default`;
  return result(statics, `!${statics}Equals(${current})`, true);
}

/**
 * The attributes whose default value is not a value of their type, by core's conversion. Not checked
 * are a data type of the user's whose default the user's factory converts (see attributeDefault), and
 * an enum, which then starts with its first literal, as in EMF.
 */
export function findInvalidDefaults(pkg: EPackage): string[] {
  const problems: string[] = [];
  for (const eClass of eClassesOf(pkg)) {
    for (const feature of eClass.getEStructuralFeatures()) {
      const literal = feature.getDefaultValueLiteral();
      const type = feature.getEType();
      if (literal === undefined || type === undefined || feature.isMany() || isEReference(feature)) continue;
      if (!isEDataType(type)) continue;
      const checked = isPrimitiveValueType(type) || isEcoreClassifier(type) || literalDataType(type) !== undefined;
      const ecoreDataType = checked ? getEcoreDataType(type) : undefined;
      if (ecoreDataType === undefined) continue;
      try {
        defaultOfLiteral(ecoreDataType, literal);
      } catch {
        problems.push(
          `${eClass.getName()}.${feature.getName()}: the default value '${literal}' is not a value of ${type.getName()}`
        );
      }
    }
  }
  return problems;
}

/**
 * A feature's scalar TypeScript type, with " | undefined" appended UNLESS
 * the type is one of the real JS-primitive-with-a-zero-value EDataTypes
 * (see isPrimitiveValueType) - those never need the union, since a
 * generated field for one always has a real value (the zero-default),
 * never a genuine absence. Prefer this over manually appending
 * " | undefined" to tsScalarType()'s result in a template, so the
 * primitive-type exception lives in one place.
 */
export function tsOptionalScalarType(type: EClassifier | ETypedElement | undefined): string {
  const scalar = tsScalarType(type);
  const classifier = type !== undefined && isTypedElement(type) ? type.getEType() : type;
  if (classifier && isPrimitiveValueType(classifier)) return scalar;
  // `unknown | undefined` is just `unknown` - already includes "unset"; a wrapper type's text
  // (`number | undefined` of EIntegerObject) already has it.
  if (scalar === 'unknown' || /\|\s*undefined$/.test(scalar)) return scalar;
  return `${scalar} | undefined`;
}

/** Whether a single-valued feature is an enum attribute that always has a value: unless its enum has no literals or a `get` body computes it. */
export function isEnumWithValue(feature: EStructuralFeature): boolean {
  const type = feature.getEType();
  return (
    type !== undefined &&
    isEEnum(type) &&
    !type.getELiterals().isEmpty() &&
    featureGetter(feature) === undefined &&
    trivialDerivedFormula(feature) === undefined
  );
}

/** The type of a single-valued feature's getter: tsOptionalScalarType, without `undefined` for an enum that always has a value. */
export function tsGetterType(feature: EStructuralFeature): string {
  return isEnumWithValue(feature) ? tsScalarType(feature) : tsOptionalScalarType(feature);
}

/**
 * "getTitle" or, for a single-valued attribute of a Java `boolean` (EBoolean, or a datatype of the
 * user's with `instanceClassName="boolean"`), "isPublished" - as EMF's generator, whose
 * `java.lang.Boolean` keeps "get". Deliberately does NOT affect many-valued features (an
 * EList<boolean> has no sensible "isX" reading) or the setter (which stays "setX").
 */
export function beanGetterName(feature: EStructuralFeature): string {
  if (!feature.isMany() && ecoreDataTypeName(feature.getEType()) === 'EBoolean') {
    return `is${ucfirst(feature.getName()!)}`;
  }
  return `get${ucfirst(feature.getName()!)}`;
}

/** The full TypeScript type for a feature's getter/setter, including EList<T> for many-valued features. */
export function tsFeatureType(feature: ETypedElement): string {
  const scalar = tsScalarType(feature);
  if ('isMany' in feature && (feature as { isMany(): boolean }).isMany()) {
    return listType(scalar);
  }
  return scalar;
}

/** `EList<scalar>`, whose import it registers. */
function listType(scalar: string): string {
  importCollector.add({ name: 'EList', location: 'types', foundational: true });
  return `EList<${scalar}>`;
}

/** Whether a single-valued feature's getter/setter type should be nullable (unset is a real possibility). */
export function isOptional(feature: EStructuralFeature): boolean {
  return !feature.isRequired();
}

export function isEClass(classifier: EClassifier): classifier is EClass {
  return 'getEStructuralFeatures' in classifier;
}

export function isEEnum(classifier: EClassifier): classifier is EEnum {
  return 'getELiterals' in classifier;
}

export function isEDataType(classifier: EClassifier): classifier is EDataType {
  return !isEClass(classifier) && !isEEnum(classifier);
}

export function isEReference(feature: EStructuralFeature): boolean {
  return 'isContainment' in feature;
}

/** "name: Type, name2: Type2" for an operation's parameter list. */
export function paramList(operation: EOperation): string {
  return operation
    .getEParameters()
    .toArray()
    .map((p) => `${p.getName()}: ${tsFeatureType(p)}`)
    .join(', ');
}

/** Like paramList, but every parameter is optional ("name?: type") - for the merged implementation signature of an auto-resolved overload set (see metaclassAccessorCollision). */
export function optionalParamList(operation: EOperation): string {
  return operation
    .getEParameters()
    .toArray()
    .map((p) => `${p.getName()}?: ${tsFeatureType(p)}`)
    .join(', ');
}

/** "name, name2" - just the argument names, e.g. for a super-call passthrough. */
export function argList(operation: EOperation): string {
  return operation
    .getEParameters()
    .toArray()
    .map((p) => p.getName())
    .join(', ');
}

/**
 * Groups a class's own operations by name, preserving first-seen order -
 * needed because real Ecore.ecore has genuine overloaded operations
 * (EEnum.getEEnumLiteral, by name and by value) and a TS class can only
 * have ONE method body per name, unlike an interface, which supports
 * overloads natively (so only the impl side needs this grouping, not the
 * types/ interface side - see the loop in eclass.njk). Scoped to
 * same-arity overloads only, matching what real Ecore.ecore actually
 * has - a genuine arity mismatch within one name is not handled (see
 * NOTES.md).
 */
export function groupOperationsByName(operations: Iterable<EOperation>): EOperation[][] {
  const groups = new Map<string, EOperation[]>();
  for (const op of operations) {
    const list = groups.get(op.getName()!);
    if (list) list.push(op);
    else groups.set(op.getName()!, [op]);
  }
  return [...groups.values()];
}

/** "name" if every name in `names` is identical, otherwise "nameOrValueOrEtc" - used to synthesize a merged parameter name for an overload group. */
function mergeNames(names: string[]): string {
  const unique = [...new Set(names)];
  return (
    unique[0] +
    unique
      .slice(1)
      .map((n) => `Or${ucfirst(n)}`)
      .join('')
  );
}

interface MergedParam {
  name: string;
  type: string;
  /** Present in only some of the overloads - so optional in the implementation signature. */
  optional: boolean;
}

/**
 * The implementation signature's parameters for a group of same-named
 * operations, one per position up to the LONGEST overload: each position's
 * type is the union of every overload's type there (among the overloads
 * that have that position), and its name is synthesized via mergeNames()
 * when they used different names (getEEnumLiteral(name)/getEEnumLiteral(value)
 * merges to "nameOrValue"). A position not every overload has is optional -
 * positions are prefixes, so the required ones always come first.
 */
function mergedParams(group: EOperation[]): MergedParam[] {
  const arity = Math.max(...group.map((op) => op.getEParameters().size()));
  const params: MergedParam[] = [];
  for (let i = 0; i < arity; i++) {
    const having = group.filter((op) => op.getEParameters().size() > i);
    params.push({
      name: mergeNames(having.map((op) => op.getEParameters().get(i)!.getName()!)),
      type: [...new Set(having.map((op) => tsFeatureType(op.getEParameters().get(i)!)))].join(' | '),
      optional: having.length < group.length,
    });
  }
  return params;
}

/**
 * The merged implementation signature's parameter list for a group of
 * same-named operations (see mergedParams; different arities included).
 * For a group of exactly one operation, this is identical to paramList().
 */
export function mergedParamList(group: EOperation[]): string {
  const first = group[0]!;
  if (group.length === 1) return paramList(first);
  return mergedParams(group)
    .map((p) => `${p.name}${p.optional ? '?' : ''}: ${p.type}`)
    .join(', ');
}

/** How the generated `Impl` of a class implements an operation. */
export interface OperationImplementation {
  /** The one whose parameters, and body if it has one, are taken. */
  operation: EOperation;
  /** It only calls the method of the `Impl` the class extends. */
  callsSuper: boolean;
  /** The interface's method never returns `undefined`, but the body or the extended `Impl`'s method may. */
  required: boolean;
}

/** The entry of `operation`, by default its own body. */
export function implementationOf(
  operation: EOperation,
  implementations: OperationImplementation[]
): OperationImplementation {
  return implementations.find((i) => i.operation === operation) ?? { operation, callsSuper: false, required: false };
}

/** The return type of the method that implements an operation. */
export function implementationReturnType({ operation, required }: OperationImplementation): string {
  return required ? withoutUndefined(tsScalarType(operation)) : tsOperationReturnType(operation);
}

/**
 * Whether `type` is a union that includes `undefined` at its end, as a data type's `type` such as
 * EDoubleObject's `number | undefined`. Not for a function type such as `() => string | undefined`,
 * whose `undefined` belongs to the function's result.
 */
export function endsWithUndefined(type: string): boolean {
  if (!/\|\s*undefined$/.test(type)) return false;
  let depth = 0;
  for (let i = 0; i < type.length; i++) {
    const c = type[i];
    if (c === '(' || c === '[' || c === '{' || c === '<') depth++;
    else if (c === ')' || c === ']' || c === '}' || (c === '>' && type[i - 1] !== '=')) depth--;
    else if (c === '=' && type[i + 1] === '>' && depth === 0) return false;
  }
  return true;
}

/** `type` without a trailing `| undefined` (see endsWithUndefined). */
export function withoutUndefined(type: string): string {
  return endsWithUndefined(type) ? type.replace(/\s*\|\s*undefined$/, '') : type;
}

/** The body of the method that implements an operation, undefined for none; `args` are passed to `super`. */
export function implementationBody(
  { operation, callsSuper, required }: OperationImplementation,
  args = operation
    .getEParameters()
    .toArray()
    .map((p) => p.getName()!)
): string | undefined {
  if (callsSuper) return `return super.${operation.getName()}(${args.join(', ')})${required ? '!' : ''};`;
  const body = operationBody(operation);
  if (body === undefined || !required) return body;
  return `return ((): ${tsOperationReturnType(operation)} => {\n  ${body.replace(/\n/g, '\n  ')}\n})()!;`;
}

export interface OverloadBranch {
  operation: EOperation;
  /** The TypeScript condition that selects this overload. */
  condition: string;
  /** The overload's body (layered, see implementationBody), or undefined -> the branch throws its own "no body" error. */
  body: string | undefined;
  /** `const <own name> = <merged name> as <own type>;` for each of the overload's own parameter names its body actually uses. */
  aliases: string[];
  /** e.g. "EClass.getEStructuralFeature(featureID)", for error messages. */
  label: string;
}

export interface OverloadDispatch {
  /** Set when the group is NOT dispatched: the whole implementation is one throwing stub with this message. */
  stubMessage?: string;
  branches: OverloadBranch[];
}

/**
 * Runtime-testable TypeScript primitive: `typeof x === 'string'` and so
 * on. This is knowledge about TypeScript itself, not about any Ecore
 * datatype - what the parameter's resolved TS TEXT is, is still decided by
 * the model. Anything else (a generated interface, a many-valued
 * parameter, a compound type) has no runtime test.
 */
function primitiveTest(name: string, tsText: string): string | undefined {
  return ['string', 'number', 'boolean', 'bigint'].includes(tsText) ? `typeof ${name} === '${tsText}'` : undefined;
}

/**
 * `source` with string literals and comments blanked out, so that finding
 * an identifier in it means USING it: 'by-name:' is not a use of `name`.
 * The expressions inside a template literal's `${...}` are code and are kept.
 */
function codeOnly(source: string): string {
  let out = '';
  let i = 0;
  const n = source.length;
  while (i < n) {
    const c = source[i]!;
    const next = source[i + 1];
    if (c === '/' && next === '/') {
      while (i < n && source[i] !== '\n') i++;
    } else if (c === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end === -1 ? n : end + 2;
    } else if (c === "'" || c === '"') {
      i++;
      while (i < n && source[i] !== c) i += source[i] === '\\' ? 2 : 1;
      i++;
      out += ' ';
    } else if (c === '`') {
      i++;
      while (i < n && source[i] !== '`') {
        if (source[i] === '\\') i += 2;
        else if (source[i] === '$' && source[i + 1] === '{') {
          let depth = 1;
          i += 2;
          while (i < n && depth > 0) {
            if (source[i] === '{') depth++;
            else if (source[i] === '}') depth--;
            if (depth > 0) out += source[i];
            i++;
          }
          out += ' ';
        } else i++;
      }
      i++;
      out += ' ';
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

const escapeForSingleQuotes = (text: string) => text.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

/**
 * How the implementation of an overload group selects the overload to
 * run. Per overload, in order:
 *
 *  1. an explicit `dispatch` detail on the overload's annotation with
 *     source https://typemf.dev/generator, used as written (a condition
 *     over the MERGED parameter names) - for cases the derivation cannot
 *     handle;
 *  2. otherwise a condition derived from the parameters, combined with &&,
 *     for each position: a position the overload does not have must be
 *     `=== undefined`; where the overloads having the position differ in
 *     type, the overload's own type must be a runtime-testable primitive
 *     (`typeof x === 'string'`); where the type is the same everywhere but
 *     the position is optional, `!== undefined`.
 *
 * The group is NOT dispatched - the implementation stays a single
 * throwing stub whose message says why - when no overload has a body,
 * when a needed test cannot be derived and no explicit condition was
 * given, or when two overloads end up with the same condition (they could
 * never be told apart, so the second would be unreachable).
 *
 * `implementations` says which overloads call the extended class's method instead of running a body.
 */
export function overloadDispatch(
  group: EOperation[],
  className: string,
  implementations: OperationImplementation[] = []
): OverloadDispatch {
  const name = group[0]!.getName();
  const stub = (why: string): OverloadDispatch => ({
    branches: [],
    stubMessage: escapeForSingleQuotes(`${className}.${name}() is overloaded and ${why} - nothing to generate.`),
  });

  if (!group.some((op) => implementationBody(implementationOf(op, implementations)) !== undefined))
    return stub('none of its overloads has a `body` annotation');

  const merged = mergedParams(group);
  const branches: OverloadBranch[] = [];

  for (const op of group) {
    const params = [...op.getEParameters()];
    const label = `${className}.${name}(${params.map((p) => p.getName()).join(', ')})`;

    const dispatchDetails = op.getEAnnotation(TYPEMF_GENERATOR_ANNOTATION_SOURCE)?.getDetails();
    let condition = dispatchDetails && detailValue(dispatchDetails, 'dispatch');
    if (condition === undefined || condition === '') {
      const parts: string[] = [];
      for (let i = 0; i < merged.length; i++) {
        const m = merged[i]!;
        const own = params[i];
        if (own === undefined) {
          parts.push(`${m.name} === undefined`);
          continue;
        }
        const havingTypes = new Set(
          group.filter((o) => o.getEParameters().size() > i).map((o) => tsFeatureType(o.getEParameters().get(i)!))
        );
        if (havingTypes.size > 1) {
          const test = 'isMany' in own && own.isMany() ? undefined : primitiveTest(m.name, tsScalarType(own));
          if (test === undefined) {
            return stub(
              `cannot be dispatched: the parameter \`${own.getName()}\` of ${label} has type ${tsFeatureType(own)}, ` +
                'which has no runtime test - add a `dispatch` detail to the overload'
            );
          }
          parts.push(test);
        } else if (m.optional) {
          parts.push(`${m.name} !== undefined`);
        }
      }
      condition = parts.join(' && ');
    }

    const implementation = implementationOf(op, implementations);
    if (implementation.callsSuper) {
      const args = params.map((p, i) => {
        const type = tsFeatureType(p);
        return merged[i]!.type === type && !merged[i]!.optional ? merged[i]!.name : `${merged[i]!.name} as ${type}`;
      });
      branches.push({
        operation: op,
        condition,
        body: implementationBody(implementation, args),
        aliases: [],
        label,
      });
      continue;
    }

    const body = implementationBody(implementation);
    const code = body === undefined ? '' : codeOnly(body);
    const aliases =
      body === undefined
        ? []
        : params.flatMap((p, i) => {
            const merged_i = merged[i]!;
            const own = p.getName()!;
            return own !== merged_i.name && new RegExp(`(?<![\\w$])${own.replace(/[$]/g, '\\$')}(?![\\w$])`).test(code)
              ? [`const ${own} = ${merged_i.name} as ${tsFeatureType(p)};`]
              : [];
          });
    // Without it, a body that ends would go on to the error that no overload matches.
    const returning = body !== undefined && isVoid(op) ? `${body}\nreturn;` : body;
    branches.push({ operation: op, condition, body: returning, aliases, label });
  }

  const seen = new Map<string, string>();
  for (const b of branches) {
    const earlier = seen.get(b.condition);
    if (earlier !== undefined || b.condition === '') {
      return stub(
        `cannot be dispatched: ${earlier ?? b.label} and ${b.label} have the same dispatch condition ` +
          `(${b.condition === '' ? 'none' : b.condition}), so they cannot be told apart at runtime - add a \`dispatch\` detail`
      );
    }
    seen.set(b.condition, b.label);
  }
  return { branches };
}

/**
 * An operation's return type, with " | undefined" appended only if its
 * OWN declared multiplicity says the result may genuinely be absent
 * (not required - lowerBound < 1) - unlike tsOptionalScalarType() (used
 * for structural features' getters), which appends it unconditionally
 * for every non-primitive type. Operations need this per-operation check
 * instead of a blanket rule: most operations (isSuperTypeOf(): boolean,
 * getClassifierID(): number, ...) are genuinely never-null by their own
 * declared multiplicity, and blanket-appending | undefined to every one
 * of them would be wrong - unlike structural features, where treating
 * every single-valued reference as "may be unset" is the reasonable
 * default.
 *
 * This is the fix for a real, confirmed gap: real Ecore.ecore's own
 * EModelElement.getEAnnotation(source) has no declared lowerBound (real
 * EMF's default there is 0 - not required), meaning the operation is
 * genuinely allowed to return nothing when no annotation with that
 * source is attached - but the generator previously always emitted the
 * bare, non-optional return type for every operation regardless.
 *
 * The detail `required="true"` of the operation's annotation with source
 * https://typemf.dev/generator also leaves out " | undefined", whatever the
 * lower bound: the operation always returns a value, but its metadata keeps
 * EMF's lower bound (Ecore's EFactory.create has 0).
 *
 * A required operation also leaves out the " | undefined" of its data type's
 * TypeScript type: one of EDoubleObject returns `number` (#130).
 *
 * As in EMF, an operation without a type is `void`, and one with several
 * values returns an `EList`.
 */
export function tsOperationReturnType(op: EOperation): string {
  if (isVoid(op)) return 'void';
  const scalar = tsScalarType(op);
  if (op.isMany()) return listType(scalar);
  if (isPrimitiveValueType(op.getEType())) return scalar;
  if (op.isRequired() || isRequiredByAnnotation(op)) return withoutUndefined(scalar);
  if (scalar === 'unknown') return scalar; // `unknown | undefined` is just `unknown`
  return `${withoutUndefined(scalar)} | undefined`;
}

/** Whether the operation returns nothing: it has no type. */
export function isVoid(op: EOperation): boolean {
  return op.getEType() === undefined && op.getEGenericType() === undefined;
}

/** Whether the operation's annotation with source https://typemf.dev/generator has the detail `required="true"`. */
export function isRequiredByAnnotation(op: EOperation): boolean {
  const details = op.getEAnnotation(TYPEMF_GENERATOR_ANNOTATION_SOURCE)?.getDetails();
  return details !== undefined && detailValue(details, 'required') === 'true';
}

/** The merged implementation signature's return type for a group - the union of every overload's OWN (possibly optional) return type via tsOperationReturnType(), deduplicated (so an all-identical group collapses to just that one type, not a redundant self-union). */
export function mergedReturnType(group: EOperation[], implementations: OperationImplementation[] = []): string {
  return [...new Set(group.map((op) => implementationReturnType(implementationOf(op, implementations))))].join(' | ');
}

/**
 * Uppercases only the first character, leaving the rest untouched -
 * NOT the same as Nunjucks' built-in `capitalize` filter, which mirrors
 * Jinja2's and lowercases everything after the first letter (breaking any
 * camelCase name: "pageCount" -> "Pagecount"). Used to build bean-style
 * accessor names ("pageCount" -> "getPageCount") without corrupting them.
 */
export function ucfirst(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

/** The generated Package singleton class name for a package, e.g. "library" -> "LibraryPackage". */
export function packageClassName(pkg: EPackage): string {
  return `${ucfirst(pkg.getName()!)}Package`;
}

/**
 * A message for each package of the tree of `root` whose package class has the name of another
 * one's, as a subpackage `model` of a package `model`: one would import the other under the same
 * name. EMF writes qualified names there; TypeMF does not import them under an alias yet (#35).
 */
export function findPackageClassCollisions(root: EPackage): string[] {
  const messages: string[] = [];
  const byName = new Map<string, EPackage>();
  for (const pkg of packageTree(root)) {
    if (!pkg.getName()) continue; // reported as a package with no name
    const name = packageClassName(pkg);
    const other = byName.get(name);
    if (other)
      messages.push(
        `${packageLabel(pkg)}: the package class ${name} has the name of the one of ${packageLabel(other)}, which is not supported yet`
      );
    else byName.set(name, pkg);
  }
  return messages;
}

export function factoryClassName(pkg: EPackage): string {
  return `${ucfirst(pkg.getName()!)}Factory`;
}

export function switchClassName(pkg: EPackage): string {
  return `${ucfirst(pkg.getName()!)}Switch`;
}

export function typeGuardsClassName(pkg: EPackage): string {
  return `${ucfirst(pkg.getName()!)}TypeGuards`;
}

/**
 * The key of a feature's ID in its class's entry of the generated `Ids`: its name, with one more `_`
 * when the name is one of the other keys (`self` is the classifier ID, `op<n>` an operation's) or
 * `__proto__`, followed by any number of `_`, so that two features never get the same key.
 */
export function featureKey(feature: EStructuralFeature): string {
  const name = feature.getName()!;
  return /^(self|op\d+|__proto__)_*$/.test(name) ? `${name}_` : name;
}

/** The name of the generated object with the IDs: `Ids`, with a `_` as long as a class of `pkg` has the name. */
export function idsName(pkg: EPackage): string {
  let name = 'Ids';
  while (findEClassByName(pkg, name)) name += '_';
  return name;
}

/**
 * The name of a classifier's accessor in its generated package class: `get<Name>`, or `get<Name>_`
 * when core's EPackage has a method of that name, as EMF's `getName_()`. In Ecore itself, the
 * accessor is an overload of that method instead (see metaclassAccessorCollision).
 */
export function classifierAccessor(classifier: EClassifier): string {
  const accessor = `get${classifier.getName()}`;
  return accessor in EPackageImpl.prototype && !isEcoreClassifier(classifier) ? `${accessor}_` : accessor;
}

/** The name of a feature's accessor in its generated package class. */
export function featureAccessor(feature: EStructuralFeature): string {
  return `get${feature.getEContainingClass()!.getName()}_${ucfirst(feature.getName()!)}`;
}

/**
 * The private fields of the generated package class, by the element they hold: every classifier,
 * feature, operation and parameter of `pkg`. A name that another element or core's EPackageImpl has
 * gets a `_`. Operations are counted, not named, since they can be overloaded.
 */
export function packageFields(pkg: EPackage): Map<ENamedElement, string> {
  const fields = new Map<ENamedElement, string>();
  const taken = new Set<string>();
  const inherited = new EPackageImpl();
  const add = (element: ENamedElement, name: string): void => {
    let field = name;
    while (taken.has(field) || field in inherited) field += '_';
    taken.add(field);
    fields.set(element, field);
  };
  for (const classifier of pkg.getEClassifiers()) add(classifier, `_${classifier.getName()}`);
  for (const classifier of pkg.getEClassifiers()) {
    if (!isEClass(classifier)) continue;
    for (const feature of classifier.getEStructuralFeatures())
      add(feature, `_${classifier.getName()}_${feature.getName()}`);
    for (const [n, operation] of [...classifier.getEOperations()].entries()) {
      add(operation, `_${classifier.getName()}_op${n}`);
      for (const [m, parameter] of [...operation.getEParameters()].entries())
        add(parameter, `_${classifier.getName()}_op${n}_p${m}`);
    }
  }
  return fields;
}

/**
 * The EClass's first supertype, whose `Impl` its generated `Impl` extends (as EMF's
 * `GenClass.getBaseGenClass()`), or undefined. The other supertypes are mixed in, see
 * {@link implementedFeatures}.
 */
export function superType(eClass: EClass): EClass | undefined {
  const supers = eClass.getESuperTypes();
  const first = supers.size() > 0 ? supers.get(0) : undefined;
  // Extended as EObjectImpl, like a class without supertypes, as EMF.
  return first !== undefined && isEcoreEObject(first) ? undefined : first;
}

/**
 * The classes whose features and operations the generated `Impl` of `eClass` implements itself, as
 * EMF's `GenClass.getImplementedGenClasses()`: the classes of `getEAllSuperTypes()` after the first
 * supertype, whose `Impl` it extends, then `eClass` itself. Just `eClass` for a class with at most
 * one supertype.
 */
export function implementedClasses(eClass: EClass): EClass[] {
  const allSuperTypes = eClass.getEAllSuperTypes().toArray();
  const extended = superType(eClass);
  const start = extended === undefined ? 0 : allSuperTypes.indexOf(extended) + 1;
  // Ecore's EObject, an explicit supertype, is implemented by EObjectImpl, as EMF.
  return [...allSuperTypes.slice(start).filter((c) => !isEcoreEObject(c) || !isExternal(c)), eClass];
}

/**
 * The features the generated `Impl` of `eClass` implements (fields, accessors, reflective cases):
 * those of the classes after its first supertype in `getEAllSuperTypes()`, then its own, as EMF's
 * `GenClass.getImplementedGenFeatures()`. Its own features for a class with at most one supertype.
 */
export function implementedFeatures(eClass: EClass): EStructuralFeature[] {
  return implementedClasses(eClass).flatMap((c) => c.getEStructuralFeatures().toArray());
}

/**
 * The ID of `feature` in `eClass` (its index in `getEAllStructuralFeatures()`), the case label of
 * the generated reflective methods, which dispatch on the ID in the object's class (see
 * `EObjectImpl.eDerivedStructuralFeatureID`). The features of the first supertype come first in
 * every subclass, so the labels of an extended `Impl` hold for its subclasses too.
 */
export function classFeatureID(eClass: EClass, feature: EStructuralFeature): number {
  return eClass.getFeatureID(feature);
}

/**
 * The supertypes whose Switch cases an object of `eClass` reaches after its own, in EMF's order
 * (`GenClass.getSwitchGenClasses()`): by the depth at which `findMaxSuperTypeDepths` records them,
 * nearest first, equal depths in the order first reached.
 */
export function switchSuperTypes(eClass: EClass): EClass[] {
  const maxDepths = new Map<EClass, number>();
  findMaxSuperTypeDepths(maxDepths, eClass, 0);
  maxDepths.delete(eClass);

  const ordered: EClass[][] = [];
  for (const [superType, depth] of maxDepths) {
    if (isEcoreEObject(superType)) continue; // handled by defaultCase, as EMF
    while (ordered.length <= depth) ordered.push([]);
    ordered[depth]!.push(superType);
  }
  return ordered.flat();
}

/**
 * A port of EMF's `GenClassImpl.findMaxSuperTypeDepths`: records each class at the depth of its
 * first reach, raising it when reached again deeper, without walking its supertypes again.
 */
function findMaxSuperTypeDepths(maxDepths: Map<EClass, number>, eClass: EClass, depth: number): void {
  const existing = maxDepths.get(eClass);
  if (existing !== undefined) {
    if (depth > existing) maxDepths.set(eClass, depth);
  } else {
    maxDepths.set(eClass, depth);
    for (const base of eClass.getESuperTypes()) findMaxSuperTypeDepths(maxDepths, base, depth + 1);
  }
}

/** eClass itself, then each ancestor in turn (via superType()), nearest first. */
export function superTypeChain(eClass: EClass): EClass[] {
  const chain: EClass[] = [eClass];
  let current = superType(eClass);
  while (current) {
    chain.push(current);
    current = superType(current);
  }
  return chain;
}

/**
 * Whether `eClass` is EClassifier or a subclass of it, when generating Ecore itself: such a class
 * gets a stored classifier ID (`getClassifierID`/`setClassifierID`), which is bookkeeping, not a
 * modeled feature. Always false for any other package, so a user class that happens to be named
 * EClassifier is generated like any other class.
 */
export function isClassifierDerived(eClass: EClass): boolean {
  return generationContext.generateEcore && superTypeChain(eClass).some((c) => c.getName() === 'EClassifier');
}

/** Like {@link isClassifierDerived}, for EStructuralFeature (feature ID and container class). */
export function isStructuralFeatureDerived(eClass: EClass): boolean {
  return generationContext.generateEcore && superTypeChain(eClass).some((c) => c.getName() === 'EStructuralFeature');
}

/** Like {@link isClassifierDerived}, for EOperation (operation ID). */
export function isOperationDerived(eClass: EClass): boolean {
  return generationContext.generateEcore && superTypeChain(eClass).some((c) => c.getName() === 'EOperation');
}

/**
 * Whether `op` is one of Ecore's own operations that the bookkeeping methods implement
 * (`getClassifierID`, `getFeatureID`, `getOperationID`, `getContainerClass`; see
 * {@link isClassifierDerived}), so the operation loop must not generate it again.
 */
export function isBookkeepingOperation(op: EOperation, eClass: EClass): boolean {
  if (op.getName() === 'getClassifierID' && op.getEParameters().isEmpty() && isClassifierDerived(eClass)) return true;
  if (op.getName() === 'getFeatureID' && op.getEParameters().isEmpty() && isStructuralFeatureDerived(eClass))
    return true;
  if (op.getName() === 'getOperationID' && op.getEParameters().isEmpty() && isOperationDerived(eClass)) return true;
  if (op.getName() === 'getContainerClass' && op.getEParameters().isEmpty() && isStructuralFeatureDerived(eClass))
    return true;
  return false;
}

/**
 * Whether classifier `classifierName`'s zero-arg metaclass accessor
 * (get{ClassifierName}(), generated directly on the package class for
 * every classifier the package declares) collides with a real EOperation
 * inherited by the package class from one of ITS OWN ancestors. Only
 * relevant for Ecore itself, where "EPackage" (the package class's own
 * superclass) is one of the metamodel's declared classifiers; always
 * undefined for any other package, even one with a class of that name
 * (see classifierAccessor).
 *
 * General by design, not hardcoded to specific names: Ecore.ecore
 * happens to have exactly two instances of this shape
 * (EModelElement.getEAnnotation(source), EPackage.getEClassifier(name)),
 * see NOTES.md.
 */
export function metaclassAccessorCollision(classifierName: string, pkg: EPackage): EOperation | undefined {
  if (!isEcorePackage(pkg)) return undefined;
  const ePackageClassifier = [...pkg.getEClassifiers()].find((c) => c.getName() === 'EPackage' && isEClass(c));
  if (!ePackageClassifier) return undefined;
  const accessorName = 'get' + classifierName;
  for (const ancestor of superTypeChain(ePackageClassifier as EClass)) {
    for (const op of ancestor.getEOperations()) {
      if (op.getName() === accessorName) return op;
    }
  }
  return undefined;
}

/**
 * Distinct, non-primitive classifier names referenced by any metaclass-
 * accessor collision's own signature (return type or parameter types) in
 * `pkg` - needed for {Pkg}Package.ts's own import line, general rather
 * than hardcoding "EAnnotation" (real Ecore.ecore's one actual instance
 * today): a future metamodel's own colliding operation could return or
 * accept any classifier at all.
 */
export function metaclassAccessorCollisionTypeNames(pkg: EPackage): string[] {
  const names = new Set<string>();
  const maybeAdd = (type: EClassifier | undefined) => {
    if (type && (isEClass(type) || isEEnum(type))) names.add(type.getName()!);
  };
  for (const classifier of pkg.getEClassifiers()) {
    const collision = metaclassAccessorCollision(classifier.getName()!, pkg);
    if (!collision) continue;
    maybeAdd(collision.getEType());
    for (const param of collision.getEParameters()) maybeAdd(param.getEType());
  }
  return [...names];
}

/**
 * The package, and every classifier, feature, operation, parameter, and enum literal in it, needs a name -
 * code generation cannot produce a meaningful `class {name} {}`/`get{name}()`/etc. for one that has
 * none (real Ecore.ecore's own `name` attribute is optional, matching real EMF, so this is a real,
 * reachable state, not a hypothetical one). Checked once, up front, via the same validate() hook every
 * other model-level problem goes through - so every OTHER function in this file can safely assert a
 * name is present (`!`) rather than re-checking it at every one of the many call sites that need one,
 * confident generate() would have already refused to run otherwise.
 */
export function findUnnamedElements(pkg: EPackage): string[] {
  const problems: string[] = [];
  const check = (element: { getName(): string | undefined }, kind: string, where: string): void => {
    if (element.getName() === undefined) problems.push(`${where}: a ${kind} with no name`);
  };
  check(pkg, 'package', pkg.getNsURI() ?? '(this package)');
  for (const classifier of pkg.getEClassifiers()) {
    check(classifier, 'classifier', pkg.getName() ?? '(this package)');
    if (isEClass(classifier)) {
      for (const feature of classifier.getEStructuralFeatures())
        check(feature, 'feature', classifier.getName() ?? '(unnamed classifier)');
      for (const op of classifier.getEOperations()) {
        check(op, 'operation', classifier.getName() ?? '(unnamed classifier)');
        for (const param of op.getEParameters())
          check(
            param,
            'parameter',
            `${classifier.getName() ?? '(unnamed classifier)'}.${op.getName() ?? '(unnamed operation)'}`
          );
      }
    } else if (isEEnum(classifier)) {
      for (const literal of classifier.getELiterals())
        check(literal, 'enum literal', classifier.getName() ?? '(unnamed classifier)');
    }
  }
  return problems;
}

/** A message for each name in `pkg` that is not an identifier, and so cannot be one in the generated code. */
export function findInvalidNames(pkg: EPackage): string[] {
  const problems: string[] = [];
  const check = (element: ENamedElement, kind: string, where?: string): void => {
    const name = element.getName();
    if (name === undefined || /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u.test(name)) return;
    problems.push(`${where === undefined ? '' : `${where}: `}the name of the ${kind} '${name}' is not an identifier`);
  };
  check(pkg, 'package');
  for (const classifier of pkg.getEClassifiers()) {
    const className = classifier.getName();
    check(classifier, 'classifier');
    if (isEClass(classifier)) {
      for (const feature of classifier.getEStructuralFeatures()) check(feature, 'feature', className);
      for (const operation of classifier.getEOperations()) {
        check(operation, 'operation', className);
        for (const parameter of operation.getEParameters())
          check(parameter, 'parameter', `${className}.${operation.getName()}`);
      }
    } else if (isEEnum(classifier)) {
      for (const literal of classifier.getELiterals()) check(literal, 'enum literal', className);
    }
  }
  return problems;
}

/** Words that name nothing in a TypeScript module. */
const RESERVED_WORDS = new Set(
  (
    'await break case catch class const continue debugger default delete do else enum export extends false finally ' +
    'for function if implements import in instanceof interface let new null package private protected public return ' +
    'static super switch this throw true try typeof var void while with yield'
  ).split(' ')
);

/** Words that can't name an interface or enum, in addition to {@link RESERVED_WORDS}. */
const TYPE_WORDS = new Set(
  'any bigint boolean infer keyof never number object readonly string symbol undefined unique unknown'.split(' ')
);

/** Words that can't name a parameter, in addition to {@link RESERVED_WORDS}. */
const PARAMETER_WORDS = new Set(['arguments', 'eval']);

/** A message for each name in `pkg` that the code generated for it cannot have. */
export function findReservedNames(pkg: EPackage): string[] {
  const problems: string[] = [];
  // Abstract in TypeScript only; its fields are those every generated class inherits.
  const inherited = new (EObjectImpl as unknown as new () => object)();
  const generatedTypes = [packageClassName(pkg), factoryClassName(pkg), switchClassName(pkg)];
  const concreteClasses = concreteEClassesOf(pkg);
  const enums = pkg.getEClassifiers().toArray().filter(isEEnum);
  for (const classifier of [...enums, ...eClassesOf(pkg)]) {
    const name = classifier.getName()!;
    if (RESERVED_WORDS.has(name) || TYPE_WORDS.has(name)) problems.push(`${name}: the name is reserved in TypeScript`);
    if (!isEClass(classifier)) continue;
    if (name === 'EObject') problems.push(`${name}: the name is that of the type every generated class extends`);
    if (
      generatedTypes.includes(name) ||
      (name === `${factoryClassName(pkg)}Impl` && concreteClasses.includes(classifier))
    )
      problems.push(`${name}: the name is that of a type generated for the package`);
    for (const feature of classifier.getEStructuralFeatures()) {
      // A computed feature has a field only if its body uses one (see eclass.njk).
      const hasField = !featureGetter(feature) || (!feature.isMany() && customBodyNeedsOwnField(feature));
      if (hasField && `_${feature.getName()}` in inherited)
        problems.push(`${name}.${feature.getName()}: the name is that of a field every generated class inherits`);
    }
    for (const operation of classifier.getEOperations()) {
      const operationName = `${name}.${operation.getName()}`;
      if (operation.getName() === 'constructor' || operation.getName() === 'new')
        problems.push(`${operationName}: the name of the operation is reserved in TypeScript`);
      for (const parameter of operation.getEParameters()) {
        if (RESERVED_WORDS.has(parameter.getName()!) || PARAMETER_WORDS.has(parameter.getName()!))
          problems.push(
            `${operationName}: the name of the parameter '${parameter.getName()}' is reserved in TypeScript`
          );
      }
    }
  }
  return problems;
}

/** A message for each name that two accessors of the generated package class of `pkg` would have. */
export function findAccessorCollisions(pkg: EPackage): string[] {
  const sources = new Map<string, string[]>();
  const add = (accessor: string, source: string): void => {
    sources.set(accessor, [...(sources.get(accessor) ?? []), source]);
  };
  for (const classifier of pkg.getEClassifiers()) {
    add(classifierAccessor(classifier), `the classifier ${classifier.getName()}`);
    if (!isEClass(classifier)) continue;
    for (const feature of classifier.getEStructuralFeatures())
      add(featureAccessor(feature), `the feature ${classifier.getName()}.${feature.getName()}`);
  }
  return [...sources]
    .filter(([, elements]) => elements.length > 1)
    .map(
      ([accessor, elements]) => `${packageClassName(pkg)}.${accessor}: the accessor of both ${elements.join(' and ')}`
    );
}

/**
 * Distinct EClass/EEnum type names of this package referenced by `features`
 * (an EClass or EEnum's own attribute/reference types) that need their own
 * import statement - EDataType primitives (string/number/boolean/Date) never
 * do, and other packages' types are imported where they are emitted (see
 * tsBaseType).
 * A TS helper rather than a Nunjucks loop with manual dedup, since
 * template-level array mutation is awkward without extra Nunjucks
 * extensions - matches the "templates handle structure, TS computes"
 * principle.
 */
export function referencedApiTypes(features: Iterable<EStructuralFeature>, ...excludeTypeNames: string[]): string[] {
  const exclude = new Set(excludeTypeNames);
  const names = new Set<string>();
  for (const feature of features) {
    const type = feature.getEType();
    if (type && (isEReference(feature) || isEEnum(type)) && !isExternal(type) && !exclude.has(type.getName()!))
      names.add(type.getName()!);
    // Classes/enums bound inside type arguments need importing too.
    for (const argument of genericArgumentClassifiers(feature.getEGenericType())) {
      if ((isEClass(argument) || isEEnum(argument)) && !isExternal(argument) && !exclude.has(argument.getName()!))
        names.add(argument.getName()!);
    }
  }
  return [...names];
}

/**
 * The operation-scoped analog of referencedApiTypes, for the identical
 * "needs its own import statement" reason - but operations weren't
 * scanned by anything at all before this existed, a genuine gap: an
 * operation's return type or any parameter's type can be any classifier,
 * including a non-primitive EDataType (real Ecore.ecore's own
 * EClassifier.getContainerClass(): EJavaClass, for one) - unlike
 * features, where only EClass/EEnum ever need an import (a plain
 * EDataType-typed feature is always one of the handful of TS-primitive-
 * mapped names). Confirmed as a real, previously-missing import by
 * actually generating real Ecore.ecore and type-checking the merged
 * output, not assumed - see NOTES.md.
 */
export function referencedOperationTypes(operations: Iterable<EOperation>, ...excludeTypeNames: string[]): string[] {
  const exclude = new Set(excludeTypeNames);
  const names = new Set<string>();
  const maybeAdd = (type: EClassifier | undefined) => {
    if (type && (isEClass(type) || isEEnum(type)) && !isExternal(type) && !exclude.has(type.getName()!)) {
      names.add(type.getName()!);
    }
  };
  for (const op of operations) {
    maybeAdd(op.getEType());
    for (const argument of genericArgumentClassifiers(op.getEGenericType())) maybeAdd(argument);
    for (const param of op.getEParameters()) {
      maybeAdd(param.getEType());
      for (const argument of genericArgumentClassifiers(param.getEGenericType())) maybeAdd(argument);
    }
  }
  return [...names];
}

/**
 * Nunjucks 3.2.4 silently does not support Jinja2's inline `{% for x in y
 * if cond %}` for-loop filter syntax (it parses without error but produces
 * wrong output - verified empirically, not assumed) - these pre-filtered
 * helpers replace every case a template would otherwise want that syntax
 * for, consistent with keeping templates dumb.
 */
/**
 * Safely emits a metamodel-supplied string as a TypeScript string literal,
 * via JSON.stringify() - handles quotes, apostrophes, newlines, backslashes,
 * anything. Every place a template interpolates a name/label/annotation
 * value from the metamodel into generated source needs this, not naive
 * single-quote wrapping - annotation `details` values in particular are
 * often free-form prose (GenModel documentation, validation constraint
 * text) and are genuinely likely to contain apostrophes or multi-line
 * text, which naive interpolation would turn into broken generated code.
 */
export function jsString(value: string | undefined): string {
  if (value === undefined) {
    throw new Error(
      'jsString() received undefined - this means required metamodel data (a name, nsURI, nsPrefix, or ' +
        'annotation value) is missing on the source EPackage. JSON.stringify(undefined) is not a string, so ' +
        'this would otherwise silently emit an empty/malformed argument into generated code rather than ' +
        'failing clearly at generation time.'
    );
  }
  return JSON.stringify(value);
}

/**
 * Nunjucks' {% for %} reliably iterates plain objects and arrays, but not
 * necessarily a real ES6 Map instance the same way (its object-iteration
 * path likely uses Object.keys(), which is empty for a Map's own
 * enumerable properties - the entries live internally, not as own
 * properties). Converting to a plain array here avoids relying on
 * behavior that was never actually verified.
 */
/** Whether one of `features` is many-valued and stored in a list (has no custom getter). */
export function hasStoredManyValuedFeature(features: Iterable<EStructuralFeature>): boolean {
  return [...features].some((feature) => feature.isMany() && featureGetter(feature) === undefined);
}

/**
 * `element`'s annotations that belong in the runtime metamodel. EMF's GenModel annotations are
 * left out, and so are the generator's own (sources starting with https://typemf.dev/generator),
 * which only steer code generation - except on a data type, where they say which TypeScript type
 * the data type maps to and what to import, which generating another package that uses the data
 * type reads from this runtime metamodel.
 */
export function runtimeAnnotations(element: EModelElement): EAnnotation[] {
  return element
    .getEAnnotations()
    .toArray()
    .filter((annotation) => {
      const source = annotation.getSource() ?? '';
      if (source === ECLIPSE_GENMODEL_ANNOTATION_SOURCE) return false;
      return !source.startsWith(TYPEMF_GENERATOR_ANNOTATION_SOURCE) || isDataTypeObject(element);
    });
}

export function detailsEntries(annotation: EAnnotation): { key: string; value: string }[] {
  return [...annotation.getDetails()].map((entry) => ({ key: entry.getKey() ?? '', value: entry.getValue() ?? '' }));
}

/** The classes of `pkg` that code is generated for: all but Ecore's EObject, which is @typemf/core's hand-written one. */
export function eClassesOf(pkg: EPackage): EClass[] {
  return pkg
    .getEClassifiers()
    .toArray()
    .filter((c): c is EClass => isEClass(c) && c !== ecoreEObjectOf(pkg));
}

/**
 * The classes with a `case` method in the Switch of `pkg`, as EMF's
 * `GenPackage.getAllSwitchGenClasses()`: those of {@link eClassesOf}, then the classes of other
 * packages among their supertypes, Ecore's EObject excepted.
 */
export function switchClassesOf(pkg: EPackage): EClass[] {
  const classes = eClassesOf(pkg);
  const others: EClass[] = [];
  for (const eClass of classes)
    for (const superType of eClass.getEAllSuperTypes())
      if (superType.getEPackage() !== pkg && !isEcoreEObject(superType) && !others.includes(superType))
        others.push(superType);
  return [...classes, ...others];
}

/**
 * The classes of `pkg` whose features come partly from other packages, with the names of all their
 * features in order and the names of those packages: the generated package checks them once it is
 * built, since its feature IDs hold only for those features.
 */
export function otherPackageFeatureChecks(pkg: EPackage): { eClass: EClass; names: string; packages: string }[] {
  const checks: { eClass: EClass; names: string; packages: string }[] = [];
  for (const eClass of eClassesOf(pkg)) {
    const others = eClass
      .getEAllSuperTypes()
      .toArray()
      .filter((c) => c.getEPackage() !== pkg && c.getEStructuralFeatures().size() > 0);
    if (others.length === 0) continue;
    const packages = [...new Set(others.map((c) => c.getEPackage()!))];
    checks.push({
      eClass,
      names: eClass
        .getEAllStructuralFeatures()
        .toArray()
        .map((f) => f.getName()!)
        .join(', '),
      packages: packages.map((p) => (isEcorePackage(p) ? 'EcorePackage' : packageClassName(p))).join(' and '),
    });
  }
  return checks;
}

/**
 * The PackageImpl classes of the other packages, Ecore's excepted, whose classes are supertypes of
 * classes of `pkg`, whose imports it registers: the check of {@link otherPackageFeatureChecks} waits
 * for those that are still being built.
 */
export function otherSuperTypePackages(pkg: EPackage): string[] {
  const packages = new Set<EPackage>();
  for (const eClass of eClassesOf(pkg))
    for (const superType of eClass.getEAllSuperTypes()) {
      const other = superType.getEPackage();
      if (other !== undefined && other !== pkg && !isEcorePackage(other)) packages.add(other);
    }
  return [...packages].map((p) => otherPackageClass(p));
}

/** The classes of `pkg` that the generated package describes: those of {@link eClassesOf} and Ecore's own EObject. */
export function metadataEClassesOf(pkg: EPackage): EClass[] {
  return pkg.getEClassifiers().toArray().filter(isEClass);
}

/** Ecore's own EObject, if `pkg` is Ecore, as EMF's `GenClass.isEObject()`; undefined for a user's class of that name. */
export function ecoreEObjectOf(pkg: EPackage): EClass | undefined {
  const classifier = pkg.getEClassifier('EObject');
  return classifier && isEClass(classifier) && isEcoreClassifier(classifier) ? classifier : undefined;
}

/** The classes that can have instances: neither abstract nor an interface, as EMF's GenClass.isAbstract(). */
export function concreteEClassesOf(pkg: EPackage): EClass[] {
  return eClassesOf(pkg).filter((c) => !c.isAbstract() && !c.isInterface());
}

/**
 * Finds an EClass by exact name within the package, or undefined if none
 * matches - used specifically for the EFactory/{Pkg}Factory unification
 * special case (see efactory.njk): when a metamodel models a classifier
 * literally named "EFactory" (as real Ecore.ecore does), the package-level
 * generated Factory extends ITS generated impl instead of the generic
 * @typemf/core EFactoryImpl base, matching real EMF's own
 * EcoreFactoryImpl-extends-EFactoryImpl design. Ordinary metamodels (no
 * "EFactory" classifier) are unaffected.
 */
export function findEClassByName(pkg: EPackage, name: string): EClass | undefined {
  return eClassesOf(pkg).find((c) => c.getName() === name);
}

export function singleValuedFeatures(features: Iterable<EStructuralFeature>): EStructuralFeature[] {
  return [...features].filter((f) => !f.isMany());
}
