# @typemf/core

The Ecore metamodel and runtime of TypeMF, the TypeScript port of the
[Eclipse Modeling Framework](https://eclipse.dev/emf/) (EMF).

- The Ecore metamodel: `EPackage`, `EClass`, `EAttribute`, `EReference`, `EEnum`, `EDataType`,
  `EOperation`, `EAnnotation`, generics, and the `EcorePackage`/`EcoreFactory` singletons.
  `EcorePackage.getEObject()` is Ecore's `EObject` class, as EMF's `EcorePackage.Literals.EOBJECT`:
  its `isInstance` is `true` for every object, and a class has it as a supertype only if its model
  says so.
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

## Loading a metamodel

`loadEPackage` reads a `.ecore` file and makes its package ready for use, without generated code:

```ts
import { loadEPackage, URI } from '@typemf/core';

const { ePackage, problems } = await loadEPackage(resourceSet, URI.createFileURI('/path/library.ecore'));
```

- The resource set needs the format and the file access, as above. The package, its subpackages and
  those of the `.ecore` files it refers to are registered in the resource set's package registry, so
  that it can load instances of them. A package that is already registered for an nsURI stays.
- `problems` lists what is wrong with the files, such as a file that can't be read or a reference that
  leads nowhere. `ePackage` is `undefined` if the file has no package.
- `loadEPackages(resourceSet, uris)` loads several files. They can refer to each other by nsURI, in any
  order.
- A generic supertype (`eGenericSuperTypes`) is added to `eSuperTypes`, and a generic exception to
  `eExceptions`. Don't save such a package: the file would have both lists, which EMF reads as the
  supertype twice.

## Data types

A data type is known by its `instanceClassName`, the Java class EMF uses: its default value, the
conversion from and to text (`createFromString`, `convertToString`) and `isInstance` are those of
Ecore's data type with the same class. `getEcoreDataType(dataType)` returns that data type. So a
data type `Percent` with `instanceClassName="int"` converts and checks as `EInt` and has the
default `0`.

| Java class                                              | Ecore data type                                | Value        | Default    |
| ------------------------------------------------------- | ---------------------------------------------- | ------------ | ---------- |
| `boolean`                                               | `EBoolean`                                     | `boolean`    | `false`    |
| `int`, `short`, `byte`, `double`, `float`               | `EInt`, `EShort`, `EByte`, `EDouble`, `EFloat` | `number`     | `0`        |
| `long`                                                  | `ELong`                                        | `bigint`     | `0n`       |
| `char`                                                  | `EChar`                                        | `string`     | `'\u0000'` |
| `java.lang.Boolean`                                     | `EBooleanObject`                               | `boolean`    |            |
| `java.lang.Integer`, `Short`, `Byte`, `Double`, `Float` | `EIntegerObject`, `EShortObject`, …            | `number`     |            |
| `java.lang.Long`, `java.math.BigInteger`                | `ELongObject`, `EBigInteger`                   | `bigint`     |            |
| `java.lang.Character`                                   | `ECharacterObject`                             | `string`     |            |
| `java.lang.String`, `java.math.BigDecimal`              | `EString`, `EBigDecimal`                       | `string`     |            |
| `java.util.Date`                                        | `EDate`                                        | `Date`       |            |
| `byte[]`                                                | `EByteArray`                                   | `Uint8Array` |            |

The other classes of Ecore's data types (`java.lang.Object`, `java.util.Map`,
`org.eclipse.emf.ecore.resource.Resource`, …) count too. Without `instanceClassName`, the class
EMF derives from `instanceTypeName` counts: the name without type arguments
(`java.util.Map<K, V>` is `java.util.Map`), and `java.lang.Object` for a name without a dot that
is not primitive (a type parameter). A data type with neither counts as Ecore's data type of the
same name only in a package with Ecore's nsURI (a copy of Ecore). A data type without a package
(as in the Instance Editor's webview), or of a package without a factory (one read from a
`.ecore` file without `loadEPackage`), converts with the factory of Ecore's data type.

