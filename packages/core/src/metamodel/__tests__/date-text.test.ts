import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DynamicEFactoryImpl, EcorePackageImpl, EDataTypeImpl, EPackageImpl } from '../../index.js';

/**
 * The text form of `EDate` as EMF's `EFactoryImpl.EDATE_FORMATS` (#110): written in the first
 * format, in UTC; read in each of the five formats, a text without an offset as local time.
 */
const ecore = EcorePackageImpl.eINSTANCE;
const factory = ecore.getEFactoryInstance()!;
const eDate = ecore.getEDate();

// A time zone with an offset, so that local time and UTC differ.
const originalTZ = process.env.TZ;
beforeAll(() => {
  process.env.TZ = 'Europe/Berlin';
});
afterAll(() => {
  if (originalTZ === undefined) delete process.env.TZ;
  else process.env.TZ = originalTZ;
});

describe('EDate text', () => {
  it("writes EMF's first format in UTC", () => {
    const date = new Date(Date.UTC(2026, 0, 1, 23, 0, 0, 0));
    expect(factory.convertToString(eDate, date)).toBe('2026-01-01T23:00:00.000+0000');
    expect(factory.convertToString(eDate, new Date(Date.UTC(2026, 5, 1, 12, 30, 5, 7)))).toBe(
      '2026-06-01T12:30:05.007+0000'
    );
  });

  it('reads what it writes', () => {
    const date = new Date(Date.UTC(2026, 0, 1, 23, 0, 0, 0));
    const text = factory.convertToString(eDate, date)!;
    expect((factory.createFromString(eDate, text) as Date).getTime()).toBe(date.getTime());
  });

  it('reads an offset with or without a colon, and Z as UTC', () => {
    const instant = Date.UTC(2026, 0, 1, 22, 0, 0, 0);
    for (const text of [
      '2026-01-01T23:00:00.000+0100',
      '2026-01-01T23:00:00.000+01:00',
      '2026-01-01T22:00:00.000Z',
      '2026-01-01T22:00:00.000+0000',
      '2026-01-01T14:00:00.000-0800',
    ]) {
      expect((factory.createFromString(eDate, text) as Date).getTime(), text).toBe(instant);
    }
  });

  it('reads each of the five formats, a text without an offset as local time', () => {
    const cases: Array<[string, Date]> = [
      ['2026-01-02T10:20:30.400+0100', new Date(Date.UTC(2026, 0, 2, 9, 20, 30, 400))],
      ['2026-01-02T10:20:30.400', new Date(2026, 0, 2, 10, 20, 30, 400)],
      ['2026-01-02T10:20:30', new Date(2026, 0, 2, 10, 20, 30)],
      ['2026-01-02T10:20', new Date(2026, 0, 2, 10, 20)],
      ['2026-01-02', new Date(2026, 0, 2)],
    ];
    for (const [text, expected] of cases) {
      const date = factory.createFromString(eDate, text) as Date;
      expect(date).toBeInstanceOf(Date);
      expect(date.getTime(), text).toBe(expected.getTime());
    }
    // In Berlin a date without a time is the day's local midnight, an hour before midnight UTC.
    expect((factory.createFromString(eDate, '2026-01-02') as Date).toISOString()).toBe('2026-01-01T23:00:00.000Z');
  });

  it('rejects text that is not a date', () => {
    for (const text of ['not a date', '', '2026-13-01', '2026-02-30', '2026-01-02T25:00', '2026/01/02', '20260102']) {
      expect(() => factory.createFromString(eDate, text), text).toThrow(/is not a valid value/);
    }
  });

  it("converts a user's java.util.Date as EDate", () => {
    const pkg = new EPackageImpl();
    pkg.setName('p');
    pkg.setNsURI('http://example.org/p110');
    pkg.setEFactoryInstance(new DynamicEFactoryImpl());
    const day = new EDataTypeImpl();
    day.setName('Day');
    day.setInstanceClassName('java.util.Date');
    pkg.getEClassifiers().add(day);
    const own = pkg.getEFactoryInstance()!;
    const date = own.createFromString(day, '2026-01-01T23:00:00.000+0100') as Date;
    expect(date.getTime()).toBe(Date.UTC(2026, 0, 1, 22));
    expect(own.convertToString(day, date)).toBe('2026-01-01T22:00:00.000+0000');
    expect(day.isInstance(date)).toBe(true);
  });
});

