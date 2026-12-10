import {
  EClass,
  EClassifier,
  EcorePackageImpl,
  EGenericType,
  EOperation,
  EPackage,
  EStructuralFeature,
  ETypedElement,
} from '@typemf/core';
import {
  beanGetterName,
  featureSetter,
  groupOperationsByName,
  implementedClasses,
  isBookkeepingOperation,
  isClassifierDerived,
  isEClass,
  isEcoreClassifier,
  isEcoreEObject,
  isEcorePackage,
  isEDataType,
  isEnumWithValue,
  isPrimitiveValueType,
  isReadOnlyFeature,
  isRequiredByAnnotation,
  isStructuralFeatureDerived,
  isVoid,
  metaclassAccessorCollision,
  needsImplOnlySetter,
  operationBody,
  OperationImplementation,
  resolveDataTypeTs,
  superType,
  typeParameterCount,
  ucfirst,
} from './typescript-filters.js';
import { isExternal } from './generation-context.js';

/**
 * A method in the generated interface of `owner`: a feature's getter or setter, or an operation; or
 * one of the hand-added methods of Ecore's own classes (see isBookkeepingOperation).
 */
interface Member {
  readonly kind: 'getter' | 'setter' | 'operation' | 'bookkeeping';
  readonly name: string;
  readonly owner: EClass;
  /** How messages name the member. */
  readonly label: string;
  /** The feature of a getter or setter. */
  readonly feature?: EStructuralFeature;
  readonly operation?: EOperation;
}

/** Two members that can't both be in a class. */
export interface MemberCollision {
  classifierName: string;
  memberName: string;
  sources: string[];
  /** Why, if the sources don't say it. */
  reason?: string;
}

/** The methods in a class's generated interface, its own and the inherited ones. */
interface Declarations {
  /** Those the class itself declares. */
  readonly own: Member[];
  /** By name; more than one are overloads. A member of the class hides those it takes the place of. */
  readonly members: Map<string, Member[]>;
  /** The inherited ones the interface has to declare itself, since its supertypes declare them differently. */
  readonly redeclared: Member[];
  readonly collisions: MemberCollision[];
  /** The names of collisions here and in the supertypes. */
  readonly broken: Set<string>;
}

function operationMember(operation: EOperation): Member {
  const owner = operation.getEContainingClass()!;
  const name = operation.getName()!;
  return { kind: 'operation', name, owner, label: `${owner.getName()}.${name} operation`, operation };
}

const setterName = (feature: EStructuralFeature) => `set${ucfirst(feature.getName()!)}`;

/**
 * Whether the interface declares a setter for `feature`. One with a `set` body counts although it
 * is unchangeable, since `eSet` calls its setter.
 */
function hasSetterMember(feature: EStructuralFeature): boolean {
  if (feature.isMany() || isReadOnlyFeature(feature)) return false;
  return !needsImplOnlySetter(feature) || featureSetter(feature) !== undefined;
}

/** The members `eClass` itself declares. */
function ownMembers(eClass: EClass): Member[] {
  // Ecore's EObject of another package, an explicit supertype: core's EObject declares its methods.
  if (isEcoreEObject(eClass) && isExternal(eClass)) return [];
  const className = eClass.getName()!;
  const members: Member[] = [];
  for (const feature of eClass.getEStructuralFeatures()) {
    const label = `${className}.${feature.getName()}`;
    members.push({
      kind: 'getter',
      name: beanGetterName(feature),
      owner: eClass,
      label: `${label} getter`,
      feature,
    });
    if (hasSetterMember(feature))
      members.push({ kind: 'setter', name: setterName(feature), owner: eClass, label: `${label} setter`, feature });
  }
  for (const operation of eClass.getEOperations())
    if (!isBookkeepingOperation(operation, eClass)) members.push(operationMember(operation));
  const bookkeeping: string[] = [];
  if (className === 'EClassifier' && isClassifierDerived(eClass))
    bookkeeping.push('getClassifierID', 'setClassifierID');
  if (className === 'EStructuralFeature' && isStructuralFeatureDerived(eClass))
    bookkeeping.push('getFeatureID', 'setFeatureID');
  for (const name of bookkeeping)
    members.push({ kind: 'bookkeeping', name, owner: eClass, label: `${className} bookkeeping` });
  return members;
}

