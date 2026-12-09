import {
  EClass,
  EcorePackageImpl,
  EList,
  EObject,
  EPackageRegistry,
  EReference,
  EStructuralFeature,
  isEClassifier,
  isEDataType,
  convertToString,
  createFromString,
  Resource,
  URI,
  computeFragment as coreComputeFragment,
  createProxy,
  getProxyURI,
  type EObjectSerializer,
} from '@typemf/core';
import { allStructuralFeaturesOf, computeEmfFragment, nameSegmentAmong, resolveEmfFragment } from './emf-fragment.js';
import { NamespaceCollector } from './namespace-collector.js';
import { escapeAttributeValue, escapeText } from './xml-text.js';
import { parseXmlDocument } from './xml-dom.js';
import { isBlank } from './xml-text.js';

const XMI_NS = 'http://www.omg.org/XMI';
const XSI_NS = 'http://www.w3.org/2001/XMLSchema-instance';

/**
 * Targets real EMF's actual default XMI conventions (verified against
 * documented Java EMF behaviour, not assumed) so files this produces open
 * in real Eclipse-based tooling and vice versa:
 *
 *   - a reference (any cardinality) becomes an XML ATTRIBUTE when its
 *     target is in the SAME document, and a nested <feature href="..."/>
 *     CHILD ELEMENT when the target is in a DIFFERENT document - the
 *     dispatch is by document locality, not by containment or cardinality
 *   - fragments follow EMF's real default grammar: "//@books.2" (single
 *     root, positional), "/" (single root, target is the root itself),
 *     or the bare ID-attribute value when the EClass has one - see
 *     emf-fragment.ts
 *   - polymorphism on a cross-document reference: xsi:type on the href
 *     child element
 *   - polymorphism on a same-document reference: NOTES.md flags this as
 *     a best-effort reconstruction, not independently verified against a
 *     real Eclipse-produced file - see there before relying on it for
 *     interop specifically in the polymorphic + same-document + intra-doc
 *     case
 *
 * v1 scope: single-root documents only (see NOTES.md for the multi-root
 * <xmi:XMI> wrapper form, not yet implemented). Many-valued EAttributes
 * are written as repeated child elements - also flagged in NOTES.md as a
 * judgment call, not verified against EMF's own default for that specific
 * case.
 */
export class XmiSerializer implements EObjectSerializer {
  computeFragment(target: EObject, roots: EObject[]): string {
    return computeEmfFragment(target, roots);
  }

  resolveFragment(fragment: string, roots: EObject[]): EObject | undefined {
    return resolveEmfFragment(fragment, roots);
  }

  async serialize(roots: EObject[], resource: Resource): Promise<Uint8Array> {
    if (roots.length !== 1) {
      throw new Error(
        `XmiSerializer currently only supports exactly one root object (got ${roots.length}) - ` +
          'multi-root documents need the <xmi:XMI> wrapper form, not yet implemented. See NOTES.md.'
      );
    }
    const root = roots[0]!;
    const namespaces = new NamespaceCollector();
    const rootPrefix = namespaces.prefixFor(requirePackage(root.eClass()));
    const parts = writeObjectParts(root, `${rootPrefix}:${root.eClass().getName()}`, roots, resource, namespaces);

    const nsAttrs: Array<[string, string]> = [
      ['xmlns:xmi', XMI_NS],
      ['xmlns:xsi', XSI_NS],
      ...namespaces.entries().map(([prefix, uri]): [string, string] => [`xmlns:${prefix}`, uri]),
    ];
    // xsi:schemaLocation="<nsURI> <path>" for the root's own package, when that package was
    // itself loaded from a real, known file (eResource() - the same call
    // encodeReferenceValue's own "is this local" check relies on) distinct from the document
    // being saved here - a dynamically-loaded .ecore file, the common case this project's own
    // "New Model Instance" dynamic mode produces. Matches the real, standard XMI/XSD convention
    // (confirmed directly against Eclipse's own output for the same scenario) that lets the
    // document be reopened later and point straight back at its own metamodel's real location,
    // without that package needing to be separately, globally registered first. Root's own
    // package only, not every package anything in the document happens to reference -
    // NamespaceCollector itself tracks prefixes and URIs, not the real EPackage objects behind
    // them, and the root's own package is what the real, reported gap was actually about.
    const schemaLocationAttrs: Array<[string, string]> = [];
    const rootPackage = requirePackage(root.eClass());
    const rootPackageResource = rootPackage.eResource();
    if (rootPackageResource && rootPackageResource !== resource) {
      const location = rootPackageResource.getURI().deresolve(resource.getURI()).toString();
      // A subpackage is named by its fragment, as in EMF: "library.ecore#//sub".
      const fragment = rootPackage.eContainer()
        ? `#${computeEmfFragment(rootPackage, rootPackageResource.getContents().toArray())}`
        : '';
      schemaLocationAttrs.push(['xsi:schemaLocation', `${rootPackage.getNsURI()} ${location}${fragment}`]);
    }
    const allAttrs: Array<[string, string]> = [
      ['xmi:version', '2.0'],
      ...nsAttrs,
      ...schemaLocationAttrs,
      ...parts.attributes,
    ];
    const attrStr = allAttrs.map(([k, v]) => ` ${k}="${escapeAttributeValue(v)}"`).join('');
    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      (parts.childrenXml
        ? `<${parts.tagName}${attrStr}>${parts.childrenXml}</${parts.tagName}>`
        : `<${parts.tagName}${attrStr}/>`);

    return new TextEncoder().encode(xml);
  }