The text forms are EMF's:

- A character is written as its code (`'A'` as `65`). A whole number in the `int` range is read as
  a code, cut to 16 bits (`-1` is U+FFFF); any other text as its first character; an empty text
  is an error.
- A date is written in EMF's first format, in UTC: `2026-01-01T23:00:00.000+0000`, a year after
  9999 without a sign (`10000-01-01T…`), as EMF. EMF's five formats are read
  (`yyyy-MM-dd'T'HH:mm:ss.SSSZ`, the same without the offset, without the milliseconds, without
  the seconds, and `yyyy-MM-dd`). A text without an offset is local time, as in EMF.

Where TypeMF differs from EMF:

- A data type of a class Ecore has no data type for (`com.example.Color`, `java.net.URI`), or
  without a class, keeps its values as text and has no default, and `isInstance` accepts any value
  but `undefined` and `null`. EMF converts a class of the JDK (`java.net.URI`) with its `String`
  constructor, which saves the same text; a class outside the JDK it cannot load: values are
  `null`, dropped on load without an error.
- A user's `boolean` reads only `true` and `false` (in any case), as `EBoolean`; EMF reads any
  other text as `false`. A user's `byte[]` is read and written in hexadecimal, as `EByteArray`,
  and a user's `java.lang.Object` as text; EMF cannot read either.
- `getInstanceClassName()` stays `undefined` for a data type with only `instanceTypeName`, where
  EMF derives the class name from it (`getEcoreDataType` does derive it), and
  `setInstanceClassName()` does not update `instanceTypeName`, as EMF's does.
- Dates: EMF writes the offset of the machine; TypeMF writes UTC. TypeMF reads an offset with or
  without a colon (`+0100`, `+01:00`) and `Z` as UTC; EMF reads only `+0100` and takes the text
  before `+01:00` or `Z` as local time. TypeMF reads one to nine fraction digits as a fraction of
  a second (`.5` is 500 ms, cut to milliseconds), as ISO 8601; EMF reads the digits as a number
  of milliseconds (`.5` is 5 ms).
- Years: TypeMF reads four digits, five or more without a leading zero, and ISO 8601's six digits
  with a sign (`+010000-…`, as `toISOString` writes them; not `-000000`). It writes a year before
  1 BC with its sign (`-000001-…`), where EMF writes years BC without a sign and so loses them,
  and the year 0 (1 BC) as `0000`, which EMF reads as AD 1.
- TypeMF reads dates strictly where EMF's `SimpleDateFormat` is lenient: no one-digit fields, no
  overflow (`2026-02-30`, `25:00`), no trailing text.
- Character codes and numbers are read with ASCII digits only; EMF's `Integer.parseInt` also
  accepts other Unicode digits (`٦٥`).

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
- `unsettable` single-valued features: for a primitive-typed feature of a generated class, `eIsSet`
  compares the value with the default, so `eSet` of the default leaves the feature unset (EMF: set).
  Any other one, and every one of a dynamic object, stays set once set, also to its default, as in
  EMF, but `eSet(feature, undefined)` unsets it. EMF keeps it set: an enum to its default, any other
  one without a value, which it saves as `xsi:nil="true"`; TypeMF neither writes nor reads `xsi:nil`.
- A feature inserted into a class before others, after dynamic objects of the class exist,
  shifts the values those objects hold, as in EMF; a feature appended to the class works.
- `EList` has no `addAll(index, items)` and no `retainAll`. `removeAll` with an object that a
  proxy in the list was resolved to leaves the proxy in place.
- Resources have no listeners: adding to or removing from `getContents()` notifies nothing.
- An operation that throws after it changed the model notifies nothing, as in EMF, so listeners
  miss the changes it made.

## License

Apache-2.0