/** The members of `eClass` and all its supertypes, hidden ones too, each once. */
function allMembers(eClass: EClass, known: Map<EClass, Declarations>): Member[] {
  return [eClass, ...eClass.getEAllSuperTypes()].flatMap((c) => declarationsOf(c, known).own);
}

function byName(members: Member[]): Map<string, Member[]> {
  const result = new Map<string, Member[]>();
  for (const member of members) result.set(member.name, [...(result.get(member.name) ?? []), member]);
  return result;
}

/** Identifies the TypeScript type of `classifier`, as tsScalarType writes it, without recording imports. */
function typeKey(classifier: EClassifier | undefined, genericType: EGenericType | undefined): string {
  if (classifier === undefined) return `${EcorePackageImpl.eINSTANCE.getNsURI()}#EObject`;
  const base = isEDataType(classifier)
    ? resolveDataTypeTs(classifier).text
    : `${classifier.getEPackage()?.getNsURI()}#${classifier.getName()}`;
  const parameterCount = typeParameterCount(classifier);
  if (parameterCount === 0) return base;
  const given = genericType?.getETypeArguments().toArray() ?? [];
  const args = Array.from({ length: parameterCount }, (_, i) => {
    const argument = given[i]?.getEClassifier();
    return argument ? typeKey(argument, given[i]) : (given[i]?.getETypeParameter()?.getName() ?? 'unknown');
  });
  return `${base}<${args.join(', ')}>`;
}

const keyOf = (element: ETypedElement) => typeKey(element.getEType(), element.getEGenericType());

const javaClass = (classifier: EClassifier) => classifier.getInstanceTypeName() ?? classifier.getInstanceClassName();

/** Whether two elements have the same type in TypeScript and in Java, one value and several being different. */
function sameType(a: ETypedElement, b: ETypedElement): boolean {
  if (a.isMany() !== b.isMany() || keyOf(a) !== keyOf(b)) return false;
  const aType = a.getEType();
  const bType = b.getEType();
  if (aType === bType || aType === undefined || bType === undefined) return true;
  if (!isEDataType(aType) || !isEDataType(bType)) return true;
  const aClass = javaClass(aType);
  return aClass !== undefined && aClass === javaClass(bType);
}

function parametersOf(member: Member): ETypedElement[] {
  if (member.operation) return member.operation.getEParameters().toArray();
  return member.kind === 'setter' ? [member.feature!] : [];
}

/** Whether two members of the same name have the same parameter types, so that one takes the place of the other. */
function sameSignature(a: Member, b: Member): boolean {
  const aParameters = parametersOf(a);
  const bParameters = parametersOf(b);
  return aParameters.length === bParameters.length && aParameters.every((p, i) => sameType(p, bParameters[i]!));
}

/** The element with the type `member` returns, undefined for none. */
function resultOf(member: Member): ETypedElement | undefined {
  if (member.operation) return isVoid(member.operation) ? undefined : member.operation;
  return member.kind === 'getter' ? member.feature : undefined;
}

/** Whether `member` may return `undefined`; see tsOperationReturnType and tsGetterType. */
function mayBeUndefined(member: Member): boolean {
  const result = resultOf(member);
  if (result === undefined || result.isMany()) return false;
  const key = keyOf(result);
  if (key === 'unknown') return false;
  if (/\|\s*undefined$/.test(key)) return true;
  if (isPrimitiveValueType(result.getEType())) return false;
  if (member.feature) return !isEnumWithValue(member.feature);
  return member.operation === undefined || !(member.operation.isRequired() || isRequiredByAnnotation(member.operation));
}

/** Whether two members return the same type, `undefined` aside. */
function sameResultType(a: Member, b: Member): boolean {
  const aResult = resultOf(a);
  const bResult = resultOf(b);
  if (aResult === undefined || bResult === undefined) return aResult === bResult;
  return sameType(aResult, bResult);
}

/** Whether two members return the same type, and both or neither of them `undefined`. */
function sameResult(a: Member, b: Member): boolean {
  return sameResultType(a, b) && mayBeUndefined(a) === mayBeUndefined(b);
}

/** Why `member` can't take the place of `inherited`, which has the same parameters: its type, or that it may return `undefined`. */
function misfit(member: Member, inherited: Member): 'type' | 'undefined' | undefined {
  const own = resultOf(member);
  const other = resultOf(inherited);
  if (own === undefined || other === undefined) return own === other ? undefined : 'type';
  if (!other.isMany() && keyOf(other) === 'unknown') return undefined;
  if (!sameType(own, other) && (own.isMany() || other.isMany() || !isSubclass(own.getEType(), other.getEType())))
    return 'type';
  return mayBeUndefined(member) && !mayBeUndefined(inherited) ? 'undefined' : undefined;
}

