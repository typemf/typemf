# @typemf/core

The Ecore metamodel and runtime of TypeMF, the TypeScript port of the
[Eclipse Modeling Framework](https://eclipse.dev/emf/) (EMF).

- The Ecore metamodel: `EPackage`, `EClass`, `EAttribute`, `EReference`, `EEnum`, `EDataType`,
  `EOperation`, `EAnnotation`, generics, and the `EcorePackage`/`EcoreFactory` singletons.
- `EObject` with reflective access (`eGet`, `eSet`, `eIsSet`, `eUnset`), containment
  (`eContainer`, `eContents`, `eAllContents`) and change notifications (`onDidChange`).
  `eAllContents()` returns a lazy `TreeIterator`, as EMF: iterate it with `for … of` or `next()`,
  skip the children of the object returned last with `prune()`, get an array with
  `[...obj.eAllContents()]`.
- Dynamic objects: `DynamicEFactoryImpl` creates instances of any `EClass` without generated code.
  As in EMF, an unset attribute reads as its default value, and one that is not `unsettable`
  counts as set only while it holds a value other than its default. An ID attribute that holds
  its default (`code = 0`) therefore gives the object no ID, as `EcoreUtil.getID` in EMF.
- Resources: `ResourceSet`, `Resource`, `URI`, proxies for cross-document references, and the
  registries for packages, resource factories and URI converters.

Model code is generated with `@typemf/generator`. Serialization formats are in `@typemf/xmi` and
`@typemf/json`, file access in Node.js in `@typemf/node`.

## Installation

```bash
npm install @typemf/core
```

## Example

Build a metamodel with the Ecore factory and create an instance of it reflectively:

```ts
import { DynamicEFactoryImpl, EcorePackageImpl } from '@typemf/core';

const ecore = EcorePackageImpl.eINSTANCE;
const factory = ecore.getEFactoryInstance();

const pkg = factory.createEPackage();
pkg.setName('library');
pkg.setNsURI('https://example.org/library');
pkg.setNsPrefix('library');
pkg.setEFactoryInstance(new DynamicEFactoryImpl());

const book = factory.createEClass();
book.setName('Book');
const title = factory.createEAttribute();
title.setName('title');
title.setEType(ecore.getEString());
book.getEStructuralFeatures().add(title);
pkg.getEClassifiers().add(book);

const dune = pkg.getEFactoryInstance().create(book);
dune.eSet(title, 'Dune');
dune.eGet(title); // 'Dune'
```

`EcorePackageImpl.eINSTANCE` must be accessed before any other Ecore object is created; it
initializes the Ecore metamodel.

## Loading and saving

A `ResourceSet` needs a URI converter for the URI scheme and a resource factory for the file
extension:

```ts
import { ResourceSetImpl, URI } from '@typemf/core';
import { NodeFileUriConverter } from '@typemf/node';
import { registerXmiFormat } from '@typemf/xmi';

const resourceSet = new ResourceSetImpl();
resourceSet.getUriConverterRegistry().register(new NodeFileUriConverter());
registerXmiFormat(resourceSet.getResourceFactoryRegistry());
resourceSet.getPackageRegistry().register(pkg);

const resource = await resourceSet.getResource(URI.createFileURI('/path/to/library.xmi'), true);
resource.getContents(); // root objects
await resource.save();
```

A reference into another document is loaded as a proxy (`eIsProxy()`), and reading it never loads
anything. `resourceSet.resolve(proxy)` returns the object it stands for and leaves the proxy in
place, so saving writes the reference as it was read. `resolveFeature(object, feature)` and
`resolveAll(resourceOrObject)` replace the proxies with their targets where EMF does so when it
reads a reference (not in references with `resolveProxies` false); a saved reference then names
its target's current location. `resolveAll` returns the proxies it could not replace.

## Limitations

- `EMap` is not supported.
- Proxies in containment references are not replaced: EMF would make the holder their container
  while they stay in their own document.
- No cross-resource containment: a root added to a containment list leaves its resource, and an
  object added to `getContents()` leaves its container. EMF keeps both when the containment
  resolves proxies (the default).
- `EList`: reference lists are always unique, as in EMF's generated code (EMF's dynamic objects
  honour `unique="false"`). As in EMF, a list whose opposite is single-valued can hold an object
  twice when the two ends were out of step: the other end adds without searching. Elements compare with `Object.is`, so two `Date` objects with the
  same time are different elements; the `wasSet` of a `SET` in a list compares the replaced
  element with the feature's default value the same way, so a `Date` with the time of an `EDate`
  default counts as different (EMF compares with `equals`). `move(fromIndex, toIndex)` takes its
  arguments in the opposite order to EMF's `move(newPosition, oldPosition)`.
- `unsettable` many-valued features have no set state of their own: a list counts as set while it
  holds an element, so `clear()` unsets it and saving drops it. EMF keeps such a list set until
  `eUnset()`, also when empty, and saves the empty list (an attribute `tags` as `tags=""`).
- `unsettable` single-valued features of generated classes have no set state either: for a
  primitive-typed feature, `eIsSet` compares the value with the default, so `eSet` of the default
  leaves the feature unset (EMF: set). Dynamic objects keep an `unsettable` feature set once set,
  also to its default, as EMF, but `eSet(feature, undefined)` unsets it, where EMF keeps it set
  without a value and saves it as `xsi:nil="true"`; TypeMF neither writes nor reads `xsi:nil`.
- Generated classes return the default value only for primitive types: an unset `EString`, enum
  or other attribute reads as `undefined`, also with a `defaultValueLiteral`, where dynamic
  objects and EMF return the default. `EChar` has no default value (EMF: `'\u0000'`).
- A feature inserted into a class before others, after dynamic objects of the class exist,
  shifts the values those objects hold, as in EMF; a feature appended to the class works.
- `EList` has no `addAll(index, items)` and no `retainAll`. `removeAll` with an object that a
  proxy in the list was resolved to leaves the proxy in place.
- Resources have no listeners: adding to or removing from `getContents()` notifies nothing.
- An operation that throws after it changed the model notifies nothing, as in EMF, so listeners
  miss the changes it made.

## License

Apache-2.0
