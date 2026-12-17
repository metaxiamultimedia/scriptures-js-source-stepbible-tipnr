/**
 * Import script for STEPBible TIPNR proper-nouns data.
 *
 * Downloads the TIPNR file from GitHub (pinned commit) and converts it to JSON.
 *
 * Usage: npm run import
 */

import { mkdir, writeFile, readFile } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import type { ProperNoun, ProperNounName, ProperNounType } from '@metaxia/scriptures-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT_DIR = join(__dirname, '..');
const DATA_DIR = join(ROOT_DIR, 'data');
const SOURCE_DIR = join(ROOT_DIR, 'source');

/**
 * STEPBible-Data commit hash for reproducible imports.
 * The shipped data/*.json was generated from this commit.
 * Update this (and re-run `npm run import`) to upgrade to newer data.
 */
const STEPBIBLE_COMMIT = 'aca7d691414e00b0d669157d98bfd68195e64e1e';

const SOURCE_FILENAME =
  'TIPNR - Translators Individualised Proper Names with all References - STEPBible.org CC BY.txt';

const SOURCE_URL =
  `https://raw.githubusercontent.com/STEPBible/STEPBible-Data/${STEPBIBLE_COMMIT}/Proper%20Nouns/` +
  'TIPNR%20-%20Translators%20Individualised%20Proper%20Names%20with%20all%20References%20-%20STEPBible.org%20CC%20BY.txt';

/**
 * Download a file from a URL.
 */