  /**
   * Root-element only (not a full-tree walk), all declared xmlns:* values (not filtered to ones
   * some xsi:type actually uses) - the simpler of the two real tradeoffs this method has for XMI,
   * chosen deliberately: this project's own writer always declares every namespace a document
   * needs on the root element (see NamespaceCollector/the ['xmlns:xmi', ...] block above), so this
   * is exactly correct for anything this project produces. A third-party or hand-edited XMI file
   * that declares a namespace deeper in the tree (legal XML, just non-standard practice for this
   * kind of document) would have that namespace missed here - an accepted, documented limitation,
   * not an oversight.
   */
  async peekReferencedNsURIs(content: Uint8Array): Promise<string[]> {
    const text = new TextDecoder().decode(content);
    if (isBlank(text)) return [];
    const doc = await parseXmlDocument(text);
    const root = doc.documentElement;
    if (!root) return [];

    const nsURIs: string[] = [];
    for (const attr of Array.from(root.attributes)) {
      if (!attr.name.startsWith('xmlns:')) continue;
      if (attr.value === XMI_NS || attr.value === XSI_NS) continue;
      nsURIs.push(attr.value);
    }
    return nsURIs;
  }

  async deserialize(content: Uint8Array, resource: Resource): Promise<EObject[]> {
    const text = new TextDecoder().decode(content);
    // An empty file, as VS Code's "New File" creates it, is a document without roots.
    if (isBlank(text)) return [];
    const doc = await parseXmlDocument(text);
    const root = doc.documentElement;
    if (!root) {
      throw new Error(`'${resource.getURI().toString()}' has no document element - not a valid XML document.`);
    }

    const packageRegistry = resource.getResourceSet()?.getPackageRegistry();
    if (!packageRegistry) {
      throw new Error(
        `Cannot deserialize '${resource.getURI().toString()}': its Resource has no ResourceSet, which is ` +
          'needed to look up EPackages by namespace URI.'
      );
    }

    const ctx: DeserializeContext = {
      packageRegistry,
      resourceURI: resource.getURI(),
      resource,
      sameDocumentProxies: [],
    };
    const elementToObj = new Map<Element, EObject>();

    // Pass 1: construct every object in the document (via its own
    // containment structure - classifiers, features, operations,
    // parameters, annotations, ... - recursively) and set only its
    // "name" (when its EClass has one), wiring each into its parent's
    // containment feature immediately. This establishes the complete
    // object graph and its full name/position-addressable structure
    // before anything tries to resolve a same-document reference.
    //
    // Pass 2 (completeObject, below) then re-walks the same tree - using
    // elementToObj to find the shell pass 1 already built for each
    // element, rather than constructing a new one - and fills in every
    // remaining attribute and reference.
    //
    // Necessary because real, externally-authored .ecore files contain
    // genuine FORWARD same-document references - e.g. real Ecore.ecore's
    // own "EAttribute" (declared first) has eSuperTypes="#//EStructuralFeature"
    // (declared much later) - and resolving references inline, during
    // the same single pass that constructs objects, fails outright for
    // any such forward reference: the target simply doesn't exist yet.
    // Confirmed directly against the real file, not assumed - see
    // NOTES.md. A prior version deferred only same-document REFERENCES
    // via a pendingRefs callback queue, resolved once after the (single)
    // construction pass finished - but that doesn't help here, since the
    // reference target's shell doesn't exist during pass 1 at all in
    // that design; pass 1 here exists specifically to guarantee it does.
    const rootEClass = resolveElementEClass(root, packageRegistry);
    const rootObj = constructShell(root, rootEClass, ctx, elementToObj);
    const roots = [rootObj];

    completeObject(root, rootObj, ctx, elementToObj, roots);
    resolveSameDocumentProxies(ctx, roots);

    return roots;
  }
}

// ---------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------

interface ElementParts {
  tagName: string;
  attributes: Array<[string, string]>;
  childrenXml: string;
}

