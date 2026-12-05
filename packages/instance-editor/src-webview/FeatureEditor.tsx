import {
  EClass,
  EDataType,
  EList,
  EObject,
  EReference,
  EStructuralFeature,
  isEClass,
  isEDataType,
  isEEnum,
  isEReference,
} from '@typemf/core';
import React, { useState } from 'react';
import { canAddListValue, canReplaceListValue } from '../src/list-value-checks.js';
import { displayLabel } from '../src/display-label.js';
import { linkTargetType } from '../src/link-target-type.js';
import { resolveHostObject, uriForId } from '../src/snapshot-serializer.js';
import { useObjectVersion, useResolved, useResolvedList } from './hooks.js';
import { WebviewEnvironment } from './webview-environment.js';

export interface FeatureEditorProps {
  obj: EObject;
  feature: EStructuralFeature;
  environment: WebviewEnvironment;
  onFollowReference: (target: EObject) => void;
}

/**
 * Dispatches to the right widget for `feature`'s own kind - reflective, metadata-driven, the
 * whole point of this editor over a hand-written one-method-per-class UI (see the original design
 * discussion this whole editor came out of): nothing here is specific to any one metamodel.
 *
 * Every widget's onChange calls eSet/list mutations directly, ordinary synchronous calls with no
 * awareness of any relay mechanism at all - EditRelay.attachTo's whole point (see snapshot-
 * serializer.ts) is that this is exactly how it should look from here. "Add child" is the one
 * exception (see AddChildButton's own reasoning): host-side creation needs a real round trip,
 * with the resulting local mutation explicitly marked not to relay back.
 */
export function FeatureEditor({ obj, feature, environment, onFollowReference }: FeatureEditorProps): React.JSX.Element {
  // Derived features are read-only in every case, no exceptions - they're computed, not
  // independently stored, so there is nothing a user edit here could actually mean. Checked once,
  // at the very top, rather than threading an `isDerived` flag down into every individual widget:
  // ReferenceEditor still handles a derived reference's own display (value + follow button),
  // since following a derived reference's current, computed value is still meaningful navigation
  // - only the mutation affordances (add/link/remove) are what get suppressed, inside it.
  // The same goes for every feature of an object from another file, or of Ecore itself: only the
  // document is saved (see readOnlyReason).
  const editable = !feature.isDerived() && environment.objectRegistry.readOnlyReasonFor(obj) === undefined;
  if (!editable && !isEReference(feature)) {
    return <ReadOnlyAttributeDisplay obj={obj} feature={feature} />;
  }
  if (isEReference(feature)) {
    return (
      <ReferenceEditor
        obj={obj}
        feature={feature}
        editable={editable}
        environment={environment}
        onFollowReference={onFollowReference}
      />
    );
  }
  return <AttributeEditor obj={obj} feature={feature} />;
}

/** An attribute's current value(s), read-only, with no input or checkbox of any kind: for a
 *  derived attribute, or one of an object the editor must not change. */
function ReadOnlyAttributeDisplay({ obj, feature }: { obj: EObject; feature: EStructuralFeature }): React.JSX.Element {
  const value = obj.eGet(feature);
  if (feature.isMany()) {
    const items = [...(value as EList<unknown>)];
    if (items.length === 0) return <span className="feature-readonly-empty">(none)</span>;
    return <span className="feature-readonly">{items.map((item) => String(item)).join(', ')}</span>;
  }
  if (value === undefined) return <span className="feature-readonly-empty">(unset)</span>;
  return <span className="feature-readonly">{String(value)}</span>;
}

interface AttributeEditorProps {
  obj: EObject;
  feature: EStructuralFeature;
}

/** The datatype's own name, not getInstanceClassName() - a real, confirmed gap: instanceClassName
 *  is undefined for every one of Ecore's own built-in datatypes (EBoolean, EInt, EString, all of
 *  them), never populated by the bootstrap at all. The datatype's own name is always real and
 *  reliable, well-known or not. */
function dataTypeName(eType: unknown): string | undefined {
  return isEDataType(eType as EDataType) ? (eType as EDataType).getName() : undefined;
}

const BOOLEAN_TYPE_NAMES = ['EBoolean', 'EBooleanObject'];
const NUMERIC_TYPE_NAMES = [
  'EInt',
  'EIntegerObject',
  'EDouble',
  'EDoubleObject',
  'EFloat',
  'EFloatObject',
  'EShort',
  'EShortObject',
  'EByte',
  'EByteObject',
];
/** Integer types whose values are `bigint`. */
const BIGINT_TYPE_NAMES = ['ELong', 'ELongObject', 'EBigInteger'];