describe('EDate years and fractions (#110)', () => {
  it('writes a year after 9999 without a sign, as EMF, and reads it back', () => {
    const date = new Date(Date.UTC(10000, 0, 1));
    expect(date.toISOString()).toBe('+010000-01-01T00:00:00.000Z');
    const text = factory.convertToString(eDate, date)!;
    expect(text).toBe('10000-01-01T00:00:00.000+0000');
    expect((factory.createFromString(eDate, text) as Date).getTime()).toBe(date.getTime());
  });

  it('writes a year before 1 BC signed, and reads it back', () => {
    const date = new Date(Date.UTC(2026, 0, 1));
    date.setUTCFullYear(-1);
    const text = factory.convertToString(eDate, date)!;
    expect(text).toBe('-000001-01-01T00:00:00.000+0000');
    expect((factory.createFromString(eDate, text) as Date).getTime()).toBe(date.getTime());
  });

  it("reads ISO 8601's signed six-digit years, as TypeMF wrote them before", () => {
    const date = factory.createFromString(eDate, '+010000-01-01T00:00:00.000Z') as Date;
    expect(date.getTime()).toBe(Date.UTC(10000, 0, 1));
  });

  it('reads one to nine fraction digits as a fraction of a second, cut to milliseconds', () => {
    const at = (millis: number) => Date.UTC(2026, 0, 1, 0, 0, 0, millis);
    expect((factory.createFromString(eDate, '2026-01-01T00:00:00.5Z') as Date).getTime()).toBe(at(500));
    expect((factory.createFromString(eDate, '2026-01-01T00:00:00.12Z') as Date).getTime()).toBe(at(120));
    expect((factory.createFromString(eDate, '2026-01-01T01:00:00.123456+01:00') as Date).getTime()).toBe(at(123));
    expect((factory.createFromString(eDate, '2026-01-01T00:00:00.999999999Z') as Date).getTime()).toBe(at(999));
  });

  it('stays strict otherwise', () => {
    for (const text of [
      '2026-01-01T00:00:00.1234567890Z',
      '2026-1-01',
      '2026-01-01T0:00',
      '2026-01-01T00:00:00.000Z trailing',
      '2026-01-01T00:00:60',
      '+10000-01-01',
      '02026-01-01',
      '-000000-01-01',
    ]) {
      expect(() => factory.createFromString(eDate, text), text).toThrow(/is not a valid value/);
    }
  });
});

describe('EDate at the ends of the range of a JavaScript date (#110)', () => {
  const max = 8.64e15;

  it('reads the last instant, also written with an offset', () => {
    expect((factory.createFromString(eDate, '+275760-09-13T00:00:00Z') as Date).getTime()).toBe(max);
    expect((factory.createFromString(eDate, '+275760-09-13T01:00:00+01:00') as Date).getTime()).toBe(max);
    expect((factory.createFromString(eDate, '275760-09-12T23:00:00.000-0100') as Date).getTime()).toBe(max);
  });

  it('reads the first instant', () => {
    expect((factory.createFromString(eDate, '-271821-04-20T00:00:00Z') as Date).getTime()).toBe(-max);
  });

  it('refuses an instant past the range', () => {
    for (const text of ['275761-01-01', '275761-01-01T00:00Z', '+275760-09-13T00:00:00.001Z', '-271821-04-19T23:59Z']) {
      expect(() => factory.createFromString(eDate, text), text).toThrow(/is not a valid value/);
    }
  });
});
