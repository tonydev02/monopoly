import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The rules module must replay and simulate without a browser, so its source may
// import only relative files, and none from the sim, render or ui folders.
// (DOM and Node globals are kept out by tsconfig.rules.json in `npm run typecheck`.)

const RULES_DIR = dirname(fileURLToPath(import.meta.url));
const SRC_DIR = resolve(RULES_DIR, '..');
const FORBIDDEN_FOLDERS = ['sim', 'render', 'ui'];

const IMPORT_PATTERNS = [
  /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g,
  /\bimport\s*['"]([^'"]+)['"]/g,
  /\b(?:import|require)\s*\(\s*['"`]([^'"`]+)['"`]/g,
];

function importSpecifiers(source: string): string[] {
  return IMPORT_PATTERNS.flatMap((pattern) =>
    [...source.matchAll(pattern)].map((match) => match[1] ?? ''),
  );
}

/** Returns one message per import that the rules module is not allowed to make. */
function forbiddenImports(source: string, file: string): string[] {
  const problems: string[] = [];
  for (const specifier of importSpecifiers(source)) {
    if (!specifier.startsWith('.')) {
      problems.push(`${file}: imports package "${specifier}"`);
      continue;
    }
    const target = relative(SRC_DIR, resolve(dirname(file), specifier));
    const folder = target.split(sep)[0] ?? '';
    if (target.startsWith('..')) {
      problems.push(`${file}: imports "${specifier}" from outside src`);
    } else if (FORBIDDEN_FOLDERS.includes(folder)) {
      problems.push(`${file}: imports "${specifier}" from src/${folder}`);
    }
  }
  return problems;
}

function rulesSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return rulesSourceFiles(path);
    return /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) ? [path] : [];
  });
}

describe('the import check', () => {
  const file = join(RULES_DIR, 'example.ts');

  it.each([
    ["import { Vector3 } from 'three';", 'three'],
    ["import * as THREE from 'three';", 'three'],
    ["import 'three/addons/controls/OrbitControls.js';", 'three/addons/controls/OrbitControls.js'],
    ["const three = await import('three');", 'three'],
    ["export { Scene } from 'three';", 'three'],
    ["import type { Scene } from 'three';", 'three'],
    ["import { readFileSync } from 'node:fs';", 'node:fs'],
    ["import {\n  a,\n  b,\n} from 'lodash';", 'lodash'],
  ])('rejects the package import in %j', (source, specifier) => {
    expect(forbiddenImports(source, file)).toEqual([`${file}: imports package "${specifier}"`]);
  });

  it.each(['sim', 'render', 'ui'])('rejects an import from src/%s', (folder) => {
    const source = `import { x } from '../${folder}/index.ts';`;
    expect(forbiddenImports(source, file)).toHaveLength(1);
  });

  it('rejects an import from outside src', () => {
    expect(forbiddenImports("import x from '../../package.json';", file)).toHaveLength(1);
  });

  it('allows imports inside src/rules and from the data folder', () => {
    const source = [
      "import { roll } from './dice.ts';",
      "import type { Board } from './board/types.ts';",
      "import data from '../data/game-data.json';",
    ].join('\n');
    expect(forbiddenImports(source, file)).toEqual([]);
  });
});

describe('src/rules', () => {
  it('has source files to check', () => {
    expect(rulesSourceFiles(RULES_DIR).length).toBeGreaterThan(0);
  });

  it('imports nothing from a package, Three.js, or the sim, render and ui folders', () => {
    const problems = rulesSourceFiles(RULES_DIR).flatMap((path) =>
      forbiddenImports(readFileSync(path, 'utf8'), path),
    );
    expect(problems).toEqual([]);
  });
});