function writeObjectParts(
  obj: EObject,
  tagName: string,
  roots: EObject[],
  sourceResource: Resource,
  namespaces: NamespaceCollector
): ElementParts {
  const attributes: Array<[string, string]> = [];
  let childrenXml = '';

  for (const feature of obj.eClass().getEAllStructuralFeatures()) {
    // A derived/transient feature (e.g. EClass.eAllGenericSuperTypes, EAttribute.eAttributeType)
    // is, by definition, recomputed from other, real data - never independently persisted, real
    // EMF's own convention too. A real, confirmed bug found via direct reproduction against
    // Ecore.ecore itself (not specific to any one file): without this check, a derived reference
    // feature could get serialized as if it were real, stored data, and since its value may not
    // even be part of this document's own containment tree at all (e.g. a synthesized fallback
    // like EJavaObject), computeFragment/encodeReferenceValue would then fail outright, unable to
    // address something that was never meant to be written out in the first place.
    if (feature.isDerived() || feature.isTransient()) continue;
    if (hasUnserializableType(feature)) continue;
    if (!obj.eIsSet(feature)) continue;

    if (!isReferenceFeature(feature)) {
      if (feature.isMany()) {
        for (const value of obj.eGet(feature) as Iterable<unknown>) {
          childrenXml += `<${feature.getName()}>${escapeText(encodeAttributeValue(value, feature))}</${feature.getName()}>`;
        }
      } else {
        // A feature that is set but holds no value (EMF's NIL) is not written, as EMF's
        // XMLSaveImpl.saveDataTypeSingle; it loads back as its default.
        const value = obj.eGet(feature);
        if (value === undefined || value === null) continue;
        attributes.push([feature.getName() as string, encodeAttributeValue(value, feature)]);
      }
      continue;
    }

    const refFeature = feature as EReference;
    const values = refFeature.isMany() ? [...(obj.eGet(feature) as Iterable<EObject>)] : [obj.eGet(feature) as EObject];

    if (refFeature.isContainment()) {
      for (const child of values) {
        const childTag = childElementTag(child, refFeature, namespaces);
        const childParts = writeObjectParts(child, feature.getName() as string, roots, sourceResource, namespaces);
        const attrs = childTag.xsiType
          ? [['xsi:type', childTag.xsiType], ...childParts.attributes]
          : childParts.attributes;
        childrenXml += renderElement({
          tagName: childParts.tagName,
          attributes: attrs as Array<[string, string]>,
          childrenXml: childParts.childrenXml,
        });
      }
      continue;
    }

    // Non-containment. An .ecore file writes every reference as an attribute, as EMF's Ecore
    // resource does with OPTION_USE_ENCODED_ATTRIBUTE_STYLE; other files write a same-document
    // reference as an attribute and one into another document as href child elements.
    const encoded = values.map((v) => encodeReferenceValue(v, refFeature, roots, sourceResource, namespaces));
    const encodedStyle = sourceResource.getURI().getFileExtension() === 'ecore';
    // An attribute token without "#" would read as a same-document IDREF: such a reference (a
    // proxy without a fragment) is written as an href child instead.
    if (encodedStyle && encoded.every((e) => !e.crossDocument || e.value.includes('#'))) {
      attributes.push([feature.getName() as string, encoded.map((e) => encodedToken(e, refFeature)).join(' ')]);
    } else if (encoded.some((e) => e.crossDocument)) {
      // Every value as an href child, as EMF writes such a list; one in this document as "#fragment".
      for (const e of encoded) {
        const attrs: Array<[string, string]> = [['href', e.crossDocument ? e.value : `#${e.value}`]];
        if (e.xsiType) attrs.unshift(['xsi:type', e.xsiType]);
        childrenXml += renderElement({ tagName: feature.getName() as string, attributes: attrs, childrenXml: '' });
      }
    } else {
      // An IDREF, as EMF writes it (readers="/"), with no type, since the target is in this
      // document. A fragment with ":" or "#" gets a "#" in front: bare, EMF and this loader would
      // read "pkg::A" as a type name and "B#1" as a reference into another document.
      attributes.push([
        feature.getName() as string,
        encoded.map((e) => (/[:#]/.test(e.value) ? `#${e.value}` : e.value)).join(' '),
      ]);
    }
  }

  return { tagName, attributes, childrenXml };
}

/**
 * A reference as a token of EMF's encoded attribute style (`XMLSaveImpl.saveEObjectSingle` and
 * `saveEObjectMany`): `#fragment` in this document; the URI of one in another document, after the
 * name of its class when that differs from the feature's type and the type is abstract or a type
 * parameter (`eType="ecore:EClass b.ecore#//B"`, but `eSuperTypes="b.ecore#//B"`, and
 * `eType="#//C"` for a proxy into this document).
 */
function encodedToken(e: EncodedReference, feature: EReference): string {
  if (!e.crossDocument) return `#${e.value}`;
  const declared = feature.getEType() as EClass | undefined;
  const typed = !!declared?.isAbstract() || !!feature.getEGenericType()?.getETypeParameter();
  // A proxy into this document deresolves to "#fragment", which EMF writes without a type.
  return e.xsiType && typed && !e.value.startsWith('#') ? `${e.xsiType} ${e.value}` : e.value;
}

function renderElement(parts: ElementParts): string {
  const attrStr = parts.attributes.map(([k, v]) => ` ${k}="${escapeAttributeValue(v)}"`).join('');
  return parts.childrenXml
    ? `<${parts.tagName}${attrStr}>${parts.childrenXml}</${parts.tagName}>`
    : `<${parts.tagName}${attrStr}/>`;
}

function childElementTag(child: EObject, feature: EReference, namespaces: NamespaceCollector): { xsiType?: string } {
  const declared = feature.getEType() as EClass | undefined;
  const actual = child.eClass();
  if (declared === actual) return {};
  const prefix = namespaces.prefixFor(requirePackage(actual));
  return { xsiType: `${prefix}:${actual.getName()}` };
}

interface EncodedReference {
  value: string;
  crossDocument: boolean;
  xsiType?: string;
}

function encodeReferenceValue(
  target: EObject,
  feature: EReference,
  roots: EObject[],
  sourceResource: Resource,
  namespaces: NamespaceCollector
): EncodedReference {
  const declared = feature.getEType() as EClass | undefined;

  if (target.eIsProxy()) {
    const actual = target.eClass();
    const xsiType =
      declared !== actual ? `${namespaces.prefixFor(requirePackage(actual))}:${actual.getName()}` : undefined;
    const proxyURI = getProxyURI(target);
    if (!proxyURI) {
      throw new Error(`eIsProxy() is true but no proxy URI is on record for this ${actual.getName()}.`);
    }
    return { value: proxyURI.deresolve(sourceResource.getURI()).toString(), crossDocument: true, xsiType };
  }

  const targetResource = target.eResource();
  const actual = target.eClass();
  const xsiType =
    declared !== actual ? `${namespaces.prefixFor(requirePackage(actual))}:${actual.getName()}` : undefined;

  // Genuine reachability from THIS document's own roots, not merely "has no resource of its own"
  // - a real, confirmed bug found via direct reproduction against Ecore.ecore itself: the old
  // check (`!targetResource || ...`) treated "not attached to any resource" as automatically
  // local, which is wrong for something like EcorePackage's own EJavaObject - a real, stable,
  // well-known classifier, always available, but never loaded via any real Resource.load() (it's
  // part of the self-hosted, in-memory EcorePackageImpl.eINSTANCE), so eResource() correctly
  // (if misleadingly, for this purpose) returns undefined for it. Walking eContainer() against
  // `roots` directly, rather than trusting resource identity, is what actually decides this.
  if (isReachableFromRoots(target, roots)) {
    return { value: fragmentForTarget(target, targetResource, roots), crossDocument: false, xsiType };
  }

  // Not reachable from this document at all - but if it's part of Ecore's own, always-available
  // metamodel, it's addressed the same way real EMF addresses it: a cross-document reference
  // into Ecore's own real nsURI, with a name-based (not positional) fragment, since Ecore's own
  // classifiers/features are referenced by name in every real .ecore file, never by index.
  const ecoreOwnPath = ecoreOwnFragmentPath(target);
  if (ecoreOwnPath !== undefined) {
    return { value: `${EcorePackageImpl.eINSTANCE.getNsURI()}#${ecoreOwnPath}`, crossDocument: true, xsiType };
  }

  if (targetResource) {
    const targetDocumentURI = targetResource.getURI().deresolve(sourceResource.getURI());
    return {
      value: `${targetDocumentURI.toString()}#${fragmentForTarget(target, targetResource, roots)}`,
      crossDocument: true,
      xsiType,
    };
  }

  // Genuinely unreachable, not part of Ecore's own metamodel, and not attached to any other real
  // resource either - a real, separate problem (e.g. an object created but never actually
  // attached anywhere), kept as a clear, thrown error rather than silently papered over.
  throw new Error(
    `Cannot encode a reference to an object of class '${actual.getName()}': it has no resource of its own, is not part of Ecore's own metamodel, and is not reachable from this document's own roots via containment.`
  );
}

/** Whether `target`'s own eContainer() chain reaches one of `roots` - the real, governing
 *  question "same-document fragment" needs answered, not resource identity. */
function isReachableFromRoots(target: EObject, roots: EObject[]): boolean {
  let current: EObject | undefined = target;
  while (current) {
    if (roots.includes(current)) return true;
    current = current.eContainer();
  }
  return false;
}

/**
 * The real EMF-style name-based path to `target` within Ecore's own, always-available metamodel
 * (e.g. "//EJavaObject", "//EAttribute/eAttributeType") - undefined if target isn't part of it at
 * all.
 *
 * Deliberately type-aware (checking getEPackage()/getEContainingClass(), not eContainer()) - a
 * real, confirmed gap found via direct reproduction: eContainer() is never actually wired up for
 * bootstrap-constructed Ecore objects at all (confirmed directly: EJavaObject.eContainer() is
 * undefined, not EcorePackageImpl.eINSTANCE, even though EJavaObject.getEPackage() correctly
 * returns it) - eBootstrapList()'s whole point is constructing the self-hosted metamodel without
 * the normal containment-wiring overhead eDidAdd() would otherwise do, so walking eContainer() to
 * discover "is this Ecore's own" can never work for it. getEPackage() (on a classifier) and
 * getEContainingClass() (on a feature/operation) are explicitly-set fields instead, set directly
 * during bootstrap regardless of containment wiring - the same reason a much earlier gap in this
 * project ("EClassifier.getEPackage() returns undefined after loading") had to be fixed by
 * setting that field directly rather than deriving it from eContainer().
 */
function ecoreOwnFragmentPath(target: EObject): string | undefined {
  const ecore = EcorePackageImpl.eINSTANCE;

  if (isEClassifier(target)) {
    return target.getEPackage() === ecore ? `//${target.getName() ?? ''}` : undefined;
  }

  const containingClass = hasContainingClass(target) ? target.getEContainingClass() : undefined;
  if (containingClass && containingClass.getEPackage() === ecore) {
    const segment = nameSegmentAmong(target, containingClass.eContents());
    return segment === undefined ? undefined : `//${containingClass.getName() ?? ''}/${segment}`;
  }
  return undefined;
}

function hasContainingClass(obj: EObject): obj is EObject & { getEContainingClass(): EClass | undefined } {
  return typeof (obj as { getEContainingClass?: unknown }).getEContainingClass === 'function';
}

/**
 * Defers to whichever resource actually owns `target` for how its
 * fragment should be written - the same dispatch @typemf/json's writer
 * uses, deliberately not shared code between the two packages. The
 * fallback when the owning resource's serializer doesn't override
 * computeFragment() is @typemf/core's own DEFAULT grammar, not this
 * package's EMF grammar - a plain (non-overriding) target format, like
 * @typemf/json, means "I use core's default", so writing anything else
 * there would produce a fragment its own reader can't resolve. XMI's own
 * grammar is used only as the fallback for the (unusual) case where
 * `target` isn't attached to any resource at all yet.
 */
function fragmentForTarget(target: EObject, owningResource: Resource | undefined, fallbackRoots: EObject[]): string {
  if (!owningResource) return computeEmfFragment(target, fallbackRoots);
  const roots = owningResource.getContents().toArray();
  const serializer = owningResource.getSerializer();
  return serializer.computeFragment ? serializer.computeFragment(target, roots) : coreComputeFragment(target, roots);
}

function isReferenceFeature(feature: EStructuralFeature): feature is EReference {
  return 'isContainment' in feature;
}

/**
 * Whether `feature` is an attribute of a data type that is not serializable. EMF treats such an
 * attribute as transient and does not save it (`XMLSaveImpl.Lookup.featureKind`), except one of
 * Ecore's `EFeatureMapEntry`, which it saves as a feature map.
 */
function hasUnserializableType(feature: EStructuralFeature): boolean {
  if (isReferenceFeature(feature)) return false;
  const eType = feature.getEType();
  return isEDataType(eType) && !eType.isSerializable() && eType !== EcorePackageImpl.eINSTANCE.getEFeatureMapEntry();
}

function requirePackage(eClass: EClass) {
  const pkg = eClass.getEPackage();
  if (!pkg) throw new Error(`EClass '${eClass.getName()}' has no owning EPackage - cannot serialize instances of it.`);
  return pkg;
}

/** The XML text of an attribute value, converted with the factory of the attribute's data type. */
function encodeAttributeValue(value: unknown, feature: EStructuralFeature): string {
  const eType = feature.getEType();
  const text = eType && isEDataType(eType) ? convertToString(eType, value) : undefined;
  return text ?? String(value);
}

// ---------------------------------------------------------------------
// Deserialization
// ---------------------------------------------------------------------

interface DeserializeContext {
  packageRegistry: EPackageRegistry;
  /** The document being read - anchors a relative href (EMF's default form between files in the
   *  same workspace) to an absolute URI before it becomes a proxy. */
  resourceURI: URI;
  /** Where to record a problem instead of throwing and aborting the whole load: an
   *  unknown attribute/element is a warning (data loss on the next save); an unresolved
   *  same-document reference is an error (the feature is left unset, the rest of the document
   *  still loads). */
  resource: Resource;
  /** The proxies read into the document itself, for resolveSameDocumentProxies. */
  sameDocumentProxies: SameDocumentProxy[];
}

/** A proxy into the document being read (`href="#//@books.0"`), and where it was put. */
interface SameDocumentProxy {
  holder: EObject;
  feature: EReference;
  proxy: EObject;
}

function resolveElementEClass(element: Element, packageRegistry: EPackageRegistry): EClass {
  const xsiType = element.getAttributeNS(XSI_NS, 'type');
  if (xsiType) {
    return resolvePrefixedName(xsiType, element, packageRegistry);
  }
  const nsURI = element.namespaceURI;
  if (!nsURI) {
    throw new Error(`Element <${element.tagName}> has no namespace - cannot determine its EPackage.`);
  }
  const pkg = packageRegistry.getPackage(nsURI);
  if (!pkg) {
    throw new Error(`No EPackage registered for namespace '${nsURI}' (element <${element.tagName}>).`);
  }
  const classifier = pkg.getEClassifier(element.localName);
  if (!classifier) {
    throw new Error(`Package '${nsURI}' has no classifier named '${element.localName}'.`);
  }
  return classifier as EClass;
}

/**
 * A containment child element's EClass, WITHOUT requiring that element to
 * have a namespace of its own. Feature-name-tagged elements (<books>,
 * <cover>, ...) are matched against the parent EClass's structural
 * features by plain local-name string comparison, not namespace lookup -
 * that's how real EMF resolves them too (only classifier-identifying
 * elements/attributes - the document root, an xsi:type value - are ever
 * namespace-qualified). The declared feature type is correct in the
 * overwhelmingly common (non-polymorphic) case; xsi:type on the child
 * element, when present, overrides it - and xsi:type's own value CAN
 * still be resolved via the child element's in-scope namespace bindings
 * even though the element itself has no namespace, since prefix lookup
 * walks the ancestor chain regardless.
 */
function resolveContainmentChildEClass(element: Element, declared: EClass, packageRegistry: EPackageRegistry): EClass {
  const xsiType = element.getAttributeNS(XSI_NS, 'type');
  if (xsiType) return resolvePrefixedName(xsiType, element, packageRegistry);
  return declared;
}

/** Resolves a "prefix:Name" token (from xsi:type or a same-document typed-reference token) via the element's own in-scope namespace bindings. */
function resolvePrefixedName(token: string, contextElement: Element, packageRegistry: EPackageRegistry): EClass {
  const [prefix, name] = token.includes(':') ? token.split(':') : [undefined, token];
  const nsURI = prefix ? contextElement.lookupNamespaceURI(prefix) : contextElement.namespaceURI;
  if (!nsURI) {
    throw new Error(`Could not resolve namespace prefix '${prefix ?? '<default>'}' for type token '${token}'.`);
  }
  const pkg = packageRegistry.getPackage(nsURI);
  if (!pkg) {
    throw new Error(`No EPackage registered for namespace '${nsURI}' (type token '${token}').`);
  }
  const classifier = pkg.getEClassifier(name!);
  if (!classifier) {
    throw new Error(`Package '${nsURI}' has no classifier named '${name}'.`);
  }
  return classifier as EClass;
}

/**
 * Pass 1. Constructs an object for `element`, sets only its "name"
 * feature (when its EClass has one and the element has a "name" XML
 * attribute), records it in `elementToObj` for pass 2 to find again, and
 * recurses into every CONTAINMENT child - wiring each into this object's
 * containment feature immediately, so the full tree (not just this one
 * object) is name/position-navigable by the time pass 1 as a whole
 * finishes. Deliberately does not touch any other attribute or
 * non-containment reference - completeObject does that, in pass 2, once
 * every object in the document is guaranteed to already exist.
 *
 * Only "name" specifically, not a general "ID attribute" lookup
 * (EClass.getEIDAttribute(), which requires isID()) - confirmed by
 * reading resolveEmfFragment's own name-based path (walkNamedSegments /
 * findNamedChild in emf-fragment.ts): it matches by literally looking up
 * a feature named "name" and comparing its value, regardless of whether
 * that feature happens to be marked isID() - real Ecore.ecore's own
 * ENamedElement.name is not marked iD="true" at all, yet "#//EClassName"
 * fragments throughout the file depend on exactly this lookup succeeding.
 */
function constructShell(
  element: Element,
  eClass: EClass,
  ctx: DeserializeContext,
  elementToObj: Map<Element, EObject>
): EObject {
  const obj = eClass.getEPackage()?.getEFactoryInstance()?.create(eClass);
  if (!obj) throw new Error('Could not create object');
  elementToObj.set(element, obj);

  // Two different fragment-resolution paths need two different early
  // fields set, confirmed by actually running the existing test suite
  // against this, not assumed:
  //  - real Ecore.ecore's own "#//ClassName" fragments resolve via
  //    walkNamedSegments/findNamedChild (emf-fragment.ts), which matches
  //    literally on a feature named "name" - regardless of isID().
  //  - an arbitrary user metamodel's bare-token ID fragments (e.g.
  //    "Dune") resolve via findByIdValueIn, which matches on whichever
  //    attribute IS marked isID() - which need not be named "name" at
  //    all (the sample metamodel's own ID attribute is "title").
  // Both need to already hold their real value before any reference to
  // this object is resolved, so pass 1 sets both here, whichever exist.
  const nameFeature = allStructuralFeaturesOf(eClass)
    .filter((f) => f.getName() === 'name')
    .at(0);
  if (nameFeature) {
    const nameAttrValue = element.getAttribute('name');
    const decoded = nameAttrValue === null ? undefined : decodeAttributeValue(nameAttrValue, nameFeature, element, ctx);
    if (decoded) obj.eSet(nameFeature, decoded.value);
  }
  const idFeature = eClass.getEIDAttribute();
  const idFeatureName = idFeature?.getName();
  if (idFeature && idFeatureName && idFeature !== nameFeature) {
    const idAttrValue = element.getAttribute(idFeatureName);
    const decoded = idAttrValue === null ? undefined : decodeAttributeValue(idAttrValue, idFeature, element, ctx);
    if (decoded) obj.eSet(idFeature, decoded.value);
  }

  for (let i = 0; i < element.childNodes.length; i++) {
    const node = element.childNodes.item(i);
    if (!node || node.nodeType !== 1 /* ELEMENT_NODE */) continue;
    const child = node as unknown as Element;

    const feature = allStructuralFeaturesOf(eClass)
      .filter((feature) => feature.getName() === child.localName)
      .at(0);
    if (!feature || !isReferenceFeature(feature)) continue; // many-valued attribute or unrecognized: completeObject's job
    const refFeature = feature as EReference;
    if (!refFeature.isContainment()) continue; // cross-document href reference: completeObject's job

    const declaredEClass = refFeature.getEType() as EClass;
    const childEClass = resolveContainmentChildEClass(child, declaredEClass, ctx.packageRegistry);
    const childObj = constructShell(child, childEClass, ctx, elementToObj);
    if (feature.isMany()) {
      const list = obj.eGet(feature) as { add(v: EObject): void };
      list.add(childObj);
    } else {
      obj.eSet(feature, childObj);
    }
  }

  return obj;
}

/**
 * Pass 2. Fills in every attribute and reference `constructShell` (pass
 * 1) deliberately left untouched, for the object it already built for
 * `element` (looked up via `elementToObj`, or `obj` directly for the
 * element currently being completed - never constructs anything new).
 * Same-document references now resolve unconditionally inline: by the
 * time this pass runs at all, pass 1 has already finished for the WHOLE
 * document, so every possible reference target - forward or backward -
 * already exists and is already wired into the containment tree.
 */
function completeObject(
  element: Element,
  obj: EObject,
  ctx: DeserializeContext,
  elementToObj: Map<Element, EObject>,
  roots: EObject[]
): void {
  const eClass = obj.eClass();
  // How many values of each many-valued reference have been placed (see addLoadedReference).
  const placed = new Map<EReference, number>();
  const addReference = (feature: EReference, value: EObject): void => {
    const count = placed.get(feature) ?? 0;
    if (addLoadedReference(obj.eGet(feature) as EList<EObject>, feature, value, count)) {
      placed.set(feature, count + 1);
    }
  };

  for (let i = 0; i < element.attributes.length; i++) {
    const attr = element.attributes.item(i)!;
    if (attr.namespaceURI === XMI_NS || attr.namespaceURI === XSI_NS) continue;
    if (attr.name.startsWith('xmlns')) continue;

    const feature = allStructuralFeaturesOf(eClass)
      .filter((feature) => feature.getName() === attr.localName)
      .at(0);
    if (!feature) {
      ctx.resource.getWarnings().push({
        message: `Unknown attribute '${attr.localName}' on <${element.tagName}> - '${eClass.getName()}' has no such feature. It will be lost if this document is saved again.`,
      });
      continue;
    }

    if (!isReferenceFeature(feature)) {
      if (feature.isMany()) {
        // Many-valued attributes are written as child elements (see the
        // class doc comment) - an attribute-form value here would be an
        // externally-authored file using a different convention; not
        // supported in v1.
        continue;
      }
      const decoded = decodeAttributeValue(attr.value, feature, element, ctx);
      if (decoded) obj.eSet(feature, decoded.value);
      continue;
    }

    // Reference(s) written as an attribute regardless of cardinality - same-document fragments
    // (most attribute-form references) resolved immediately, since every possible same-document
    // target already exists by this point; a same-attribute cross-document reference to another
    // document entirely (see decodeAttributeFormReference's own reasoning) constructed as a proxy
    // instead, exactly like the href-child-element case just below.
    const refFeature = feature as EReference;
    const resolved = decodeAttributeFormReference(attr.value, refFeature, element, roots, ctx);
    if (refFeature.isMany()) {
      for (const r of resolved) noteSameDocumentProxy(ctx, obj, refFeature, r);
      for (const r of resolved) addReference(refFeature, r);
    } else {
      // Of several tokens the last wins, as EMF's XMLHandler.setValueFromId, which sets each in
      // turn. (EMF defers a forward token to the end of the document, so for a forward token
      // followed by a backward one it keeps the forward one; TypeMF keeps the last.)
      const last = resolved.at(-1);
      if (last !== undefined) {
        noteSameDocumentProxy(ctx, obj, refFeature, last);
        if (!holdsTargetOf(obj, refFeature, last, ctx, roots)) obj.eSet(refFeature, last);
      }
    }
  }

  for (let i = 0; i < element.childNodes.length; i++) {
    const node = element.childNodes.item(i);
    if (!node || node.nodeType !== 1 /* ELEMENT_NODE */) continue;
    const child = node as unknown as Element;

    const feature = allStructuralFeaturesOf(eClass)
      .filter((feature) => feature.getName() === child.localName)
      .at(0);
    if (!feature) {
      ctx.resource.getWarnings().push({
        message: `Unknown element <${child.tagName}> under <${element.tagName}> - '${eClass.getName()}' has no such feature. It will be lost if this document is saved again.`,
      });
      continue;
    }

    if (!isReferenceFeature(feature)) {
      // Many-valued attribute, written as a repeated child element.
      const decoded = decodeAttributeValue(child.textContent ?? '', feature, child, ctx);
      if (!decoded) continue;
      if (feature.isMany()) {
        // addUnique: a duplicate in a unique attribute is kept, as EMF loads it.
        const list = obj.eGet(feature) as { addUnique(v: unknown): void };
        list.addUnique(decoded.value);
      } else {
        obj.eSet(feature, decoded.value);
      }
      continue;
    }

    const refFeature = feature as EReference;
    if (refFeature.isContainment()) {
      // Already constructed and wired onto obj by pass 1 - just recurse
      // to fill in ITS attributes/references too.
      const childObj = elementToObj.get(child);
      if (!childObj) {
        throw new Error(
          `Internal error: no shell was constructed for <${child.tagName}> during pass 1 - ` +
            'constructShell and completeObject have diverged on which children count as containment.'
        );
      }
      // An attribute may have removed the child since pass 1, as `eType` does with the `eGenericType`
      // of an .ecore file that has both. EMF reads attributes first, so the child wins.
      const owner = childObj.eContainer();
      if (!feature.isMany() && obj.eGet(feature) !== childObj && (!owner || owner === obj)) {
        obj.eSet(feature, childObj);
      }
      completeObject(child, childObj, ctx, elementToObj, roots);
      continue;
    }

    // Cross-document reference, written as a <feature href="..."/> child element.
    // An empty href, as Eclipse writes a reference to the document itself, is the document.
    const href = child.getAttribute('href');
    if (href === null) {
      throw new Error(`<${child.tagName}> under <${element.tagName}> is a non-containment reference but has no href.`);
    }
    const xsiType = child.getAttributeNS(XSI_NS, 'type');
    const declared = refFeature.getEType() as EClass;
    const proxyEClass = xsiType ? resolvePrefixedName(xsiType, child, ctx.packageRegistry) : declared;
    const proxy = createProxy(proxyEClass, URI.parse(href).resolve(ctx.resourceURI));
    noteSameDocumentProxy(ctx, obj, refFeature, proxy);
    if (feature.isMany()) {
      addReference(refFeature, proxy);
    } else if (!holdsTargetOf(obj, refFeature, proxy, ctx, roots)) {
      obj.eSet(feature, proxy);
    }
  }
}

/**
 * A reference written as an XML attribute, read token by token as EMF's
 * `XMLHandler.setValueFromId` reads it:
 * - a token with "#" after its first character is a reference into another document (a proxy,
 *   e.g. "other.xmi#Dune" or "http://www.eclipse.org/emf/2002/Ecore#//EString"), of the class the
 *   token before names, if any ("ecore:EDataType http://…#//EString", EMF's encoded attribute
 *   style), otherwise of the feature's type;
 * - a token with ":" and no "#" names that class ("ecore:EClass");
 * - any other token is an object of this document, by its ID or position, with or without a
 *   leading "#" ("//@books.0", "#//EString", "Dune"), resolved at once, since every object of the
 *   document exists by this point.
 * A type name that cannot be resolved, or that no reference follows, and a fragment that matches
 * nothing or an object of the wrong class, are recorded as errors; the value is left out and the rest
 * of the document still loads, as in EMF (`UnresolvedReferenceException`, `IllegalValueException`).
 */
function decodeAttributeFormReference(
  rawValue: string,
  feature: EReference,
  contextElement: Element,
  roots: EObject[],
  ctx: DeserializeContext
): EObject[] {
  const result: EObject[] = [];
  const error = (message: string) => ctx.resource.getErrors().push({ message });
  let typeToken: string | undefined;
  for (const token of rawValue.split(/\s+/).filter((t) => t.length > 0)) {
    const hashIndex = token.indexOf('#');
    if (hashIndex === -1 && token.includes(':')) {
      if (typeToken) error(unusedTypeTokenMessage(typeToken, feature));
      typeToken = token;
      continue;
    }
    if (hashIndex > 0) {
      let proxyEClass = feature.getEType() as EClass;
      if (typeToken) {
        try {
          proxyEClass = resolvePrefixedName(typeToken, contextElement, ctx.packageRegistry);
        } catch (e) {
          error(`Reference '${token}' on feature '${feature.getName()}' left out: ${(e as Error).message}`);
          typeToken = undefined;
          continue;
        }
      }
      result.push(createProxy(proxyEClass, URI.parse(token).resolve(ctx.resourceURI)));
      typeToken = undefined;
      continue;
    }

    // An object of this document: the type before it, if any, is not needed.
    typeToken = undefined;
    const resolved = resolveEmfFragment(hashIndex === 0 ? token.slice(1) : token, roots);
    if (!resolved) {
      error(
        `Unresolved same-document reference '${token}' on feature '${feature.getName()}': no object matches this fragment in this document.`
      );
      continue;
    }
    const type = feature.getEType();
    if (type && !type.eIsProxy() && !type.isInstance(resolved)) {
      error(
        `Reference '${token}' on feature '${feature.getName()}' left out: it leads to an object of the class ${resolved.eClass().getName()}, not ${type.getName()}.`
      );
      continue;
    }
    result.push(resolved);
  }
  if (typeToken) error(unusedTypeTokenMessage(typeToken, feature));
  return result;
}

function unusedTypeTokenMessage(typeToken: string, feature: EReference): string {
  return `'${typeToken}' on feature '${feature.getName()}' left out: a token with ':' and no '#' names a type, and no reference follows it.`;
}

/**
 * The attribute value `text` stands for, converted with the factory of the attribute's data type -
 * or `undefined`, after recording an error on the resource, if `text` is not a valid value.
 */
function decodeAttributeValue(
  text: string,
  feature: EStructuralFeature,
  element: Element,
  ctx: DeserializeContext
): { value: unknown } | undefined {
  const eType = feature.getEType();
  if (!eType || !isEDataType(eType)) return { value: text };
  try {
    return { value: createFromString(eType, text) };
  } catch (err) {
    ctx.resource.getErrors().push({
      message: `Invalid value for '${feature.getName()}' on <${element.tagName}>: ${(err as Error).message}`,
    });
    return undefined;
  }
}

/**
 * Whether the single-valued `feature` of `holder` already holds the object that `value`, a proxy
 * into the document being read, stands for, in a reference with an opposite: the other end,
 * written as an IDREF (`<writers books="b0 b1"/>`), set it before the href
 * (`<books id="b0"><author href="#//@writers.0"/></books>`). Setting the proxy would take the
 * holder out of the other end's list and resolveSameDocumentProxies would put it back at the
 * end, so the list would lose the document's order. EMF keeps the holder in its place and adds it
 * once more at the end; TypeMF keeps each element of such a list once.
 */
function holdsTargetOf(
  holder: EObject,
  feature: EReference,
  value: EObject,
  ctx: DeserializeContext,
  roots: EObject[]
): boolean {
  const current = holder.eGet(feature) as EObject | undefined;
  if (!current || !feature.getEOpposite()) return false;
  const uri = getProxyURI(value);
  if (!uri?.trimFragment().equals(ctx.resourceURI.trimFragment())) return false;
  return resolveEmfFragment(uri.getFragment() ?? '', roots) === current;
}

/** Remembers `value` if it is a proxy into the document being read (EMF's `handleProxy`). */
function noteSameDocumentProxy(ctx: DeserializeContext, holder: EObject, feature: EReference, value: EObject): void {
  if (getProxyURI(value)?.trimFragment().equals(ctx.resourceURI.trimFragment())) {
    ctx.sameDocumentProxies.push({ holder, feature, proxy: value });
  }
}

/**
 * Replaces each proxy into the document itself, in a reference with an opposite, by its target,
 * as EMF's `XMLHandler.handleForwardReferences` does at the end of the document. Eclipse writes
 * such a reference as an `href` when the list also holds objects of other files, and the other
 * end, written as an IDREF (`readers="/"`), has already added the target: the target is moved to
 * the proxy's place and the proxy removed. Otherwise the proxy is replaced at its place, at both
 * ends, also when the opposite is transient. Without an opposite the proxy stays, as in EMF.
 */
function resolveSameDocumentProxies(ctx: DeserializeContext, roots: EObject[]): void {
  for (const { holder, feature, proxy } of ctx.sameDocumentProxies) {
    const opposite = feature.getEOpposite();
    if (!opposite || !feature.isChangeable()) continue;
    const target = resolveEmfFragment(getProxyURI(proxy)!.getFragment() ?? '', roots);
    if (!target) continue;
    if (!feature.getEType()!.isInstance(target)) {
      ctx.resource.getErrors().push({
        message: `The reference '${getProxyURI(proxy)!.toString()}' on feature '${feature.getName()}' names an object of the wrong type.`,
      });
      continue;
    }
    if (!feature.isMany()) {
      if (holder.eGet(feature) === proxy) holder.eSet(feature, target);
      continue;
    }
    const list = holder.eGet(feature) as EList<EObject>;
    const proxyIndex = list.indexOf(proxy);
    if (proxyIndex === -1) continue;
    const targetIndex = list.indexOf(target);
    if (targetIndex === -1) {
      list.set(proxyIndex, target);
    } else {
      list.move(targetIndex, proxyIndex);
      list.remove(proxy);
    }
  }
}

/**
 * Adds a reference read from the document to `list` as the next of the `placed` values already
 * read for it, and returns whether it was placed. Without an opposite (or with a transient one) a
 * value written twice is kept twice (`addUnique`), as EMF's loader does. With an opposite, the
 * other end, written in the document too, may have added the value already, at the end of the
 * list; it is moved to its place, so the list keeps the document's order, as in EMF. A duplicate
 * there is dropped: TypeMF keeps each element of such a list once, where EMF keeps it (see
 * `agents/known-issues.md`).
 */
function addLoadedReference(list: EList<EObject>, feature: EReference, value: EObject, placed: number): boolean {
  const opposite = feature.getEOpposite();
  if (!opposite || opposite.isTransient()) {
    list.addUnique(value);
    return true;
  }
  const index = list.indexOf(value);
  if (index === -1) list.addAt(placed, value);
  else if (index < placed) return false;
  else if (index > placed) list.move(index, placed);
  return true;
}