function isSubclass(classifier: EClassifier | undefined, other: EClassifier | undefined): boolean {
  if (classifier === undefined || !isEClass(classifier)) return false;
  if (other === undefined || (isEcoreClassifier(other) && other.getName() === 'EObject')) return true;
  // With type arguments, only equal types are known to fit.
  return isEClass(other) && other.getETypeParameters().isEmpty() && other.isSuperTypeOf(classifier);
}

/**
 * Whether EMF's `eClass` runs the body of an operation instead of the accessor of the same
 * signature; its `eGet` and `eSet` then run it too, while TypeMF's use the field.
 */
function bodyReplacesAccessor(eClass: EClass, operation: Member, accessor: Member): boolean {
  if (operationBody(operation.operation!) === undefined) return false;
  // As implementedClasses, but EMF's class extends no interface, so it implements the members of one itself.
  let extended = superType(eClass);
  while (extended?.isInterface()) extended = superType(extended);
  const superTypes = eClass.getEAllSuperTypes().toArray();
  const implemented = [...superTypes.slice(extended ? superTypes.indexOf(extended) + 1 : 0), eClass];
  if (!implemented.includes(operation.owner)) return false;
  return (
    operation.owner === eClass ||
    accessor.owner === eClass ||
    !implemented.includes(accessor.owner) ||
    accessor.feature!.isVolatile()
  );
}

/** Two members of one name that can't both be in a class. */
interface Conflict {
  members: [Member, Member];
  /** Why the first can't take the place of the second, if it has the same signature. */
  why?: 'type' | 'undefined';
}

/** Two of `members`, all those of one name in `eClass` and its supertypes, that can't both be there because one is an accessor. */
function accessorConflict(eClass: EClass, members: Member[]): Conflict | undefined {
  const [accessor, second] = members.filter((m) => m.kind !== 'operation');
  if (accessor === undefined) return undefined;
  if (second !== undefined) return { members: [accessor, second] };
  for (const operation of members) {
    if (operation === accessor) continue;
    const pair: [Member, Member] = [accessor, operation];
    if (accessor.kind === 'bookkeeping' || operation.owner === accessor.owner) return { members: pair };
    if (!sameSignature(accessor, operation) || bodyReplacesAccessor(eClass, operation, accessor))
      return { members: pair };
    const why = misfit(accessor, operation);
    if (why) return { members: pair, why };
  }
  return undefined;
}

/** An inherited member that a class with `own` members of the name does not replace. */
function redefinitionConflict(own: Member[], inherited: Member[]): Conflict | undefined {
  for (const member of inherited) {
    const replacement = own.find((m) => sameSignature(m, member));
    const why = replacement && misfit(replacement, member);
    if (replacement === undefined || why) return { members: [replacement ?? own[0]!, member], why };
  }
  return undefined;
}

/** The members a class inherits from several supertypes, `lists`: of each signature the one that can take the place of the others. */
function mergeInherited(lists: Member[][]): { merged: Member[]; conflict?: undefined } | { conflict: Conflict } {
  const all = [...new Set(lists.flat())];
  const merged: Member[] = [];
  for (const member of lists[0]!) {
    const same = all.filter((m) => sameSignature(m, member));
    // Any list without the signature has an overload that the first list's supertype doesn't declare.
    const other = lists.find((list) => !list.some((m) => same.includes(m)));
    if (other) return { conflict: { members: [member, other[0]!] } };
    // A setter also takes `undefined`, so accessors come before operations.
    const ordered = [...same.filter((m) => m.kind !== 'operation'), ...same.filter((m) => m.kind === 'operation')];
    const best = ordered.find((candidate) => same.every((m) => misfit(candidate, m) === undefined));
    if (best === undefined) return { conflict: { members: [member, same.find((m) => !sameResult(m, member))!] } };
    merged.push(best);
  }
  const additional = all.find((m) => !merged.some((member) => sameSignature(m, member)));
  if (additional) return { conflict: { members: [merged[0]!, additional] } };
  return { merged };
}

