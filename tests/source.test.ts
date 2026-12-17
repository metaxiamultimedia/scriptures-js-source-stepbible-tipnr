import { describe, it, expect, beforeAll } from 'vitest';
import {
  lookupName,
  lookupStrongsName,
  findNamesByRef,
  listProperNounSources,
  hasProperNounSource,
} from '@metaxia/scriptures-core';
import { source } from '../src/index.js';

// Importing the register entry point auto-registers the source with core.
import '../src/register.js';

describe('registration', () => {
  it('registers the TIPNR source with the core names registry', () => {
    expect(hasProperNounSource('stepbible-tipnr')).toBe(true);
    expect(listProperNounSources()).toContain('stepbible-tipnr');
  });

  it('exposes metadata with CC BY attribution', () => {
    expect(source.metadata.license).toBe('CC BY 4.0');
    expect(source.metadata.urls).toContain('https://github.com/STEPBible/STEPBible-Data');
  });
});

describe('lookupStrongsName (via core)', () => {
  it('finds Aaron by unified Strong\'s number', async () => {
    const [aaron] = await lookupStrongsName('H0175');
    expect(aaron?.name).toBe('Aaron');
    expect(aaron?.type).toBe('person');
  });

  it('normalizes an unpadded/lowercase Strong\'s number', async () => {
    const [aaron] = await lookupStrongsName('h175');
    expect(aaron?.id).toBe('H0175');
  });
});

describe('lookupName (via core)', () => {
  it('finds David by name', async () => {
    const results = await lookupName('David');
    expect(results.some((r) => r.id === 'H1732')).toBe(true);
  });

  it('is case-insensitive', async () => {
    const lower = await lookupName('aaron');
    const upper = await lookupName('AARON');
    expect(lower[0]?.id).toBe('H0175');
    expect(upper[0]?.id).toBe('H0175');
  });

  it('filters by type', async () => {
    const persons = await lookupName('Aaron', { type: 'person' });
    expect(persons.every((r) => r.type === 'person')).toBe(true);
    const places = await lookupName('Aaron', { type: 'place' });
    expect(places.length).toBe(0);
  });
});

describe('findNamesByRef (via core)', () => {
  it('finds entities occurring in a reference', async () => {
    const atExo414 = await findNamesByRef('Exo.4.14');
    expect(atExo414.some((e) => e.id === 'H0175')).toBe(true);
  });

  it('returns [] for a reference with no proper nouns', async () => {
    const none = await findNamesByRef('Zzz.99.99');
    expect(none).toEqual([]);
  });
});

describe('source.lookupUniqueName', () => {
  it('resolves a unique-name key', async () => {
    const aaron = await source.lookupUniqueName!('Aaron@Exo.4.14-Heb');
    expect(aaron?.id).toBe('H0175');
  });
});
