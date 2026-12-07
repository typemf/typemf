import type { Resource } from '../../resource/resource.js';
import { Disposable } from '../types/Disposable.js';
import { EClass } from '../types/EClass.js';
import { EList } from '../types/EList.js';
import { EObject } from '../types/EObject.js';
import { EReference } from '../types/EReference.js';
import { EStructuralFeature } from '../types/EStructuralFeature.js';
import { Notification } from '../types/Notification.js';
import { TreeIterator } from '../types/TreeIterator.js';
import { AbstractTreeIterator, ChildIterator } from './AbstractTreeIterator.js';
import { BasicEList } from './BasicEList.js';
import { handOverNotification, runInNotificationChain } from './NotificationChain.js';
import { UnmodifiableEList } from './UnmodifiableEList.js';

interface Listener {
  readonly callback: (notification: Notification) => void;
  readonly feature: EStructuralFeature | undefined;
}

let fallbackIdCounter = 0;

/** The topmost container of `obj`, or `obj` itself. */
function findRoot(obj: EObject): EObject {
  let current = obj;
  let container = current.eContainer();
  while (container) {
    current = container;
    container = current.eContainer();
  }
  return current;
}

/**
 * Base class of every model object, generated or dynamic. Subclasses implement storage
 * (eGet/eSet/eIsSet/eUnset/eBasicSetValue); containment, opposite references, notification and
 * the containment tree accessors are implemented here on top of it.
 */
export abstract class EObjectImpl implements EObject {
  private _eContainer: EObject | undefined;
  private _eContainingFeature: EStructuralFeature | undefined;
  private _eProxy = false;
  private frozen = false;
  /** Set only on a root of a resource's contents; other objects find their resource via their root. */
  private _eDirectResource: Resource | undefined;

  /**
   * Marks this object and everything it contains as not to be changed. Like EMF, this is only a
   * flag that can be queried; setters do not check it.
   */
  freeze(): void {
    for (const feature of this.eClass().getEAllContainments()) {
      const value = this.eGet(feature);
      if (feature.isMany()) {
        for (const child of value as Iterable<unknown>) this.freezeChild(child);
      } else {
        this.freezeChild(value);
      }
    }
    this.frozen = true;
  }

  isFrozen(): boolean {
    return this.frozen;
  }

  private freezeChild(child: unknown): void {
    if (child instanceof EObjectImpl) child.freeze();
  }

  abstract eClass(): EClass;
  abstract eGet(feature: EStructuralFeature): unknown;
  abstract eSet(feature: EStructuralFeature, value: unknown): void;
  abstract eIsSet(feature: EStructuralFeature): boolean;
  abstract eUnset(feature: EStructuralFeature): void;

  /**
   * The ID of `feature` in this object's class (`eClass().getFeatureID(feature)`), or -1 if the
   * class has no such feature (EMF checks that only for features without generated code). A
   * feature's own ID is its index in the class declaring it; in a class with several supertypes, a
   * feature of a supertype other than the first has another index here. Generated `eGet`, `eSet`,
   * `eIsSet` and `eUnset` dispatch on this ID.
   */
  eDerivedStructuralFeatureID(feature: EStructuralFeature): number {
    return this.eClass().getFeatureID(feature);
  }

  /**
   * Throws unless `feature` belongs to this object's class. Feature IDs are only unique within a
   * class, so dispatching on the ID alone would silently access another feature for a feature of an
   * unrelated class. `eSet` and `eUnset` pass 'changeable feature' for EMF's message.
   */
  protected requireOwnFeature(feature: EStructuralFeature, kind: 'feature' | 'changeable feature' = 'feature'): void {
    if (this.eClass().getFeatureID(feature) === -1) {
      throw new Error(`The feature '${feature.getName()}' is not a valid ${kind}`);
    }
  }

  private listeners: Listener[] = [];
  private deliverFlag = true;