/** Whether TypeScript takes the declarations of one name in two interfaces for identical. */
function sameDeclaration(a: Member[], b: Member[]): boolean {
  return (
    a.length === b.length &&
    a.every((member, i) => {
      const other = b[i]!;
      if (member === other) return true;
      return (
        (member.kind === 'setter') === (other.kind === 'setter') &&
        sameSignature(member, other) &&
        sameResult(member, other)
      );
    })
  );
}

/** The methods in the generated interface of `eClass`; `known` has those of the classes already visited. */
function declarationsOf(eClass: EClass, known = new Map<EClass, Declarations>()): Declarations {
  const visited = known.get(eClass);
  if (visited) return visited;
  const result: Declarations = {
    own: ownMembers(eClass),
    members: new Map(),
    redeclared: [],
    collisions: [],
    broken: new Set(),
  };
  known.set(eClass, result);

  const own = byName(result.own);
  const superTypes = [...eClass.getESuperTypes()].map((s) => declarationsOf(s, known));
  const all = byName(allMembers(eClass, known));
  for (const [name, members] of all) {
    const ownOfName = own.get(name) ?? [];
    const lists = superTypes.flatMap((s) => {
      const list = s.members.get(name);
      return list ? [list] : [];
    });
    result.members.set(name, ownOfName.length > 0 ? ownOfName : (lists[0] ?? []));
    if (superTypes.some((s) => s.broken.has(name))) {
      result.broken.add(name);
      continue;
    }
    let conflict = accessorConflict(eClass, members);
    if (!conflict && ownOfName.length > 0) conflict = redefinitionConflict(ownOfName, lists.flat());
    if (!conflict && ownOfName.length === 0 && lists.length > 1) {
      const inherited = mergeInherited(lists);
      if (inherited.conflict) conflict = inherited.conflict;
      else {
        result.members.set(name, inherited.merged);
        if (!lists.every((list) => sameDeclaration(list, inherited.merged)))
          result.redeclared.push(...inherited.merged);
      }
    }
    if (conflict) {
      result.broken.add(name);
      result.collisions.push(collision(eClass, name, conflict, members));
    }
  }
  result.collisions.push(...featureCollisions(eClass, superTypes, result, known));
  return result;
}

/**
 * The features of the same name in `eClass` and its supertypes whose accessors don't collide: a
 * boolean one has `isFlag()`, another one `getFlag()`, and one of them has no setter.
 */
function featureCollisions(
  eClass: EClass,
  superTypes: Declarations[],
  { broken }: Declarations,
  known: Map<EClass, Declarations>
): MemberCollision[] {
  const features = new Map<string, EStructuralFeature[]>();
  for (const { kind, feature } of allMembers(eClass, known)) {
    if (kind !== 'getter') continue;
    const name = feature!.getName()!;
    features.set(name, [...(features.get(name) ?? []), feature!]);
  }
  const collisions: MemberCollision[] = [];
  for (const [name, [first, second]] of features) {
    if (second === undefined) continue;
    const key = `${name} feature`;
    const reported =
      broken.has(setterName(second)) || broken.has(beanGetterName(second)) || superTypes.some((s) => s.broken.has(key));
    broken.add(key);
    if (reported) continue;
    const sources = [first!, second].map((f) => `${f.getEContainingClass()!.getName()}.${name} feature`);
    collisions.push({ classifierName: eClass.getName()!, memberName: name, sources });
  }
  return collisions;
}

function collision(eClass: EClass, name: string, conflict: Conflict, members: Member[]): MemberCollision {
  const [first, second] = conflict.members;
  // In the order of `members`, so the class's own one first.
  const sources = members.indexOf(first) < members.indexOf(second) ? [first, second] : [second, first];
  const result = { classifierName: eClass.getName()!, memberName: name, sources: sources.map((m) => m.label) };
  if (conflict.why !== 'undefined') return result;
  const required = second.operation?.isRequired() ? 'has a lower bound of 1' : 'always returns a value';
  return { ...result, reason: `the ${first.label} may return undefined, but the ${second.label} ${required}` };
}

