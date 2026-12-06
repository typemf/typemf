# @typemf/xmi

XMI serialization for [`@typemf/core`](https://www.npmjs.com/package/@typemf/core). It follows
EMF's default XMI conventions, so files can be exchanged with Eclipse EMF. `.ecore` files are read
and written with the same format.

## Installation

```bash
npm install @typemf/core @typemf/xmi
```

## Usage

`registerXmiFormat` registers the format for the `xmi` and `ecore` file extensions:

```ts
import { ResourceSetImpl, URI } from '@typemf/core';
import { NodeFileUriConverter } from '@typemf/node';
import { registerXmiFormat } from '@typemf/xmi';

const resourceSet = new ResourceSetImpl();
resourceSet.getUriConverterRegistry().register(new NodeFileUriConverter());
registerXmiFormat(resourceSet.getResourceFactoryRegistry());
resourceSet.getPackageRegistry().register(LibraryPackageImpl.eINSTANCE);

const resource = await resourceSet.getResource(URI.createFileURI('/path/to/library.xmi'), true);
```

The `EPackage` of every namespace used in the file must be in the package registry before loading.
An empty or whitespace-only file loads as a document without roots.

## Format

```xml
<?xml version="1.0" encoding="UTF-8"?>
<library:Library xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:library="https://example.org/library" name="City Library">
  <writers name="Frank Herbert"/>
  <books title="Dune" pages="412" author="Frank Herbert"/>
</library:Library>
```

As in EMF:

- Contained objects are nested elements.
- In an `.xmi` (or any other non-`.ecore`) file, references within the same document are
  attributes (`author="//@writers.0"`; an ID with `:` or `#` gets a `#` in front, so that it is
  not read as a type or a URI), and references to other documents are child elements with an
  `href`. A reference list that holds objects of the document and of other documents writes every
  entry as an `href` child, the local ones as `href="#//@writers.0"`, as it writes a proxy into the
  document itself.
- In an `.ecore` file, every reference is an attribute (EMF's encoded attribute style): local ones
  as `#fragment`, others by their URI, after the class of the target where the reference's type is
  abstract (`eSuperTypes="#//A b.ecore#//B"`, `eType="ecore:EClass b.ecore#//B"`).
- Both forms load in every file. A token that names an unknown type is left out with an error,
  and the rest of the document loads.
- Loading replaces an `href` into the document itself in a two-way reference with its target.
- A single-valued reference written with several tokens (`next="a c"`) takes the last one. EMF
  sets a token that is already parsed at once and one further down the document at the end, so
  for `next="c a"` it keeps `c`; TypeMF takes `a`.
- An attribute that holds its default value, or that is set without a value, is not written.
- An attribute whose data type has `serializable="false"` is not written, as EMF treats it as
  transient. A value in the document still loads.
- `href=""` loads as a reference to the document itself.
- Objects are addressed by their ID attribute if their class has one, otherwise by position
  (`//@books.2`).
- `xsi:type` is written only when an object's class differs from the declared type of its feature.

XML is parsed with the browser's `DOMParser` where available and with
[`@xmldom/xmldom`](https://www.npmjs.com/package/@xmldom/xmldom) in Node.js.

## Limitations

- A document must have exactly one root object; the `<xmi:XMI>` wrapper for several roots is not
  supported.
- `xsi:nil="true"`, which EMF writes for an `unsettable` feature set to `null`, is not written,
  and not read: on an attribute it loads as an empty string, on a reference it fails the load.

## License

Apache-2.0