/** A reasonable, type-appropriate starting value for "+ Add" on a multi-valued attribute -
 *  false/0/'' rather than always an empty string regardless of type, a real, confirmed gap found
 *  investigating the same report that led to the checkbox/numeric fixes just above. */
function defaultValueFor(typeName: string | undefined): unknown {
  if (typeName && BOOLEAN_TYPE_NAMES.includes(typeName)) return false;
  if (typeName && NUMERIC_TYPE_NAMES.includes(typeName)) return 0;
  if (typeName && BIGINT_TYPE_NAMES.includes(typeName)) return 0n;
  if (typeName === 'EBigDecimal') return '0';
  return '';
}

/** One value's own editor widget, shared between the single- and multi-valued cases - the same
 *  checkbox/number/enum/text dispatch either way, just parameterized by value+onChange instead of
 *  reading/writing obj/feature directly, so ManyValuedAttributeEditor can use it once per row. */
function ValueEditor({
  eType,
  value,
  onChange,
}: {
  eType: unknown;
  value: unknown;
  onChange: (v: unknown) => void;
}): React.JSX.Element {
  const typeName = dataTypeName(eType);

  if (isEEnum(eType)) {
    return (
      <select
        className="feature-input"
        value={typeof value === 'string' ? value : ''}
        onChange={(e) => {
          const literal =
            eType.getEEnumLiteralByLiteral(e.target.value) ??
            eType.getELiterals().find((l) => l.getName() === e.target.value);
          onChange(literal?.getLiteral() ?? e.target.value);
        }}
      >
        <option value="" disabled>
          (unset)
        </option>
        {eType.getELiterals().map((literal) => (
          <option key={literal.getName()} value={literal.getLiteral() ?? literal.getName()}>
            {literal.getName()}
          </option>
        ))}
      </select>
    );
  }

  if (typeName && BOOLEAN_TYPE_NAMES.includes(typeName)) {
    return (
      <input
        className="feature-input feature-input-checkbox"
        type="checkbox"
        checked={value === true}
        onChange={(e) => onChange(e.target.checked)}
      />
    );
  }

  if (typeName && NUMERIC_TYPE_NAMES.includes(typeName)) {
    return (
      <input
        className="feature-input"
        type="number"
        value={typeof value === 'number' ? value : ''}
        onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
      />
    );
  }

  if (typeName && BIGINT_TYPE_NAMES.includes(typeName)) {
    return <BigIntInput value={typeof value === 'bigint' ? value : undefined} onChange={onChange} />;
  }

  return (
    <input
      className="feature-input"
      type="text"
      value={typeof value === 'string' ? value : ''}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/**
 * A text field for a `bigint` value, committed on blur or Enter: an empty field unsets the value,
 * text that is not an integer is discarded. Remounted (via `key`) whenever the value changes.
 */
function BigIntInput({
  value,
  onChange,
}: {
  value: bigint | undefined;
  onChange: (v: unknown) => void;
}): React.JSX.Element {
  const commit = (input: HTMLInputElement): void => {
    const text = input.value.trim();
    if (text === '') onChange(undefined);
    else if (/^[+-]?\d+$/.test(text)) onChange(BigInt(text));
    else input.value = value?.toString() ?? '';
  };
  return (
    <input
      key={value?.toString() ?? ''}
      className="feature-input"
      type="text"
      inputMode="numeric"
      defaultValue={value?.toString() ?? ''}
      onBlur={(e) => commit(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit(e.currentTarget);
      }}
    />
  );
}

function AttributeEditor({ obj, feature }: AttributeEditorProps): React.JSX.Element {
  if (feature.isMany()) {
    return <ManyValuedAttributeEditor obj={obj} feature={feature} />;
  }
  const value = obj.eGet(feature);
  return <ValueEditor eType={feature.getEType()} value={value} onChange={(v) => obj.eSet(feature, v)} />;
}

function ManyValuedAttributeEditor({ obj, feature }: AttributeEditorProps): React.JSX.Element {
  const list = obj.eGet(feature) as EList<unknown>;
  const items = [...list];
  const defaultValue = defaultValueFor(dataTypeName(feature.getEType()));
  const canAdd = canAddListValue(list, feature, defaultValue);

  return (
    <div className="feature-list">
      {items.map((item, index) => (
        <ListValueRow key={index} list={list} feature={feature} index={index} item={item} />
      ))}
      <button
        className="feature-list-add"
        disabled={!canAdd}
        title={canAdd ? undefined : 'The list already holds the default value, and each value may occur only once.'}
        onClick={() => list.add(defaultValue)}
      >
        + Add
      </button>
    </div>
  );
}

/**
 * One entry of a many-valued attribute. A value the list may not take - one that another entry of
 * a unique attribute already holds, or no value, as an emptied number field gives - stays a draft
 * of this row: it is shown marked and not stored, so typing can go on through it, and it is
 * dropped when the row loses focus.
 */
function ListValueRow({
  list,
  feature,
  index,
  item,
}: {
  list: EList<unknown>;
  feature: EStructuralFeature;
  index: number;
  item: unknown;
}): React.JSX.Element {
  const [draft, setDraft] = useState<{ value: unknown } | undefined>(undefined);

  return (
    <div
      className={draft ? 'feature-list-row feature-list-row-duplicate' : 'feature-list-row'}
      title={
        !draft
          ? undefined
          : draft.value === undefined
            ? 'A list entry needs a value; this one is not saved.'
            : 'Another entry already holds this value; it is not saved.'
      }
      onBlur={() => setDraft(undefined)}
    >
      <ValueEditor
        eType={feature.getEType()}
        value={draft ? draft.value : item}
        onChange={(v) => {
          if (!canReplaceListValue(list, feature, index, v)) {
            setDraft({ value: v });
            return;
          }
          setDraft(undefined);
          list.set(index, v);
        }}
      />
      <button className="feature-list-remove" onClick={() => list.removeAt(index)} aria-label="Remove">
        {'✕'}
      </button>
    </div>
  );
}

interface ReferenceEditorProps extends Omit<FeatureEditorProps, 'feature'> {
  feature: EReference;
  /** False for a derived reference, or one of an object the editor must not change. */
  editable: boolean;
}

/**
 * Shows the value of a reference. Each target can be followed (selected in the tree) and removed;
 * a containment gets an "Add" button and any other reference a "Link" button. Unresolved proxies
 * are shown as "…" until they are resolved; one the host could not resolve shows its URI (see
 * ReferenceLabel).
 */
function ReferenceEditor({ feature, ...props }: FeatureEditorProps & { editable: boolean }): React.JSX.Element {
  // FeatureEditor only dispatches here for an EReference.
  const reference = feature as EReference;
  return reference.isMany() ? (
    <ManyReferenceEditor feature={reference} {...props} />
  ) : (
    <SingleReferenceEditor feature={reference} {...props} />
  );
}

function ManyReferenceEditor({
  obj,
  feature,
  editable,
  environment,
  onFollowReference,
}: ReferenceEditorProps): React.JSX.Element {
  const { resourceSet, objectRegistry } = environment;
  const list = obj.eGet(feature) as EList<EObject>;
  const version = useObjectVersion(obj);
  const resolvedItems = useResolvedList(list, version, resourceSet);
  return (
    <div className="feature-list">
      {resolvedItems.length > 0 && (
        <ul className="feature-reference-list">
          {resolvedItems.map((item, index) => (
            <li className="feature-reference-row" key={index}>
              <ReferenceLabel target={item} environment={environment} />
              {!item.eIsProxy() && !objectRegistry.unresolvedFor(item) && (
                <button
                  className="feature-reference-follow"
                  onClick={() => onFollowReference(item)}
                  aria-label="Follow reference"
                  title="Select in tree"
                >
                  {'→'}
                </button>
              )}
              {editable && (
                <button
                  className="feature-reference-remove"
                  onClick={() => list.removeAt(index)}
                  aria-label="Remove"
                  title="Remove"
                >
                  {'✕'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {resolvedItems.length === 0 && <span className="feature-readonly-empty">(none)</span>}
      {/* Derived means read-only in every case (see FeatureEditor's own top-level check) -
            add/link is a mutation affordance same as remove, so it's suppressed here too, not
            just the single-valued "+ Link"/"+ Add" case below. */}
      {editable &&
        (feature.isContainment() ? (
          <AddChildButton obj={obj} feature={feature} environment={environment} />
        ) : (
          <LinkReferenceButton obj={obj} feature={feature} environment={environment} />
        ))}
    </div>
  );
}

function SingleReferenceEditor({
  obj,
  feature,
  editable,
  environment,
  onFollowReference,
}: ReferenceEditorProps): React.JSX.Element {
  const { resourceSet, objectRegistry } = environment;
  const value = obj.eGet(feature) as EObject | undefined;
  const resolvedSingle = useResolved(value, resourceSet);
  const unresolved = resolvedSingle !== undefined && objectRegistry.unresolvedFor(resolvedSingle) !== undefined;
  if (value === undefined) {
    return (
      <div className="feature-list">
        <span className="feature-readonly-empty">(unset)</span>
        {editable &&
          (feature.isContainment() ? (
            <AddChildButton obj={obj} feature={feature} environment={environment} />
          ) : (
            <LinkReferenceButton obj={obj} feature={feature} environment={environment} />
          ))}
      </div>
    );
  }
  return (
    <span className="feature-reference-row">
      {/* value itself was set (a real proxy or object), but useResolved hasn't settled yet -
          genuinely pending, not "(unset)" - no follow/remove until it has, since following needs
          a real, resolved target and removing while still pending could race the resolution. */}
      {resolvedSingle === undefined ? (
        <span className="feature-reference-label">…</span>
      ) : (
        <ReferenceLabel target={resolvedSingle} environment={environment} />
      )}
      {resolvedSingle !== undefined && (
        <>
          {!unresolved && (
            <button
              className="feature-reference-follow"
              onClick={() => onFollowReference(resolvedSingle)}
              aria-label="Follow reference"
              title="Select in tree"
            >
              {'→'}
            </button>
          )}
          {editable && (
            <button
              className="feature-reference-remove"
              onClick={() => obj.eUnset(feature)}
              aria-label="Remove"
              title="Remove"
            >
              {'✕'}
            </button>
          )}
        </>
      )}
    </span>
  );
}

/**
 * The label of a reference's target: "…" while it is still loading, and for a reference into
 * another file the host could not resolve, its URI as the document writes it, with the reason as
 * tooltip. The document keeps such a reference unchanged; it can be removed or replaced.
 */
function ReferenceLabel({
  target,
  environment,
}: {
  target: EObject;
  environment: WebviewEnvironment;
}): React.JSX.Element {
  const unresolved = environment.objectRegistry.unresolvedFor(target);
  if (unresolved) {
    return (
      <span
        className="feature-reference-label feature-reference-unresolved"
        title={`Unresolved reference: ${unresolved.reason}`}
      >
        {'⚠ '}
        {unresolved.uri}
      </span>
    );
  }
  return <span className="feature-reference-label">{target.eIsProxy() ? '…' : displayLabel(target)}</span>;
}

type AddChildState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'picking'; candidates: EClass[] }
  | { kind: 'creating' }
  | { kind: 'error'; message: string };

/**
 * "Add child" for a containment feature - asks the host which concrete classes are actually
 * instantiable for this feature's own declared type (ConcreteSubtypesQuery, already built for
 * exactly this), skipping the picker entirely when there's only one real choice, then asks the
 * host to create and add the new instance atomically (EditRelay.createChild). The new child is
 * then resolved normally (the same GetObjectRequest machinery as anything else the webview
 * doesn't have locally yet) and added to THIS object's own, already-displayed local list/
 * reference - marked via suppressNext first, since the host has already added it and relaying
 * that local mutation back would be redundant (see EditRelay's own reasoning for the full story).
 */
function AddChildButton({
  obj,
  feature,
  environment,
}: {
  obj: EObject;
  feature: EStructuralFeature;
  environment: WebviewEnvironment;
}): React.JSX.Element {
  const { resourceSet, objectRegistry, concreteSubtypesQuery, editRelay } = environment;
  const [state, setState] = useState<AddChildState>({ kind: 'idle' });

  const declaredType = feature.getEType();
  if (!isEClass(declaredType)) {
    // Containment on a non-EClass type shouldn't be possible per Ecore's own rules (a containment
    // reference is always object-valued), but this stays defensive rather than assuming it.
    return <></>;
  }

  const startAdd = async (): Promise<void> => {
    setState({ kind: 'loading' });
    const declaredTypeId = objectRegistry.hostIdFor(declaredType);
    if (!declaredTypeId) {
      setState({ kind: 'error', message: "Could not identify this feature's own declared type." });
      return;
    }
    let classIds: string[];
    try {
      classIds = await concreteSubtypesQuery.query(declaredTypeId);
    } catch (err) {
      setState({ kind: 'error', message: (err as Error).message });
      return;
    }
    if (classIds.length === 0) {
      setState({ kind: 'error', message: 'No concrete class is available to create here.' });
      return;
    }
    if (classIds.length === 1) {
      await createChild(classIds[0]!);
      return;
    }
    const candidates: EClass[] = [];
    for (const id of classIds) {
      const resolved = await resolveHostObject(resourceSet, declaredType, id);
      if (isEClass(resolved)) candidates.push(resolved);
    }
    setState({ kind: 'picking', candidates });
  };

  const createChild = async (classId: string): Promise<void> => {
    setState({ kind: 'creating' });
    const parentId = objectRegistry.hostIdFor(obj);
    const featureId = objectRegistry.hostIdFor(feature);
    if (!parentId || !featureId) {
      setState({ kind: 'error', message: 'Could not identify this object or feature to add to.' });
      return;
    }
    let childId: string;
    try {
      childId = await editRelay.createChild(parentId, featureId, classId);
    } catch (err) {
      setState({ kind: 'error', message: (err as Error).message });
      return;
    }
    const resource = await resourceSet.getResource(uriForId(childId), true);
    const child = resource?.getContents().get(0);
    if (!child) {
      setState({ kind: 'error', message: 'The new object was created, but could not be loaded.' });
      return;
    }
    editRelay.suppressNext(obj);
    if (feature.isMany()) (obj.eGet(feature) as EList<unknown>).add(child);
    else obj.eSet(feature, child);
    setState({ kind: 'idle' });
  };

  if (state.kind === 'picking') {
    return (
      <PickObjectForm
        candidates={state.candidates}
        labelFor={(c) => c.getName() ?? '(unnamed)'}
        confirmLabel="Add"
        onCancel={() => setState({ kind: 'idle' })}
        onPick={(eClass) => {
          const classId = objectRegistry.hostIdFor(eClass);
          if (classId) void createChild(classId);
        }}
      />
    );
  }

  return (
    <div className="feature-add-child">
      <button
        className="feature-list-add"
        onClick={() => void startAdd()}
        disabled={state.kind === 'loading' || state.kind === 'creating'}
      >
        {state.kind === 'loading' ? 'Loading…' : state.kind === 'creating' ? 'Adding…' : '+ Add'}
      </button>
      {state.kind === 'error' && <span className="feature-add-child-error">{state.message}</span>}
    </div>
  );
}

type LinkReferenceState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'picking'; candidates: EObject[] }
  | { kind: 'linking' }
  | { kind: 'error'; message: string };

/**
 * The reference picker for a NON-containment feature - "point this at an existing object",
 * as opposed to AddChildButton's "create a brand new one". Asks the host which objects already in
 * the document are type-compatible (ReferenceCandidatesQuery), then does a perfectly ordinary
 * local eSet()/list.add() - no suppressNext needed here, unlike AddChildButton: the chosen object
 * already exists and is already known on both sides, so the normal relay mechanism
 * (relayNotification encoding it as `{ ref: hostId }`, handleApplyEditRequest resolving that id
 * back to the same real object) already handles this correctly with no special-casing at all.
 */
function LinkReferenceButton({
  obj,
  feature,
  environment,
}: {
  obj: EObject;
  feature: EReference;
  environment: WebviewEnvironment;
}): React.JSX.Element {
  const { resourceSet, objectRegistry, referenceCandidatesQuery, browseExternalReferenceQuery } = environment;
  const [state, setState] = useState<LinkReferenceState>({ kind: 'idle' });

  const declaredType = feature.getEType();
  if (!isEClass(declaredType)) return <></>; // a reference's own eType is always an EClass per Ecore's own rules - defensive, not assumed
  const targetType = linkTargetType(obj, feature, declaredType);

  // Resolves each of the host's own candidateIds into a real, usable EObject for the picker -
  // the one piece genuinely shared between the in-document and external flows below, which differ
  // only in WHERE the candidateIds themselves come from.
  const resolveCandidates = async (candidateIds: string[]): Promise<EObject[]> => {
    const candidates: EObject[] = [];
    for (const id of candidateIds) {
      const resolved = await resolveHostObject(resourceSet, targetType, id);
      if (resolved) candidates.push(resolved);
    }
    return candidates;
  };

  const startLink = async (): Promise<void> => {
    setState({ kind: 'loading' });
    const targetTypeId = objectRegistry.hostIdFor(targetType);
    if (!targetTypeId) {
      setState({ kind: 'error', message: "Could not identify this feature's own declared type." });
      return;
    }
    let candidateIds: string[];
    try {
      candidateIds = await referenceCandidatesQuery.query(targetTypeId);
    } catch (err) {
      setState({ kind: 'error', message: (err as Error).message });
      return;
    }
    if (candidateIds.length === 0) {
      setState({ kind: 'error', message: 'No compatible object exists in this document yet.' });
      return;
    }
    setState({ kind: 'picking', candidates: await resolveCandidates(candidateIds) });
  };

  // "Link external..." - the cross-document counterpart, a separate file picker per click (not
  // a document search) rather than anything cached, since which file the user wants varies every
  // time. A user-cancelled file picker (cancelled: true) quietly returns to idle, no error shown
  // at all - dismissing it is a completely ordinary outcome, not a failure; only a genuine "found
  // nothing compatible in that file" gets the same error treatment as the in-document case.
  const startLinkExternal = async (): Promise<void> => {
    setState({ kind: 'loading' });
    const targetTypeId = objectRegistry.hostIdFor(targetType);
    if (!targetTypeId) {
      setState({ kind: 'error', message: "Could not identify this feature's own declared type." });
      return;
    }
    let result: { candidateIds: string[]; cancelled: boolean };
    try {
      result = await browseExternalReferenceQuery.query(targetTypeId);
    } catch (err) {
      setState({ kind: 'error', message: (err as Error).message });
      return;
    }
    if (result.cancelled) {
      setState({ kind: 'idle' });
      return;
    }
    if (result.candidateIds.length === 0) {
      setState({ kind: 'error', message: 'No compatible object was found in that file.' });
      return;
    }
    setState({ kind: 'picking', candidates: await resolveCandidates(result.candidateIds) });
  };

  const link = (chosen: EObject): void => {
    setState({ kind: 'linking' });
    if (feature.isMany()) (obj.eGet(feature) as EList<EObject>).add(chosen);
    else obj.eSet(feature, chosen);
    setState({ kind: 'idle' });
  };

  if (state.kind === 'picking') {
    return (
      <PickObjectForm
        candidates={state.candidates}
        labelFor={displayLabel}
        confirmLabel="Link"
        onCancel={() => setState({ kind: 'idle' })}
        onPick={link}
      />
    );
  }

  const busy = state.kind === 'loading' || state.kind === 'linking';
  return (
    <div className="feature-add-child">
      <button className="feature-list-add" onClick={() => void startLink()} disabled={busy}>
        {state.kind === 'loading' ? 'Loading…' : state.kind === 'linking' ? 'Linking…' : '+ Link'}
      </button>
      <button className="feature-list-add" onClick={() => void startLinkExternal()} disabled={busy}>
        Link external…
      </button>
      {state.kind === 'error' && <span className="feature-add-child-error">{state.message}</span>}
    </div>
  );
}

/** Shared by AddChildButton (candidates: EClass[], labeled by name) and LinkReferenceButton
 *  (candidates: EObject[], labeled by displayLabel()) - selected by INDEX, not label text:
 *  two different instances can easily share the same displayLabel() (e.g. two untitled books),
 *  unlike class names, which this form can't assume are unique either way. */
function PickObjectForm<T extends EObject>({
  candidates,
  labelFor,
  confirmLabel,
  onPick,
  onCancel,
}: {
  candidates: T[];
  labelFor: (item: T) => string;
  confirmLabel: string;
  onPick: (item: T) => void;
  onCancel: () => void;
}): React.JSX.Element {
  const [selectedIndex, setSelectedIndex] = useState(0);
  return (
    <div className="feature-add-child-picker">
      <select
        className="feature-input"
        value={selectedIndex}
        onChange={(e) => setSelectedIndex(Number(e.target.value))}
      >
        {candidates.map((item, index) => (
          <option key={index} value={index}>
            {labelFor(item)}
          </option>
        ))}
      </select>
      <button className="feature-list-add" onClick={() => onPick(candidates[selectedIndex]!)}>
        {confirmLabel}
      </button>
      <button className="feature-list-remove" onClick={onCancel} aria-label="Cancel">
        {'✕'}
      </button>
    </div>
  );
}