/** The members of one name that two supertypes, or a class and a supertype, can't both have, and those of one class. */
export function findUnresolvedCollisions(pkg: EPackage): MemberCollision[] {
  const classes = [...pkg.getEClassifiers()].filter(isEClass);
  const known = new Map<EClass, Declarations>();
  const collisions = classes.flatMap((c) => declarationsOf(c, known).collisions);
  if (!isEcorePackage(pkg)) return collisions;

  // The generated EcorePackage extends EPackage and has an accessor for every classifier, which
  // is an overload where EPackage has an operation of the name (see metaclassAccessorCollision).
  const ePackage = byName(
    allMembers(
      classes.find((c) => c.getName() === 'EPackage')!,
      known
    )
  );
  for (const classifier of pkg.getEClassifiers()) {
    const accessor = `get${classifier.getName()}`;
    const members = ePackage.get(accessor);
    if (members && !metaclassAccessorCollision(classifier.getName()!, pkg))
      collisions.push({
        classifierName: 'EcorePackage',
        memberName: accessor,
        sources: [`EcorePackage.${accessor} metaclass accessor`, ...members.map((m) => m.label)],
      });
  }
  return collisions;
}

/**
 * The inherited members that the interface of `eClass` declares again: those its supertypes declare
 * with different types, which TypeScript allows only with a declaration that fits all of them.
 */
export function redeclaredMembers(eClass: EClass): Member[] {
  return declarationsOf(eClass).redeclared;
}

/** How the generated `Impl` of `eClass` implements each of its {@link implementedOperations}. */
export function operationImplementations(eClass: EClass): OperationImplementation[] {
  const known = new Map<EClass, Declarations>();
  const declared = declarationsOf(eClass, known).members;
  const extended = superType(eClass);
  const inherited = extended && declarationsOf(extended, known).members;
  const accessors = new Set(
    allMembers(eClass, known)
      .filter((m) => m.kind === 'getter' || m.kind === 'setter')
      .map((m) => m.name)
  );
  const candidates = implementedClasses(eClass)
    .flatMap((c) => c.getEOperations().toArray())
    .filter((op) => !accessors.has(op.getName()!));

  return groupOperationsByName(candidates).flatMap((group) => {
    const name = group[0]!.getName()!;
    const inheritedMembers = inherited?.get(name) ?? [];
    if (
      inheritedMembers.length === 0 &&
      group.every((op) => op.getEContainingClass() === group[0]!.getEContainingClass())
    )
      return group.map((operation) => ({ operation, callsSuper: false, required: false }));

    // Of the operations with the same parameters, one is implemented: the last with a body among
    // those with the type the interface declares, else the last of them.
    const overloads = (declared.get(name) ?? []).map((member) => {
      const fits = (m: Member) => sameSignature(m, member) && sameResultType(m, member);
      const fitting = group.map(operationMember).filter(fits);
      const withBody = fitting.filter((m) => operationBody(m.operation!) !== undefined).at(-1);
      const inImpl = inheritedMembers.find(fits);
      const callsSuper = withBody === undefined && inImpl !== undefined;
      const implementing = callsSuper ? inImpl : withBody;
      const stub = fitting.filter((m) => sameResult(m, member)).at(-1) ?? member;
      return {
        operation: (callsSuper ? member : (withBody ?? stub)).operation!,
        callsSuper,
        required: implementing !== undefined && mayBeUndefined(implementing) && !mayBeUndefined(member),
      };
    });
    return overloads.every((overload) => overload.callsSuper && !overload.required) ? [] : overloads;
  });
}

/**
 * The operations the generated `Impl` of `eClass` implements: those of the classes after its first
 * supertype in `getEAllSuperTypes()`, then its own, as EMF's `GenClass.getImplementedGenOperations()`.
 * Of several with the same parameters only one, and none that a getter or setter or the extended
 * `Impl` implements.
 */
export function implementedOperations(eClass: EClass): EOperation[] {
  return operationImplementations(eClass).map(({ operation }) => operation);
}

/**
 * Whether the `Impl` has a setter for an unchangeable feature (see needsImplOnlySetter): not if a
 * class with the feature has an operation of the setter's name, since EMF has no such setter.
 */
export function hasImplOnlySetter(feature: EStructuralFeature): boolean {
  if (!needsImplOnlySetter(feature)) return false;
  if (hasSetterMember(feature)) return true;
  const owner = feature.getEContainingClass()!;
  const classes = [...(owner.getEPackage()?.getEClassifiers() ?? [])].filter(isEClass);
  return !classes.some(
    (c) => owner.isSuperTypeOf(c) && [...c.getEAllOperations()].some((op) => op.getName() === setterName(feature))
  );
}
