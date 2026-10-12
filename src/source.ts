/**
 * Source configuration and data loading for STEPBible TIPNR proper nouns.
 */

import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFile } from 'fs/promises';
import type { ProperNoun, ProperNounMetadata, ProperNounSource } from '@metaxia/scriptures-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DATA_PATH = join(__dirname, '..', 'data');

const SOURCE_ID = 'stepbible-tipnr';

/**
 * Source metadata.
 */
export const metadata: ProperNounMetadata = {
  id: SOURCE_ID,
  name: 'TIPNR - Translators Individualised Proper Names with all References',
  license: 'CC BY 4.0',
  source: 'STEPBible.org / Tyndale House, Cambridge',
  urls: ['https://github.com/STEPBible/STEPBible-Data', 'https://www.stepbible.org/'],
};

/** entity id (uStrong) -> ProperNoun */
let entityCache: Map<string, ProperNoun> | undefined;
/** lowercased English name -> entity ids */
let nameIndexCache: Map<string, string[]> | undefined;
/** scripture ref (e.g. "Exo.4.14") -> entity ids */
let refIndexCache: Map<string, Set<string>> | undefined;

async function loadEntities(): Promise<Map<string, ProperNoun>> {
  if (entityCache) return entityCache;
  const content = await readFile(join(DATA_PATH, 'stepbible-tipnr.json'), 'utf-8');
  const data: Record<string, ProperNoun> = JSON.parse(content);
  entityCache = new Map(Object.entries(data));
  return entityCache;
}

async function loadNameIndex(): Promise<Map<string, string[]>> {
  if (nameIndexCache) return nameIndexCache;
  const content = await readFile(join(DATA_PATH, 'stepbible-tipnr-name-index.json'), 'utf-8');
  const data: Record<string, string[]> = JSON.parse(content);
  nameIndexCache = new Map(Object.entries(data));
  return nameIndexCache;
}

async function loadRefIndex(): Promise<Map<string, Set<string>>> {
  if (refIndexCache) return refIndexCache;
  const entities = await loadEntities();
  const index = new Map<string, Set<string>>();
  for (const entity of entities.values()) {
    for (const ref of entity.refs) {
      const set = index.get(ref) ?? new Set<string>();
      set.add(entity.id);
      index.set(ref, set);
    }
  }
  refIndexCache = index;
  return index;
}

/**
 * Normalize a unified Strong's number to the TIPNR key form (e.g. "h175" -> "H0175").
 * Leaves anything that doesn't look like a Strong's number unchanged.
 */
function normalizeId(strongsNumber: string): string {
  const match = strongsNumber.match(/^([HGhg])(\d+)([a-zA-Z]?)$/);
  if (!match) return strongsNumber;
  const [, prefix, num, suffix] = match;
  return `${prefix.toUpperCase()}${num.padStart(4, '0')}${suffix.toUpperCase()}`;
}

/**
 * The STEPBible TIPNR proper-noun source.
 */
export const source: ProperNounSource = {
  id: SOURCE_ID,
  metadata,
  dataPath: DATA_PATH,

  async lookupStrongs(strongsNumber: string): Promise<ProperNoun | undefined> {
    const entities = await loadEntities();
    return entities.get(normalizeId(strongsNumber)) ?? entities.get(strongsNumber);
  },

  async lookupName(name: string): Promise<ProperNoun[]> {
    const [entities, nameIndex] = await Promise.all([loadEntities(), loadNameIndex()]);
    const ids = nameIndex.get(name.toLowerCase()) ?? [];
    const results: ProperNoun[] = [];
    for (const id of ids) {
      const entity = entities.get(id);
      if (entity) results.push(entity);
    }
    return results;
  },

  async lookupUniqueName(uniqueName: string): Promise<ProperNoun | undefined> {
    const entities = await loadEntities();
    for (const entity of entities.values()) {
      if (entity.uniqueName === uniqueName) return entity;
    }
    return undefined;
  },

  async findByRef(ref: string): Promise<ProperNoun[]> {
    const [entities, refIndex] = await Promise.all([loadEntities(), loadRefIndex()]);
    const ids = refIndex.get(ref) ?? new Set<string>();
    const results: ProperNoun[] = [];
    for (const id of ids) {
      const entity = entities.get(id);
      if (entity) results.push(entity);
    }
    return results;
  },
};
