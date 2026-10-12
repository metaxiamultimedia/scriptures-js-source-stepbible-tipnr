/**
 * Lazy registration entry point.
 *
 * Import this to register the TIPNR proper-noun source with @metaxia/scriptures.
 */

import { registerProperNoun } from '@metaxia/scriptures-core';
import { source } from './source.js';

/**
 * Register the TIPNR proper-noun source.
 */
export function registerAll(): void {
  registerProperNoun(source);
}

// Auto-register when this module is imported.
registerAll();
