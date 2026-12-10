# @typemf/generator

Generates TypeScript model code for [`@typemf/core`](https://www.npmjs.com/package/@typemf/core)
from a `.ecore` file. Templates are written in [Nunjucks](https://mozilla.github.io/nunjucks/).

## Installation

```bash
npm install --save-dev @typemf/generator
```

## Command line

```bash
npx typemf-generate [config file] [--template-set <package folder>]... [--no-discover]
```

The config file defaults to `./typemf-generator.json`; the `*.typemf-generator.json` ending opens it in
the TypeMF editor in VS Code:

```json
{
  "ecoreFile": "./model/library.ecore",
  "outputDir": "./src/generated",
  "templateSet": "typescript",
  "options": {}
}
```

Paths are resolved relative to the config file. The options are checked against the options schema of
the template set before generating; an unknown option is an error.

## Template sets

`typescript` is built in. Other template sets come in npm packages that declare them in their
`package.json`:

```json
"typemf": {
  "templateSets": [
    {
      "name": "java",
      "description": "Java code",
      "templates": "./templates",
      "optionsSchema": "./options.schema.json",
      "module": "./dist/hooks.js"
    }
  ]
}
```

`templates` is the folder with `main.njk`, `optionsSchema` a JSON Schema of the options and `module` a
module that exports the hooks `validate`, `configureEnvironment` and `postProcessFile` (see
`TemplateSet`). Only `name` and `templates` are required.

The CLI finds the template sets of the dependencies, devDependencies and optionalDependencies of the
closest `package.json` above the config file; `--no-discover` switches that off. `--template-set` takes
the folder of a package and registers its template sets; it wins over a discovered set of the same
name. Two discovered packages declaring the same name are an error.

Programs register template sets with `registerTemplateSet`, or with `registerTemplateSets`, which does
what the CLI does. `listTemplateSets` lists them.

## Other packages

A `.ecore` file can use classifiers of another `.ecore` file
(`eType="ecore:EClass other.ecore#//Shape"`, as Eclipse and TypeMF write it, or the older
`<eType href="other.ecore#//Shape"/>`). The generator loads that file too, but doesn't generate it;
generate it with its own config. The option `package-imports` says where its generated code is, by
nsURI:

```json
"options": {
  "package-imports": {
    "https://example.com/shapes": "../shapes"
  }
}
```

A value starting with `./` or `../` is the folder of the other package's generated code, relative
to `outputDir`. Any other value is a module name that exports its types, its `Impl` classes and its
`PackageImpl`. Classifiers of Ecore need no entry; they come from `@typemf/core`.

A class can extend a class of another package, Ecore's included (`ENamedElement`, say), as its first
or a later supertype. The supertype is imported as a reference type of that package is: the
interface extends its interface, the `Impl` extends its `Impl` (`ProgramImpl extends ModuleImpl`),
and a later supertype is mixed in as within one package. Every package among the supertypes needs
a `package-imports` entry, also that of an indirect one (`Program extends base::Module`,
`Module extends third::Named` needs entries for `base` and `third`), and so do the packages of the
types of mixed-in features and operations.

The feature IDs of the subclass count the supertype's features, so generate the subclass's package
again whenever the other package gains, loses or reorders features: the generated package checks
this when it is built and throws `LangPackage was generated against another version of
BasePackage: …` otherwise. When the files refer to each other, the check waits until the other
package is built; if it fails then, both packages are dropped again, so every use of either
(`BasePackageImpl.eINSTANCE`, `LangPackageImpl.eINSTANCE`) builds them again and throws the error
again. If several packages wait and fail, all are checked and the first error is thrown. A package generated before this check (an older version of
`@typemf/generator`) is not checked against, since it can't say whether it is still being built:
generate the packages of a cycle together.

Ecore's `EObject` as an explicit supertype is kept, as in EMF; the `Impl` extends `EObjectImpl`
either way. Its 15 operations then count in the class's `getEAllOperations()`, so the class's own
operation IDs start at 15, as in EMF.

A class of another package whose name a class of the package already has is named
`<Package>_<Name>` in the generated code, as EMF names its Switch methods: with a class `Module` of
its own and a supertype or reference type `base::Module`, the code imports
`Module as Base_Module` and `ModuleImpl as Base_ModuleImpl`, and the Switch has `caseModule` and
`caseBase_Module`. When the package has no class of that name, the first class of another package
to need it keeps it. When `<Package>_<Name>` is taken too, the name gets a number, `<Name>_1`,
`<Name>_2`, …, as in EMF (`Module as Module_1`, `caseModule_1`).

Files may refer to each other, such as `a.ecore` and `b.ecore` with a reference and its `eOpposite`
in the other file. Generate each one with its own config, with a `package-imports` entry for the
other. The generated packages can be used in either order. A reference's `eOpposite` and `eKeys`
in another package are kept in the generated package.

Any problem with one of the files stops the generation, such as a reference to a class that does not
exist.

A reference to any object is typed Ecore's `EObject`
(`eType="ecore:EClass http://www.eclipse.org/emf/2002/Ecore#//EObject"`). Its TypeScript type is
`EObject`, and its type in the generated package is Ecore's `EObject` class.

## Subpackages

The subpackages of a package (`eSubpackages`) are generated with it, each as a package of its own
(its own package class, factory, Switch and type guards) into a folder named after it, below its
parent's: `memory/MemoryPackage.ts`, `memory/types/Record.ts`, …, and `memory/deep/…` for a
subpackage of `memory`. The packages of one file import each other without `package-imports`
entries, and a relative `package-imports` entry or `internal-from` stays relative to `outputDir` in a
subpackage too. `internal-from` applies between the packages of one file, as they're generated
together.

The parent's package class adds its subpackages, so `getESubpackages()` and `getESuperPackage()`
are as in the file, whichever package is used first: using a subpackage builds its parent too, as
in EMF. A package without classifiers still gets a package class, with an empty factory and
Switch, so that the tree stays as in the file; EMF generates nothing for it. As using one package
builds the whole tree, only the first `init(factory)` of a tree takes a factory; replace the factory
of another package of the tree with `setEFactoryInstance()`.

Register each package that a model uses by its own nsURI, as with EMF's registry; registering the
parent doesn't register its subpackages:

```ts
resourceSet.getPackageRegistry().register(OuterPackageImpl.eINSTANCE);
resourceSet.getPackageRegistry().register(MemoryPackageImpl.eINSTANCE);
```

Another `.ecore` file that refers into a subpackage (`eType="ecore:EClass outer.ecore#//memory/Record"`)
needs a `package-imports` entry for the subpackage's nsURI, such as `"../outer/memory"`.

The generation stops when a subpackage has no nsURI or nsPrefix, when two subpackages of one parent
have the same name, when two packages of the file have the same nsURI, when two package classes
would have the same name (a subpackage `model` of a package `model`), or when two generated files
would have the same path, compared without case (a subpackage `types` and a class `TypesPackage`).

Another template set's `main.njk` runs once per package, too, and the paths of a subpackage's files
are put below its folder.

## Generated code

For a package `library` with the classes `Library`, `Writer` and `Book`:

```
LibraryPackage.ts        package interface
LibraryFactory.ts        factory interface
types/Book.ts            one interface per class
impl/BookImpl.ts         one implementation per class
impl/LibraryPackageImpl.ts
impl/LibraryFactoryImpl.ts
util/LibrarySwitch.ts    visitor with supertype fallback
util/LibraryTypeGuards.ts
```

A class with several supertypes, such as `Shape extends Named, Scaled`, is generated as in EMF:

- Its interface extends all of them: `interface Shape extends Named, Scaled`.
- Its `Impl` extends the `Impl` of the first one (`ShapeImpl extends NamedImpl`) and implements
  the features and operations of the others itself, with their operation bodies. Features that
  the first supertype already has are not generated again.
- `eGet`, `eSet`, `eIsSet` and `eUnset` dispatch on the feature's ID in the object's class
  (`eDerivedStructuralFeatureID(feature)`), since a feature of a later supertype has another index
  in the subclass than in its own class. `Ids` holds the ID in the declaring class. Pass
  `eBasicSetValue` the feature itself, or `object.eClass().getFeatureID(feature)`, not a number
  from `Ids`.
- The Switch calls the class's own case, then those of its supertypes, nearest first, in the order
  of EMF's generated Switch, then `defaultCase`. A supertype of another package has a case too. An
  object of a class of another package is dispatched as its class's first supertype, and goes to
  `defaultCase` when none belongs to the package.
- Two supertypes with a feature of the same name stop the generation, as EMF reports them as an
  error. A feature that is reached on two paths (`Attribute extends Named, Valued` with
  `Valued extends Named`) counts once.
- Of an operation that several supertypes have, the last body counts.
- A generic supertype (`eGenericSuperTypes`) of an `.ecore` file counts as a supertype, without its
  type arguments. In a package built in code, one that is missing from `eSuperTypes` stops the
  generation.

A class can redefine an inherited operation that has the same parameter types:

- Its return type can be narrower: a subclass, any class for `EObject`, any type for `EJavaObject`,
  and a data type with the same TypeScript type, such as `EDoubleObject` in place of a data type
  whose `type` is `number`. Enums and lists have to be the same.
- Without a body, it inherits the body. With another return type, it throws when called.
- A body can call `super.describe()`, where `super` is the first supertype. The classes that have
  its class as a later supertype copy the body, so it has to work with their first supertype too.
- A feature's getter or setter implements an inherited operation of its name: the feature
  `definition` an operation `getDefinition()`.

These cases stop the generation with a message, although EMF generates some of them:

- a return type that does not fit the inherited one
- an operation that overloads an inherited one, unless the class redefines all its overloads;
  supertypes that overload an operation differently; and an operation such as `getName(EString)` next
  to a feature `name`
- a feature `name` and an operation `getName()` with a body, where EMF's `eGet` would run the body
- an operation with a lower bound of 1 that is redefined with a lower bound of 0, or implemented by a
  getter that may return `undefined`. Set its lower bound to 0.
- an operation with a lower bound of 0 that redefines an enum's getter, which is never `undefined`.
  Set its lower bound to 1.

`Ids`, in `LibraryPackage.ts`, holds the IDs as plain numbers: `Ids.Book.self` is the ID of the class
`Book`, `Ids.Book.title` that of its feature `title`, and `Ids.Book.op0` that of its first operation.

Where a name of the model is one the generated code has itself, the generated name gets a `_`. The
model keeps its names.

| Name in the model                                                                       | Generated name                                |
| --------------------------------------------------------------------------------------- | --------------------------------------------- |
| a feature `self`, `op0`, `op1`, … or `__proto__`                                        | `Ids.Book.self_`, `Ids.Book.op0_`, …          |
| a class `Ids`                                                                           | `Ids_` for the object with the IDs            |
| a classifier with the name of a getter of `EPackage`: `Name`, `NsURI`, `EClassifier`, … | `getName_()`, `getNsURI_()`, … on the package |

These names stop the generation with a message:

- a name that is not an identifier, such as `first-name`
- a class, enum or parameter named as a reserved word of TypeScript (`class`, `default`), and an
  operation `constructor` or `new`
- a class `EObject`
- a class named as a type generated for the package (`LibraryPackage`, `LibraryFactory`,
  `LibrarySwitch`; `LibraryFactoryImpl` too, unless it is abstract)
- a feature `eContainer`, `eContainingFeature`, `eProxy` or `eDirectResource`, unless it is computed
- names that give two accessors of the package the same name, such as a class `A_B` and a feature `b`
  of a class `A` (`getA_B()`)

All files are regenerated on every run; don't edit them. To customize a class, subclass its
`Impl` class and pass a factory that creates your subclass to `LibraryPackageImpl.init(factory)`,
before anything accesses `LibraryPackageImpl.eINSTANCE`. Once the package is built, `init()` with
another factory throws; replace the factory with `setEFactoryInstance()` instead. When packages
refer to each other, the first one used builds the others with their own factories, so only the
first `init(factory)` takes a custom factory; set those of the others with `setEFactoryInstance()`.

## Annotations

The generator reads these `EAnnotation` details from the `.ecore` file:

| Source                                 | Key                             | On                 | Meaning                                           |
| -------------------------------------- | ------------------------------- | ------------------ | ------------------------------------------------- |
| `https://typemf.dev/generator`         | `documentation`                 | any element        | TSDoc comment                                     |
| `https://typemf.dev/generator`         | `body`                          | operation          | TypeScript method body                            |
| `https://typemf.dev/generator`         | `required`                      | operation          | `true`: the return type is never `undefined`      |
| `https://typemf.dev/generator`         | `type`                          | data type          | TypeScript type the data type maps to             |
| `https://typemf.dev/generator/feature` | `get`, `set`, `unset`, `isSet`  | structural feature | custom getter, setter, `eUnset`, `eIsSet` body    |
| `https://typemf.dev/generator/import`  | `type`, `from`, `internal-from` | data type          | symbol to import and the module to import it from |

Fallbacks: `documentation` is also read from the source `http://www.eclipse.org/emf/2002/Ecore`,
`body` from `http://www.eclipse.org/emf/2002/GenModel`. An operation without a body throws when
called, unless it inherits one.

An operation without a type returns `void`, one with several values an `EList`. Any other return
type includes `undefined` when the operation's lower bound is 0 and its type is not a primitive.
A lower bound of 1 leaves it out, also of a type such as `EDoubleObject` whose TypeScript type is
`number | undefined`: the operation returns `number`. `required="true"` leaves `undefined` out
and keeps the lower bound, as Ecore's `EFactory.create(eClass): EObject`, which has the lower
bound 0 as in EMF.

A data type's TypeScript type is, in this order: its `type`; the `type` of Ecore's data type with
the same Java class (`int` gives `EInt`'s `number`, `java.util.Date` `EDate`'s `Date`), imported
from `@typemf/core` where that type has an import (`Resource`); its `instanceClassName`; its name.
The Java class is the `instanceClassName`, or without one the class EMF derives from
`instanceTypeName` (`int`, or `java.util.Map` for `java.util.Map<K, V>`). Some classes still give
code that does not compile: `org.eclipse.emf.common.util.EList` and `java.lang.Class` (`EList`
and `TypeScriptClass` need a type argument, which a data type of your own does not give) and
`java.util.Map` (`EMap` is not exported by `@typemf/core`); give such a data type a `type`.

A feature of a data type with a primitive Java class (`int`, `boolean`, `long`, `char`, …) is
never `undefined` and starts at the class's zero, as in EMF's generated code (`0`, `false`, `0n`,
`'\u0000'`), and one of a `boolean` gets an `is` getter (`isFlag()`), as `EBoolean`;
`java.lang.Boolean` keeps `get`. The generated package sets each classifier's
`instanceClassName` and `instanceTypeName`, which core reads for defaults and the conversion to
and from text.

A single-valued attribute starts with its default, as in EMF: its `defaultValueLiteral`, or for an
enum without one the first literal. Until it is set, the getter and `eGet` return the default, and
`eIsSet` is `false`. An attribute that holds its default counts as unset and is not saved. One that
is `unsettable` counts as set once it is set, also to its default, unless its type is primitive.

- The getter of an enum never returns `undefined` (`getStatus(): Status`), unless the enum has no
  literals or the attribute has a `get` body. `setStatus(undefined)` stores the default.
- `setTitle(undefined)` of another attribute with a default stores `undefined`. The attribute then
  is set without a value, is not saved, and loads as its default. One that is `unsettable` or has a
  `set` or `unset` body is unset instead.
- With a `get` body, the body decides what the attribute reads as.
- A default that is not a value of the attribute's type, such as `1.5` for an `EInt`, stops the
  generation. For an enum, such a default is ignored: the attribute starts with the first literal.
  Not checked are data types of your own that your factory's `createFromString` converts: those with
  a `type`, of `java.util.Date` or `byte[]`, or of a Java class that Ecore has no data type for.

A many-valued feature has no setter and is unset by clearing its list, so a `set` or `unset` on
one is an error, and nothing is generated.

A custom `set` or `unset` body runs as one operation: a notification it hands over with
`this.eAddNotification({ eventType: 'SET', … })` is delivered after the body's last change, and
within an enclosing operation (such as an `addAll` that moves objects) with that operation's
other notifications, after its last change. `this.eNotify(…)` delivers at once, even in the middle
of an operation.

## API

```ts
import { generate, loadEcorePackage, typescriptTemplateSet } from '@typemf/generator';

const pkg = await loadEcorePackage('/path/to/library.ecore');
const files = generate(pkg, typescriptTemplateSet); // [{ path, content }], paths relative
```

`generate` doesn't write files; `runGeneration` does, as the CLI does.

## License

Apache-2.0