  onDidChange(callback: (notification: Notification) => void, feature?: EStructuralFeature): Disposable {
    const entry: Listener = { callback, feature };
    this.listeners.push(entry);
    return {
      dispose: () => {
        const index = this.listeners.indexOf(entry);
        if (index !== -1) this.listeners.splice(index, 1);
      },
    };
  }

  eDeliver(): boolean {
    return this.deliverFlag;
  }

  eSetDeliver(deliver: boolean): void {
    this.deliverFlag = deliver;
  }

  /**
   * Delivers `notification` now to the listeners registered for its feature or for all features,
   * unless delivery is turned off or no listener is registered, as EMF's `eNotify`. Changes do not
   * call it directly but hand their notifications over with {@link eAddNotification}: within an
   * operation they are collected, merged where EMF merges them, and passed to `eNotify` once each
   * after the operation's last change. An override of `eNotify` therefore sees each delivered
   * notification once.
   */
  eNotify(notification: Notification): void {
    if (!this.eNotificationRequired()) return;
    // Iterates a copy, so a listener may dispose itself or others during delivery.
    for (const entry of [...this.listeners]) {
      if (entry.feature && entry.feature !== notification.feature) continue;
      entry.callback(notification);
    }
  }

  /**
   * Runs `change`, one operation on the model, and delivers the notifications it causes
   * after its last change, as EMF's `NotificationChain`: listeners see the finished model, and the
   * changes to other objects (containers, opposite ends) come first. A notification continuing an
   * earlier one of the same object and feature is merged into it (see `mergeNotifications`), such
   * as the two `SET`s of a child moved to another container, or the `REMOVE`s from one list.
   *
   * A nested call joins the outer operation. A listener that changes the model during delivery
   * runs its own operation, delivered before the outer delivery goes on. If `change` throws,
   * nothing is delivered and the error propagates, as in EMF. Called by generated code; lists and
   * a resource's contents call `runInNotificationChain`, which this delegates to.
   */
  protected static eRunInChain<T>(change: () => T): T {
    return runInNotificationChain(change);
  }

  /**
   * Hands over `notification` of a change this object has made, as EMF's generated code adds a
   * notification to its `NotificationChain` (`msgs.add(notification)`) or, without one, calls
   * `eNotify`: within an operation ({@link eRunInChain}) it is added to the operation's chain and
   * delivered, merged, after its last change; otherwise {@link eNotify} delivers it at once.
   * Nothing happens unless {@link eNotificationRequired}. Called by generated code once per change,
   * not by eDidAdd/eDidRemove: a single SET calls both of those.
   */
  protected eAddNotification(notification: Notification): void {
    handOverNotification(notification);
  }

  /**
   * Whether `eNotify` would deliver a notification: delivery is on and a listener is registered.
   * Lets a caller skip computing a notification nobody receives, as EMF's
   * `eNotificationRequired()`. Called by lists and by generated code.
   */
  eNotificationRequired(): boolean {
    return this.deliverFlag && this.listeners.length > 0;
  }

  eContainer(): EObject | undefined {
    return this._eContainer;
  }

  eContainingFeature(): EStructuralFeature | undefined {
    return this._eContainingFeature;
  }

  eResource(): Resource | undefined {
    return (findRoot(this) as EObjectImpl)._eDirectResource;
  }

  /** @internal Records the resource of a root; called by a resource's contents list. */
  eSetDirectResource(resource: Resource | undefined): void {
    this._eDirectResource = resource;
  }

  /** @internal Sets the container back-pointer, without touching the container's feature. */
  eBasicSetContainer(container: EObject | undefined, feature: EStructuralFeature | undefined): void {
    this._eContainer = container;
    this._eContainingFeature = feature;
  }

  /**
   * Stores the value of a single-valued feature without containment, opposite or notification side
   * effects; `undefined` means unset, but leaves a generated class's attribute with a default set
   * without a value, as `eSet`. Implemented by generated code, where `feature` may also be a number:
   * the feature's ID in this object's class (`eClass().getFeatureID(feature)`). In a class with
   * several supertypes that can differ from the feature's ID in the class declaring it, which
   * `feature.getFeatureID()` and the generated `Ids` give.
   */
  abstract eBasicSetValue(feature: EStructuralFeature, value: unknown): void;

