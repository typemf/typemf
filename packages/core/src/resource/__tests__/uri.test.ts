import { describe, expect, it } from 'vitest';
import { URI } from '../uri.js';

describe('URI', () => {
  it('parses scheme, authority-bearing path, and fragment', () => {
    const uri = URI.parse('https://typemf.dev/samples/library.json#Book_Dune');
    expect(uri.getScheme()).toBe('https');
    expect(uri.getPath()).toBe('typemf.dev/samples/library.json');
    expect(uri.getFragment()).toBe('Book_Dune');
  });

  it('lower-cases the scheme, as EMF', () => {
    expect(URI.parse('HTTP://Host/A.xmi').getScheme()).toBe('http');
    expect(URI.parse('HTTP://Host/A.xmi').toString()).toBe('http://Host/A.xmi');
    // A drive letter is read as a scheme; createFileURI is the way for file system paths.
    expect(URI.parse('C:/models/a.xmi').getScheme()).toBe('c');
    expect(URI.parse('FILE:/a/b.xmi').deresolve(URI.parse('file:/a/c.xmi')).toString()).toBe('b.xmi');
  });

  it('parses a scheme with no authority marker', () => {
    const uri = URI.parse('mem:library-instance');
    expect(uri.getScheme()).toBe('mem');
    expect(uri.getPath()).toBe('library-instance');
    expect(uri.getFragment()).toBeUndefined();
  });

  it('round-trips via toString()', () => {
    const original = 'https://typemf.dev/samples/library.json#Book_Dune';
    expect(URI.parse(original).toString()).toBe(original);
  });

  it('a string with no scheme is a relative reference, not an error', () => {
    const uri = URI.parse('not-a-uri');
    expect(uri.isRelative()).toBe(true);
    expect(uri.getScheme()).toBeUndefined();
    expect(uri.getPath()).toBe('not-a-uri');
  });

  it('createFileURI wraps a path as a file: URI', () => {
    const uri = URI.createFileURI('/home/user/model.ecore');
    expect(uri.toString()).toBe('file:///home/user/model.ecore');
    expect(uri.getFileExtension()).toBe('ecore');
  });

  it('getFileExtension is undefined when there is no dot in the last segment', () => {
    expect(URI.parse('mem:library-instance').getFileExtension()).toBeUndefined();
  });

  describe('createFileURI with Windows paths and percent-encoding', () => {
    it('normalizes a Windows drive path (backslashes) into a forward-slash, leading-slash URI path', () => {
      const uri = URI.createFileURI('C:\\Users\\a\\model.ecore');
      expect(uri.toString()).toBe('file:///C:/Users/a/model.ecore');
      expect(uri.getFileExtension()).toBe('ecore');
    });

    it('percent-encodes a space in a path segment, without touching the drive letter\u2019s colon', () => {
      const uri = URI.createFileURI('C:\\Users\\a b\\model.ecore');
      expect(uri.toString()).toBe('file:///C:/Users/a%20b/model.ecore');
    });

    it('percent-encodes a space in a POSIX path the same way', () => {
      const uri = URI.createFileURI('/home/a b/model.ecore');
      expect(uri.toString()).toBe('file:///home/a%20b/model.ecore');
    });

    it('leaves a path with nothing to escape unchanged', () => {
      const uri = URI.createFileURI('/home/user/model.ecore');
      expect(uri.toString()).toBe('file:///home/user/model.ecore');
    });

    it('resolve()/deresolve() still work correctly against an encoded, Windows-sourced base', () => {
      const base = URI.createFileURI('C:\\workspaces\\project\\city.xmi');
      const target = URI.createFileURI('C:\\workspaces\\project\\a b\\campus.xmi');

      const relative = target.deresolve(base);
      expect(relative.toString()).toBe('a%20b/campus.xmi');
      expect(relative.resolve(base).toString()).toBe(target.toString());
    });
  });

  it('withFragment/trimFragment produce new URIs without mutating the original', () => {
    const base = URI.parse('https://typemf.dev/samples/library.json');
    const withFragment = base.withFragment('Book_Dune');

    expect(base.getFragment()).toBeUndefined();
    expect(withFragment.getFragment()).toBe('Book_Dune');
    expect(withFragment.trimFragment().equals(base)).toBe(true);
  });

  it('equals compares by serialized form', () => {
    const a = URI.parse('https://typemf.dev/samples/library.json');
    const b = URI.parse('https://typemf.dev/samples/library.json');
    const c = URI.parse('https://typemf.dev/samples/other.json');
    expect(a.equals(b)).toBe(true);
    expect(a.equals(c)).toBe(false);
  });

  describe('resolve', () => {
    it('resolves a same-directory relative reference against a base file', () => {
      const base = URI.createFileURI('/workspaces/project/city.xmi');
      const resolved = URI.parse('campus.xmi#//@books.0').resolve(base);
      expect(resolved.toString()).toBe('file:///workspaces/project/campus.xmi#//@books.0');
    });

    it('resolves ".." and "." segments', () => {
      const base = URI.createFileURI('/workspaces/project/sub/city.xmi');
      expect(URI.parse('../campus.xmi').resolve(base).toString()).toBe('file:///workspaces/project/campus.xmi');
      expect(URI.parse('./campus.xmi').resolve(base).toString()).toBe('file:///workspaces/project/sub/campus.xmi');
    });

    it('resolves a fragment-only reference to the base document', () => {
      const base = URI.createFileURI('/workspaces/project/city.xmi');
      expect(URI.parse('#//@books.0').resolve(base).toString()).toBe('file:///workspaces/project/city.xmi#//@books.0');
    });

    it('leaves an already-absolute URI unchanged', () => {
      const base = URI.createFileURI('/workspaces/project/city.xmi');
      const absolute = URI.parse('https://example.org/other.xmi#frag');
      expect(absolute.resolve(base).equals(absolute)).toBe(true);
    });

    it('is the exact inverse of deresolve', () => {
      const base = URI.createFileURI('/workspaces/project/city.xmi');
      const target = URI.createFileURI('/workspaces/other/campus.xmi').withFragment('frag');
      expect(target.deresolve(base).resolve(base).equals(target)).toBe(true);
    });
  });

  describe('deresolve', () => {
    it('produces a bare filename for a sibling in the same directory', () => {
      const base = URI.createFileURI('/workspaces/project/city.xmi');
      const target = URI.createFileURI('/workspaces/project/campus.xmi').withFragment('//@books.0');
      expect(target.deresolve(base).toString()).toBe('campus.xmi#//@books.0');
    });

    it('walks up with ".." for a target outside the base directory', () => {
      const base = URI.createFileURI('/workspaces/project/sub/city.xmi');
      const target = URI.createFileURI('/workspaces/other/campus.xmi');
      expect(target.deresolve(base).toString()).toBe('../../other/campus.xmi');
    });

    it('leaves the URI unchanged when the schemes differ', () => {
      const base = URI.createFileURI('/workspaces/project/city.xmi');
      const target = URI.parse('https://example.org/campus.xmi');
      expect(target.deresolve(base).equals(target)).toBe(true);
    });

    it('leaves an already-relative URI unchanged', () => {
      const base = URI.createFileURI('/workspaces/project/city.xmi');
      const relative = URI.parse('campus.xmi');
      expect(relative.deresolve(base).equals(relative)).toBe(true);
    });

    describe('a URI into the base document itself, as EMF', () => {
      const base = URI.parse('file:///ws/m/a.xmi');

      it('keeps only the fragment', () => {
        expect(URI.parse('file:///ws/m/a.xmi#//@books.0').deresolve(base).toString()).toBe('#//@books.0');
        expect(URI.parse('file:///ws/m/a.xmi#').deresolve(base).toString()).toBe('#');
      });

      it('is the empty reference without a fragment', () => {
        const relative = URI.parse('file:///ws/m/a.xmi').deresolve(base);
        expect(relative.toString()).toBe('');
        expect(relative.isRelative()).toBe(true);
      });

      it("ignores the base's fragment", () => {
        const target = URI.parse('file:///ws/m/a.xmi#//@books.0');
        expect(target.deresolve(URI.parse('file:///ws/m/a.xmi#x')).toString()).toBe('#//@books.0');
      });

      it('compares the query, which is part of the path', () => {
        const target = URI.parse('file:///ws/m/a.xmi?q#f');
        expect(target.deresolve(base).toString()).toBe('a.xmi?q#f');
        expect(target.deresolve(URI.parse('file:///ws/m/a.xmi?q')).toString()).toBe('#f');
      });
    });

    it('gives only the fragment for a URI without authority into the base document', () => {
      expect(URI.parse('mem:a.xmi#f').deresolve(URI.parse('mem:a.xmi')).toString()).toBe('#f');
    });

    it('puts ./ in front of a first segment with a colon, so it is not read as a scheme', () => {
      const base = URI.parse('file:///ws/m/x.xmi');
      const relative = URI.parse('file:///ws/m/a:b.xmi#f').deresolve(base);
      expect(relative.toString()).toBe('./a:b.xmi#f');
      expect(relative.resolve(base).toString()).toBe('file:///ws/m/a:b.xmi#f');
    });

    it('leaves a URI on another Windows drive unchanged, as EMF', () => {
      const target = URI.parse('file:///D:/ws/m/b.xmi#f');
      expect(target.deresolve(URI.parse('file:///C:/ws/m/a.xmi')).toString()).toBe('file:///D:/ws/m/b.xmi#f');
      expect(target.deresolve(URI.parse('file:///D:/ws/a.xmi')).toString()).toBe('m/b.xmi#f');
    });

    describe("always names the target's last segment, as EMF's findRelativePath", () => {
      const base = URI.parse('file:///ws/m/a.xmi');

      it("gives ../m for the base's folder without a trailing slash", () => {
        expect(URI.parse('file:///ws/m').deresolve(base).toString()).toBe('../m');
      });

      it("gives ./ for the base's folder", () => {
        expect(URI.parse('file:///ws/m/').deresolve(base).toString()).toBe('./');
        expect(URI.parse('file:///ws/m/#f').deresolve(base).toString()).toBe('./#f');
      });
    });

    it('resolves back to the URI it came from', () => {
      const base = URI.parse('file:///ws/m/a.xmi');
      const targets = [
        'file:///ws/m/a.xmi#//@books.0',
        'file:///ws/m/a.xmi',
        'file:///ws/m/a.xmi#',
        'file:///ws/m/a.xmi?q#f',
        'file:///ws/m/b.xmi#x',
        'file:///ws/m/sub/a.xmi#f',
        'file:///ws/a.xmi#f',
        'file:///ws/m',
        'file:///ws/m/',
        'file:///ws/m/#f',
        'file:///ws/',
        'file:///other/m/a.xmi',
        'file:///ws/m/a:b.xmi#f',
      ];
      for (const target of targets) {
        expect(URI.parse(target).deresolve(base).resolve(base).toString(), target).toBe(target);
      }
    });
  });
});