async function downloadFile(url: string, destPath: string): Promise<void> {
  console.log(`  Downloading: ${url}`);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download ${url}: ${response.statusText}`);
  }
  const text = await response.text();
  await writeFile(destPath, text, 'utf-8');
  console.log(`  Saved to: ${destPath}`);
}

/** Split a line into tab-separated fields, trimming trailing padding tabs. */
function fields(line: string): string[] {
  return line.replace(/\r$/, '').split('\t');
}

/** Clean a cell value: trim whitespace and a trailing lone ">" layout marker. */
function clean(value: string | undefined): string {
  if (!value) return '';
  return value.replace(/\r$/, '').replace(/\s*>\s*$/, '').trim();
}

/**
 * Parse a list of "@"-keyed unique-name references from a genealogy/relation cell.
 * e.g. "Amram@Exo.6.18-1Ch + Jochebed@Exo.6.20-Num" -> both names
 *      "Moses@Exo.2.10-Rev, Miriam@Exo.15.20-Mic"   -> both names
 * Split on "+" and ",", drop empties and bare "(d)/(a)" markers left dangling.
 */
function parseRelations(cell: string): string[] {
  const value = clean(cell);
  if (!value) return [];
  return value
    .split(/\s*[+,]\s*/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '+' && s.includes('@'));
}

/**
 * Parse the semicolon-separated reference list of a sub-record into an array.
 * e.g. "Exo.4.14; Exo.4.27; Luk.1.5" -> ["Exo.4.14", "Exo.4.27", "Luk.1.5"]
 */
function parseRefs(cell: string): string[] {
  const value = clean(cell);
  if (!value) return [];
  return value
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Parse the `dStrong«eStrong=Heb/Grk` sub-record column.
 * e.g. "H0175«H0175=אַהֲרֹן" -> { dStrong: "H0175", eStrong: "H0175", lemma: "אַהֲרֹן" }
 */
function parseStrongsCell(cell: string): {
  dStrong?: string;
  eStrong?: string;
  lemma?: string;
} {
  const value = clean(cell);
  if (!value) return {};
  // Split dStrong « eStrong=lemma  (« is U+00AB)
  const [dPart, rest] = value.split('«');
  const dStrong = dPart?.trim() || undefined;
  if (rest === undefined) {
    return { dStrong };
  }
  const eqIdx = rest.indexOf('=');
  if (eqIdx === -1) {
    return { dStrong, eStrong: rest.trim() || undefined };
  }
  const eStrong = rest.slice(0, eqIdx).trim() || undefined;
  const lemma = rest.slice(eqIdx + 1).trim() || undefined;
  return { dStrong, eStrong, lemma };
}

/** Strip STEPBible markup from the summary to a plain-text form. */
function stripMarkup(summary: string): string {
  return summary
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?strong[^>]*>/gi, '')
    .replace(/<\/?ref[^>]*>/gi, '')
    .replace(/^#/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The record-type marker, e.g. "$========== PERSON(s)" -> "person". */
function parseTypeMarker(line: string): ProperNounType | undefined {
  const upper = line.toUpperCase();
  if (upper.includes('PLACE') && upper.includes('PERSON')) return 'place+person';
  if (upper.includes('PERSON')) return 'person';
  if (upper.includes('PLACE')) return 'place';
  if (upper.includes('OTHER')) return 'other';
  return undefined;
}

/** Parse "Name@Ref=uStrong" head-cell into its parts. */
function parseHeadKey(cell: string): { name: string; uniqueName: string; id: string } {
  const value = clean(cell);
  const eqIdx = value.lastIndexOf('=');
  const uniqueName = eqIdx === -1 ? value : value.slice(0, eqIdx).trim();
  const id = eqIdx === -1 ? '' : value.slice(eqIdx + 1).trim();
  const name = uniqueName.split('@')[0]?.split('|').pop()?.trim() || uniqueName;
  return { name, uniqueName, id };
}

interface RawRecord {
  type: ProperNounType;
  lines: string[];
}

/** Split the file body into raw records keyed by their `$========== TYPE` marker. */
function splitRecords(content: string): RawRecord[] {
  const lines = content.split('\n');
  const records: RawRecord[] = [];
  let current: RawRecord | undefined;

  for (const raw of lines) {
    const line = raw.replace(/\r$/, '');
    if (line.startsWith('$==========')) {
      const type = parseTypeMarker(line);
      // Section-definition markers (no space after ====) appear before data begins;
      // treat any typed marker as the start of a new record and let empty ones be skipped.
      if (type) {
        current = { type, lines: [] };
        records.push(current);
      } else {
        current = undefined;
      }
      continue;
    }
    if (current) {
      current.lines.push(line);
    }
  }
  return records;
}

/** A sub-record line starts with the en-dash "– " (U+2013). */
function isSubRecord(line: string): boolean {
  return line.startsWith('– ') || line.startsWith('–\t');
}

/** A description line like "@Brief= ...". */
function parseDescriptionLine(line: string): { key: string; value: string } | undefined {
  const m = line.match(/^@(\w+)=\s?(.*)$/);
  if (!m) return undefined;
  return { key: m[1].toLowerCase(), value: m[2].replace(/\r$/, '').trim() };
}

/**
 * Convert one raw record into a ProperNoun. Returns undefined for non-data
 * records (section headers / empty blocks) that slip through.
 */
function parseRecord(record: RawRecord): ProperNoun | undefined {
  const dataLines = record.lines.filter((l) => l.trim().length > 0 && !/^‖/.test(l));
  if (dataLines.length === 0) return undefined;

  // Head line: first non-sub, non-description, non-marker line with a key cell.
  const headIdx = dataLines.findIndex(
    (l) => !isSubRecord(l) && !l.startsWith('@') && clean(fields(l)[0]).length > 0
  );
  if (headIdx === -1) return undefined;

  const headFields = fields(dataLines[headIdx]);
  const head = parseHeadKey(headFields[0]);
  // A real entity's unified id is always a Strong's number (H#### / G####).
  // This drops the lingering column-header rows ("UniqueName=uStrong", etc.).
  if (!/^[HG]\d/.test(head.id)) {
    return undefined;
  }

  const entity: ProperNoun = {
    source: 'stepbible-tipnr',
    id: head.id,
    name: head.name,
    uniqueName: head.uniqueName,
    type: record.type,
    names: [],
    strongs: [],
    refs: [],
  };

  // Head-line columns differ by type.
  if (record.type === 'place') {
    //  0:key 1:OpenBibleName=Near 2:Founder 3:People 4:GoogleMap 5:Palopenmaps 6:Area 7:#summary 8:Type
    entity.openBibleName = clean(headFields[1]) || undefined;
    entity.founders = parseRelations(headFields[2] || '');
    entity.inhabitants = parseRelations(headFields[3] || '');
    entity.googleMapUrl = clean(headFields[4]) || undefined;
    entity.palopenmapsUrl = clean(headFields[5]) || undefined;
    entity.geographicalArea = clean(headFields[6]) || undefined;
    const summary = clean(headFields[7]);
    if (summary) entity.summary = summary;
  } else if (record.type === 'person' || record.type === 'place+person') {
    //  0:key 1:Description 2:Parents 3:Siblings 4:Partners 5:Offspring 6:Tribe 7:#summary 8:Type
    entity.description = clean(headFields[1]) || undefined;
    entity.parents = parseRelations(headFields[2] || '');
    entity.siblings = parseRelations(headFields[3] || '');
    entity.partners = parseRelations(headFields[4] || '');
    entity.offspring = parseRelations(headFields[5] || '');
    entity.tribe = clean(headFields[6]) || undefined;
    const summary = clean(headFields[7]);
    if (summary) entity.summary = summary;
    const type = clean(headFields[8]).toLowerCase();
    if (type === 'male' || type === 'female') entity.gender = type;
  } else {
    //  OTHER: 0:key 1:Description ... #summary
    entity.description = clean(headFields[1]) || undefined;
    const summaryCell = headFields.find((f) => clean(f).startsWith('#'));
    if (summaryCell) entity.summary = clean(summaryCell);
  }

  // Sub-records (name forms) and description lines.
  const descriptions: NonNullable<ProperNoun['descriptions']> = {};
  const allStrongs = new Set<string>();
  const allRefs = new Set<string>();

  for (let i = headIdx + 1; i < dataLines.length; i++) {
    const line = dataLines[i];

    if (isSubRecord(line)) {
      const f = fields(line);
      const significance = f[0].replace(/^–\s*/, '').trim();
      const uniqueName = clean(f[1]);
      const strongs = parseStrongsCell(f[2] || '');
      const translation = clean(f[3]) || undefined;
      const refs = parseRefs(f[4] || '');

      const nameForm: ProperNounName = {
        significance,
        uniqueName,
        strongsDisambiguated: strongs.dStrong,
        strongsExtended: strongs.eStrong,
        lemma: strongs.lemma,
        translation,
        refs,
      };
      entity.names.push(nameForm);

      if (significance.toLowerCase() !== 'total') {
        if (strongs.dStrong) allStrongs.add(strongs.dStrong);
        for (const r of refs) allRefs.add(r);
      }
      continue;
    }

    const desc = parseDescriptionLine(line);
    if (desc) {
      if (desc.key === 'briefest') descriptions.briefest = desc.value || undefined;
      else if (desc.key === 'brief') descriptions.brief = desc.value || undefined;
      else if (desc.key === 'short') descriptions.short = desc.value || undefined;
      else if (desc.key === 'article') descriptions.article = desc.value || undefined;
    }
  }

  entity.strongs = Array.from(allStrongs);
  entity.refs = Array.from(allRefs);
  if (Object.values(descriptions).some((v) => v)) {
    entity.descriptions = descriptions;
  }

  return entity;
}

/**
 * Build the output structures from a flat list of entities:
 * - entities keyed by id (uStrong)
 * - a name index (lowercased English name -> id[])
 */
function buildOutput(entities: ProperNoun[]) {
  const byId: Record<string, ProperNoun> = {};
  const nameIndex: Record<string, string[]> = {};

  for (const entity of entities) {
    // If two records share a uStrong, keep the first and skip duplicates.
    if (byId[entity.id]) continue;
    byId[entity.id] = entity;

    const key = entity.name.toLowerCase();
    (nameIndex[key] ||= []).push(entity.id);
  }

  return { byId, nameIndex };
}

async function main(): Promise<void> {
  console.log('STEPBible TIPNR Proper-Nouns Import');
  console.log('===================================\n');

  await mkdir(DATA_DIR, { recursive: true });
  await mkdir(SOURCE_DIR, { recursive: true });

  const sourcePath = join(SOURCE_DIR, SOURCE_FILENAME);
  try {
    await readFile(sourcePath, 'utf-8');
    console.log('  Using cached source file');
  } catch {
    await downloadFile(SOURCE_URL, sourcePath);
  }

  const content = await readFile(sourcePath, 'utf-8');
  const records = splitRecords(content);
  console.log(`  Split ${records.length} raw records`);

  const entities: ProperNoun[] = [];
  for (const record of records) {
    const entity = parseRecord(record);
    if (entity) entities.push(entity);
  }

  const counts = entities.reduce<Record<string, number>>((acc, e) => {
    acc[e.type] = (acc[e.type] || 0) + 1;
    return acc;
  }, {});
  console.log(`  Parsed ${entities.length} entities:`, counts);

  const { byId, nameIndex } = buildOutput(entities);

  await writeFile(
    join(DATA_DIR, 'stepbible-tipnr.json'),
    JSON.stringify(byId, null, 0),
    'utf-8'
  );
  await writeFile(
    join(DATA_DIR, 'stepbible-tipnr-name-index.json'),
    JSON.stringify(nameIndex, null, 0),
    'utf-8'
  );

  console.log(`\n===================================`);
  console.log(`Wrote ${Object.keys(byId).length} entities, ${Object.keys(nameIndex).length} name keys`);
  console.log('Done!');
}

// Only run main when executed directly (not when imported by tests).
if (process.argv[1]?.includes('import.ts') || process.argv[1]?.includes('import.js')) {
  main().catch((error) => {
    console.error('Import failed:', error);
    process.exit(1);
  });
}

export {
  fields,
  clean,
  parseRelations,
  parseRefs,
  parseStrongsCell,
  stripMarkup,
  parseTypeMarker,
  parseHeadKey,
  splitRecords,
  parseRecord,
  buildOutput,
};
