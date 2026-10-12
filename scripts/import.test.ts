import { describe, it, expect } from 'vitest';
import { readFile } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import {
  parseHeadKey,
  parseStrongsCell,
  parseRelations,
  parseRefs,
  stripMarkup,
  parseTypeMarker,
} from './import.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DATA_DIR = join(__dirname, '..', 'data');

describe('parseHeadKey', () => {
  it('splits Name@Ref=uStrong', () => {
    expect(parseHeadKey('Aaron@Exo.4.14-Heb=H0175')).toEqual({
      name: 'Aaron',
      uniqueName: 'Aaron@Exo.4.14-Heb',
      id: 'H0175',
    });
  });

  it('takes the resolved name from an AltName|Name key', () => {
    expect(parseHeadKey('Abram|Abraham@Gen.11.26-1Pe=H0085')).toEqual({
      name: 'Abraham',
      uniqueName: 'Abram|Abraham@Gen.11.26-1Pe',
      id: 'H0085',
    });
  });
});

describe('parseStrongsCell', () => {
  it('parses dStrong«eStrong=lemma', () => {
    expect(parseStrongsCell('H0175«H0175=אַהֲרֹן')).toEqual({
      dStrong: 'H0175',
      eStrong: 'H0175',
      lemma: 'אַהֲרֹן',
    });
  });

  it('handles a bare dStrong', () => {
    expect(parseStrongsCell('G0002')).toEqual({ dStrong: 'G0002' });
  });
});

describe('parseRelations', () => {
  it('splits parents on "+"', () => {
    expect(parseRelations('Amram@Exo.6.18-1Ch + Jochebed@Exo.6.20-Num')).toEqual([
      'Amram@Exo.6.18-1Ch',
      'Jochebed@Exo.6.20-Num',
    ]);
  });

  it('splits siblings on ","', () => {
    expect(parseRelations('Moses@Exo.2.10-Rev, Miriam@Exo.15.20-Mic')).toEqual([
      'Moses@Exo.2.10-Rev',
      'Miriam@Exo.15.20-Mic',
    ]);
  });

  it('returns [] for empty / markup-only cells', () => {
    expect(parseRelations('')).toEqual([]);
    expect(parseRelations(' + ')).toEqual([]);
  });
});

describe('parseRefs', () => {
  it('splits a semicolon reference list', () => {
    expect(parseRefs('Exo.4.14; Exo.4.27; Luk.1.5')).toEqual(['Exo.4.14', 'Exo.4.27', 'Luk.1.5']);
  });
});

describe('stripMarkup', () => {
  it('removes strong/ref/br markup and leading #', () => {
    expect(stripMarkup('#A priest <strong="H0175">Aaron</strong><br>son of X')).toBe(
      'A priest Aaron son of X'
    );
  });
});

describe('parseTypeMarker', () => {
  it('classifies the section markers', () => {
    expect(parseTypeMarker('$========== PERSON(s)')).toBe('person');
    expect(parseTypeMarker('$========== PLACE')).toBe('place');
    expect(parseTypeMarker('$========== OTHER')).toBe('other');
    expect(parseTypeMarker('$========== PLACE+PERSON')).toBe('place+person');
  });
});

describe('imported TIPNR data', () => {
  it('has a sane set of entities, all keyed by a Strong\'s number', async () => {
    const data = JSON.parse(await readFile(join(DATA_DIR, 'stepbible-tipnr.json'), 'utf-8'));
    const entities = Object.values(data) as Array<{ id: string; type: string }>;
    expect(entities.length).toBeGreaterThan(4000);
    for (const e of entities) {
      expect(e.id).toMatch(/^[HG]\d/);
    }
    const persons = entities.filter((e) => e.type === 'person').length;
    const places = entities.filter((e) => e.type === 'place').length;
    expect(persons).toBeGreaterThan(3000);
    expect(places).toBeGreaterThan(900);
  });

  it('parses Aaron (H0175) with genealogy, names, and descriptions', async () => {
    const data = JSON.parse(await readFile(join(DATA_DIR, 'stepbible-tipnr.json'), 'utf-8'));
    const aaron = data['H0175'];
    expect(aaron).toBeDefined();
    expect(aaron.name).toBe('Aaron');
    expect(aaron.type).toBe('person');
    expect(aaron.gender).toBe('male');
    expect(aaron.strongs).toContain('H0175');
    expect(aaron.strongs).toContain('G0002');
    expect(aaron.parents).toContain('Amram@Exo.6.18-1Ch');
    expect(aaron.offspring).toContain('Eleazar@Exo.6.23-Ezr');
    expect(aaron.refs).toContain('Exo.4.14');
    expect(aaron.refs.length).toBeGreaterThan(300);
    expect(aaron.descriptions.briefest).toBe('High Priest');
    // Hebrew name form present
    const named = aaron.names.find((n: { significance: string }) => n.significance === 'Named');
    expect(named.lemma).toBe('אַהֲרֹן');
  });

  it('parses a place (Abana H0071) with geolocation', async () => {
    const data = JSON.parse(await readFile(join(DATA_DIR, 'stepbible-tipnr.json'), 'utf-8'));
    const abana = data['H0071'];
    expect(abana).toBeDefined();
    expect(abana.type).toBe('place');
    expect(abana.openBibleName).toBe('Abana');
    expect(abana.googleMapUrl).toMatch(/^https:\/\/www\.google\.com\/maps/);
  });

  it('builds a name index that maps common names to ids', async () => {
    const idx = JSON.parse(
      await readFile(join(DATA_DIR, 'stepbible-tipnr-name-index.json'), 'utf-8')
    );
    expect(idx['david']).toContain('H1732');
    expect(idx['aaron']).toContain('H0175');
  });
});
