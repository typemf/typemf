/**
 * A URI made of a scheme, a path and an optional fragment, or a relative reference without a
 * scheme (e.g. `other.xmi#//@books.0`, as EMF writes references between files). It covers only
 * what model documents need, a small subset of EMF's `URI`.
 */
export class URI {
  private constructor(
    private readonly scheme: string | undefined,
    private readonly hasAuthority: boolean,
    private readonly path: string,
    private readonly fragment: string | undefined
  ) {}

  /**
   * Parses `scheme:path`, `scheme://path` or, without a scheme, a relative reference. Never throws;
   * resolve a relative reference against a base before using it as a document location. The scheme
   * is lower-cased, as in EMF. A Windows drive letter is read as a scheme, as EMF's
   * `URI.createURI` does (`C:/models/a.xmi` has the scheme `c`): use {@link URI.createFileURI} for
   * file system paths.
   */
  static parse(uriString: string): URI {
    const absolute = /^([a-zA-Z][a-zA-Z0-9+.-]*):(\/\/)?([^#]*)(?:#(.*))?$/.exec(uriString);
    if (absolute) {
      const [, scheme, authorityMarker, path, fragment] = absolute;
      return new URI((scheme as string).toLowerCase(), authorityMarker === '//', path as string, fragment);
    }
    const [, path, fragment] = /^([^#]*)(?:#(.*))?$/.exec(uriString)!;
    return new URI(undefined, false, path as string, fragment);
  }

  /**
   * A `file:` URI for a file system path, as EMF's `URI.createFileURI`. Backslashes become slashes,
   * a drive letter path (`C:\models\a.xmi`) becomes absolute, and each segment is percent-encoded
   * except for `:`. Converting back to a path is the job of a `UriConverter`.
   */
  static createFileURI(path: string): URI {
    const normalized = path.replace(/\\/g, '/');
    const absolute = normalized.startsWith('/') ? normalized : `/${normalized}`;
    const encoded = absolute.split('/').map(encodePathSegment).join('/');
    return new URI('file', true, encoded, undefined);
  }

  /** Undefined for a relative reference - see the class doc comment. */
  getScheme(): string | undefined {
    return this.scheme;
  }

  /** A relative reference, as opposed to one naming an absolute document location. */
  isRelative(): boolean {
    return this.scheme === undefined;
  }

  /**
   * The path, including the authority if there is one: `host/a/b.xmi` for `http://host/a/b.xmi`,
   * where EMF separates the authority (`host`) from the path (`/a/b.xmi`).
   */
  getPath(): string {
    return this.path;
  }

  getFragment(): string | undefined {
    return this.fragment;
  }

  /** The substring after the last '.' in the last path segment, if any. */
  getFileExtension(): string | undefined {
    const lastSegment = this.path.split('/').pop() ?? '';
    const dotIndex = lastSegment.lastIndexOf('.');
    return dotIndex > 0 ? lastSegment.slice(dotIndex + 1) : undefined;
  }

  withFragment(fragment: string | undefined): URI {
    return new URI(this.scheme, this.hasAuthority, this.path, fragment);
  }

  /** The same URI with its fragment removed - i.e. "which document". */
  trimFragment(): URI {
    return this.fragment === undefined ? this : this.withFragment(undefined);
  }

  /**
   * This URI made absolute against `base` if it is relative, unchanged otherwise. Keeps this URI's
   * fragment and ignores `base`'s. A reference with an empty path (`#fragment`) points into the
   * base document itself (RFC 3986, section 5.2.2).
   */
  resolve(base: URI): URI {
    if (!this.isRelative()) return this;
    if (this.path === '') return new URI(base.scheme, base.hasAuthority, base.path, this.fragment);
    const baseDir = base.path.slice(0, base.path.lastIndexOf('/') + 1);
    const merged = this.path.startsWith('/') ? this.path : baseDir + this.path;
    return new URI(base.scheme, base.hasAuthority, normalizePath(merged), this.fragment);
  }

  /**
   * The shortest relative reference from `base` to this URI if both have the same scheme and
   * authority, unchanged otherwise, and unchanged when the two name different Windows drives
   * (`/C:/…` and `/D:/…`). For `file:///…` URIs with normalized paths, this gives what EMF's
   * `deresolve` gives as its XMI saver uses it, except where noted:
   * - a URI into the base document itself gives only the fragment (`#//@books.0`, or the empty
   *   reference without one);
   * - the last segment of this URI's path is always written: `../m` for the base's folder `/ws/m`
   *   without a trailing slash, `./` for `/ws/m/` (EMF writes `.`);
   * - other folders are reached with `../` (`../a.xmi#f`, where EMF's plain `deresolve` keeps an
   *   absolute path).
   *
   * A first segment with a `:` (`a:b.xmi`) gets a `./` in front, so it is not read as a scheme
   * (RFC 3986 §4.2; EMF writes `a:b.xmi`).
   *
   * Not as in EMF: a URI with an authority (`file://host/…`) is compared as part of its path, and
   * a path with `..` or `//` segments gets a relative reference where EMF keeps it absolute.
   */
  deresolve(base: URI): URI {
    if (this.isRelative() || this.scheme !== base.scheme || this.hasAuthority !== base.hasAuthority) return this;
    if (this.path === base.path) return new URI(undefined, false, '', this.fragment);
    if (driveOf(this.path) !== driveOf(base.path)) return this;

    const baseDirSegments = base.path.split('/').slice(0, -1);
    const targetSegments = this.path.split('/');
    let common = 0;
    while (
      common < baseDirSegments.length &&
      common < targetSegments.length - 1 &&
      baseDirSegments[common] === targetSegments[common]
    ) {
      common++;
    }
    const upSegments = baseDirSegments.slice(common).map(() => '..');
    const relativePath = [...upSegments, ...targetSegments.slice(common)].join('/');
    const firstSegment = relativePath.split('/')[0]!;
    const prefix = relativePath === '' || firstSegment.includes(':') ? './' : '';
    return new URI(undefined, false, prefix + relativePath, this.fragment);
  }

  toString(): string {
    const schemePart = this.scheme !== undefined ? `${this.scheme}:` : '';
    const authority = this.hasAuthority ? '//' : '';
    const fragmentPart = this.fragment !== undefined ? `#${this.fragment}` : '';
    return `${schemePart}${authority}${this.path}${fragmentPart}`;
  }

  equals(other: URI): boolean {
    return this.toString() === other.toString();
  }
}

/** The Windows drive an absolute path starts with (`C:` of `/C:/ws/a.xmi`), EMF's `device`. */
function driveOf(path: string): string | undefined {
  return /^\/([A-Za-z]:)(?:\/|$)/.exec(path)?.[1];
}

/** Resolves "." and ".." segments (RFC 3986-style, simplified for the plain filesystem-like
 *  paths this project's URIs actually carry) - "a/b/../c" -> "a/c", "a/./b" -> "a/b". A leading
 *  "/" (an absolute path) is preserved as the first, empty segment. */
function normalizePath(path: string): string {
  const segments = path.split('/');
  const result: string[] = [];
  for (const segment of segments) {
    if (segment === '.') continue;
    if (segment === '..' && result.length > 0 && result[result.length - 1] !== '' && result.at(-1) !== '..') {
      result.pop();
    } else {
      result.push(segment);
    }
  }
  return result.join('/');
}

/** Percent-encodes every character in `segment` outside the RFC 3986 `pchar` set (unreserved +
 *  sub-delims + ":" + "@") - most commonly a space in a real file path. Never encodes "/" itself
 *  (only ever called on one already-split segment, never the full path) or already-safe
 *  characters, so an ordinary path with nothing to escape round-trips unchanged. */
function encodePathSegment(segment: string): string {
  return segment.replace(/[^A-Za-z0-9\-._~!$&'()*+,;=:@]/g, (ch) => encodeURIComponent(ch));
}