  /**
   * Incremented on every change to any feature of any object. A computed feature caches its value
   * together with the generation it was computed at, and recomputes once the generation moved on:
   * its getter may read any feature, so every change invalidates every cache. Changes and reads
   * mostly happen in separate phases (loading, then saving or displaying), so caches stay valid
   * where it matters.
   */
  private static modelGeneration = 0;

  /** The current model generation (see `modelGeneration`); read by generated caching code. */
  static getModelGeneration(): number {
    return EObjectImpl.modelGeneration;
  }

  /**
   * Side effects of `value` having been stored into `feature` (the store has already happened):
   * takes ownership for a containment and updates the opposite reference. Called by generated
   * code.
   */
  eDidAdd(feature: EStructuralFeature | undefined, value: unknown): void {
    EObjectImpl.modelGeneration++;
    // Lists built during bootstrap have no feature yet; the counter above still has to move.
    if (!feature || !isReference(feature) || !(value instanceof EObjectImpl)) return;
    if (feature.isContainment()) value.eBasicMoveInto(this, feature);
    const opposite = feature.getEOpposite();
    if (opposite) value.eInverseAdd(this, opposite);
  }

  /**
   * Side effects of `value` having been removed from `feature` (the removal has already happened):
   * releases containment and updates the opposite reference. Called by generated code.
   */
  eDidRemove(feature: EStructuralFeature | undefined, value: unknown): void {
    EObjectImpl.modelGeneration++;
    if (!feature || !isReference(feature) || !(value instanceof EObjectImpl)) return;
    if (feature.isContainment()) value.eBasicReleaseFrom(this, feature);
    const opposite = feature.getEOpposite();
    if (opposite) value.eInverseRemove(this, opposite);
  }

  /**
   * @internal An element of one of this object's lists moved to another index. Advances the model
   * generation, so that cached computed values (such as `EClass.getEAllStructuralFeatures()`) see
   * the new order.
   */
  eDidMove(): void {
    EObjectImpl.modelGeneration++;
  }

  /**
   * @internal `target` has replaced the resolved `proxy` in `feature` (at `position` in a list);
   * the store has already happened. Advances the model generation, so that cached computed values
   * see the target, and notifies `RESOLVE`. Opposite references are left as they are, as in EMF;
   * proxies in containment references are never replaced (see `ResourceSet.resolveFeature`).
   */
  eDidResolve(feature: EStructuralFeature, proxy: EObject, target: EObject, position: number | undefined): void {
    EObjectImpl.modelGeneration++;
    this.eAddNotification({
      eventType: 'RESOLVE',
      notifier: this,
      feature,
      oldValue: proxy,
      newValue: target,
      position,
      wasSet: true,
    });
  }

  /**
   * @internal `otherEnd` now references this object through the opposite of `feature`; makes
   * `feature` reference `otherEnd` too. A single-valued `feature` drops its previous value, whose
   * own opposite is cleared in turn.
   */
  eInverseAdd(otherEnd: EObjectImpl, feature: EReference): void {
    // This object may be an unresolved proxy; its storage works normally, and the opposite is
    // known from the referencing side anyway.
    if (feature.isMany()) {
      const list = this.eBasicList(feature);
      const sizeBefore = list.size();
      list.basicAdd(otherEnd);
      // Unchanged if otherEnd was already in the list.
      if (list.size() > sizeBefore) {
        this.eAddNotification({
          eventType: 'ADD',
          notifier: this,
          feature,
          oldValue: undefined,
          newValue: otherEnd,
          position: list.size() - 1,
          wasSet: sizeBefore > 0,
        });
      }
    } else {
      const oldValue = this.eGet(feature);
      if (oldValue === otherEnd) return;
      const wasSet = this.eIsSet(feature);
      this.eBasicSetValue(feature, otherEnd);
      this.eDidRemove(feature, oldValue);
      this.eAddNotification({
        eventType: 'SET',
        notifier: this,
        feature,
        oldValue,
        newValue: otherEnd,
        position: undefined,
        wasSet,
      });
    }
    if (feature.isContainment()) otherEnd.eBasicMoveInto(this, feature);
  }

  /**
   * @internal `otherEnd` no longer references this object through the opposite of `feature`;
   * removes `otherEnd` from `feature`.
   */
  eInverseRemove(otherEnd: EObjectImpl, feature: EReference): void {
    this.eBasicRemoveValue(feature, otherEnd);
    if (feature.isContainment()) otherEnd.eBasicReleaseFrom(this, feature);
  }

  /**
   * Makes `feature` of `container` the only owner of this object, first removing it from its
   * previous container or, for a root, from its resource's contents, so an object is never owned
   * twice. As EMF without cross-resource containment (`resolveProxies=false`).
   */
  private eBasicMoveInto(container: EObjectImpl, feature: EReference): void {
    const oldContainer = this._eContainer;
    const oldFeature = this._eContainingFeature;
    if (oldContainer === container && oldFeature === feature) return;
    if (oldContainer instanceof EObjectImpl && oldFeature && isReference(oldFeature)) {
      oldContainer.eBasicRemoveValue(oldFeature, this);
      const oldOpposite = oldFeature.getEOpposite();
      if (oldOpposite) this.eBasicRemoveValue(oldOpposite, oldContainer);
    }
    this._eDirectResource?.getContents().remove(this);
    this.eBasicSetContainer(container, feature);
  }

  private eBasicReleaseFrom(container: EObjectImpl, feature: EReference): void {
    if (this._eContainer === container && this._eContainingFeature === feature) {
      this.eBasicSetContainer(undefined, undefined);
    }
  }

  /**
   * @internal Removes this object from its container without adding it anywhere; used when it
   * becomes a root of a resource.
   */
  eBasicDetachFromContainer(): void {
    const oldContainer = this._eContainer;
    const oldFeature = this._eContainingFeature;
    if (oldContainer instanceof EObjectImpl && oldFeature && isReference(oldFeature)) {
      oldContainer.eBasicRemoveValue(oldFeature, this);
      const oldOpposite = oldFeature.getEOpposite();
      if (oldOpposite) this.eBasicRemoveValue(oldOpposite, oldContainer);
    }
    this.eBasicSetContainer(undefined, undefined);
  }

  /**
   * Removes `value` from `feature` and notifies listeners, without containment or opposite side
   * effects: used for the other end of a change whose side effects are already being handled.
   */
  private eBasicRemoveValue(feature: EStructuralFeature, value: EObjectImpl): void {
    if (feature.isMany()) {
      const list = this.eBasicList(feature);
      const position = list.indexOf(value);
      if (list.basicRemove(value)) {
        this.eAddNotification({
          eventType: 'REMOVE',
          notifier: this,
          feature,
          oldValue: value,
          newValue: undefined,
          position,
          wasSet: true,
        });
      }
    } else if (this.eGet(feature) === value) {
      const wasSet = this.eIsSet(feature);
      this.eBasicSetValue(feature, undefined);
      this.eAddNotification({
        eventType: 'SET',
        notifier: this,
        feature,
        oldValue: value,
        newValue: undefined,
        position: undefined,
        wasSet,
      });
    }
  }

  private eBasicList(feature: EStructuralFeature): BasicEList<unknown> {
    const list = this.eGet(feature);
    if (!(list instanceof BasicEList)) {
      throw new Error(`Feature '${feature.getName()}' is many-valued but has no backing BasicEList.`);
    }
    return list;
  }

  eContents(): EList<EObject> {
    const result: EObject[] = [];
    for (const feature of this.eClass().getEAllStructuralFeatures()) {
      if (!isContainmentReference(feature)) continue;
      const value = this.eGet(feature);
      if (feature.isMany()) {
        // One by one: a spread of a large list into push() exceeds the engine's argument limit.
        if (isEListOfEObject(value)) for (const child of value) result.push(child);
      } else if (isEObject(value)) {
        result.push(value);
      }
    }
    return new UnmodifiableEList(result);
  }

  /**
   * A lazy pre-order walk over everything this object contains, as EMF's: the children of an
   * object are read as the walk reaches them (see `ContentsIterator`).
   */
  eAllContents(): TreeIterator<EObject> {
    return new (class extends AbstractTreeIterator<EObject> {
      protected getChildren(object: EObject): ChildIterator<EObject> {
        return new ContentsIterator(object);
      }
    })(this);
  }

  eIsProxy(): boolean {
    return this._eProxy;
  }

  /** @internal Marks this object as a proxy; called by `createProxy()`. */
  eSetProxy(flag: boolean): void {
    this._eProxy = flag;
  }

  fullId(): string {
    const className = this.eClass().getName();
    const idAttribute = this.eClass()
      .getEAllAttributes()
      .find((attr) => attr.isID());
    const id = idAttribute && this.eIsSet(idAttribute) ? this.eGet(idAttribute) : undefined;
    // An ID attribute set to no value gives no ID, as in EMF.
    if (id !== undefined && id !== null) return `${className}_${String(id)}`;
    return `${className}_${(fallbackIdCounter++).toString(36)}`;
  }
}

function isReference(feature: EStructuralFeature): feature is EReference {
  return 'isContainment' in feature;
}

/**
 * The children of an object, across its containment features in feature order, as EMF's
 * `EContentsEList.FeatureIteratorImpl`, which `eAllContents()` walks: a feature's value is read
 * when the iterator reaches it, the size of its list is fixed then, and each child is read one
 * ahead of the one returned. So a child added to the list being walked is not returned, one
 * removed from it after it was read ahead still is, and one added to a later feature is returned.
 */
class ContentsIterator implements ChildIterator<EObject> {
  private readonly features: EReference[];
  private featureIndex = 0;
  private list: EList<EObject> | undefined;
  private listSize = 0;
  private listIndex = 0;
  /** The child read ahead, which {@link next} returns. */
  private prepared: EObject | undefined;
  private exhausted = false;

  constructor(private readonly owner: EObject) {
    this.features = owner.eClass().getEAllContainments().toArray();
  }

  hasNext(): boolean {
    if (this.prepared) return true;
    if (this.exhausted) return false;
    if (this.list && this.listIndex < this.listSize) {
      this.prepared = this.list.get(this.listIndex++);
      return true;
    }
    this.list = undefined;
    while (this.featureIndex < this.features.length) {
      const feature = this.features[this.featureIndex++]!;
      const value = this.owner.eGet(feature);
      if (feature.isMany()) {
        const list = value as EList<EObject>;
        if (list.size() === 0) continue;
        this.list = list;
        this.listSize = list.size();
        this.listIndex = 1;
        this.prepared = list.get(0);
        return true;
      }
      if (isEObject(value)) {
        this.prepared = value;
        return true;
      }
    }
    this.exhausted = true;
    return false;
  }

  next(): EObject {
    if (!this.hasNext()) throw new Error('No more children');
    const result = this.prepared!;
    this.prepared = undefined;
    // Reads the next child ahead, as EMF.
    this.hasNext();
    return result;
  }
}

function isContainmentReference(feature: EStructuralFeature): feature is EReference {
  return isReference(feature) && feature.isContainment();
}

function isEObject(value: unknown): value is EObject {
  return typeof value === 'object' && value !== null && typeof (value as EObject).eClass === 'function';
}

function isEListOfEObject(value: unknown): value is EList<EObject> {
  return (
    typeof value === 'object' && value !== null && typeof (value as EList<EObject>)[Symbol.iterator] === 'function'
  );
}
