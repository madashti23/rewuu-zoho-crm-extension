#!/usr/bin/env node
/**
 * Wording & brand compliance scanner for Rewuu Feedback Forms.
 *
 * Enforces:
 *  - Required canonical terms in README.md and MARKETPLACE_LISTING.md:
 *      Company:  Rewuu
 *      Product:  Rewuu Feedback Forms
 *      Category: AI customer feedback software
 *  - Zero banned phrases or competitor names anywhere in repo text files.
 */

import { readdir, readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP_DIRECTORIES = new Set(['node_modules', 'dist', '.git', 'data']);
const SKIP_FILES = new Set(['package-lock.json', 'scripts/wording-scan.mjs', 'LICENSE']);
const TEXT_EXTENSIONS = new Set(['.md', '.ts', '.js', '.mjs', '.json', '.txt', '.yml', '.yaml', '.html', '.css', '.toml']);

// Built piece by piece so this file never triggers itself if scanned.
export const BANNED_RULES = [
  { label: 'interview', pattern: new RegExp('\\binter' + 'view(s|ed|ing)?\\b', 'i') },
  { label: 'AI survey generator', pattern: new RegExp('\\bAI\\s+' + 'survey\\s+generator\\b', 'i') },
  { label: 'CSAT', pattern: new RegExp('\\bCS' + 'AT\\b', 'i') },
  { label: 'NPS', pattern: new RegExp('\\bNP' + 'S\\b', 'i') },
  { label: 'ratings', pattern: new RegExp('\\brat' + 'ings?\\b', 'i') },
  { label: 'feedback analytics', pattern: new RegExp('\\bfeedback\\s+' + 'analytics\\b', 'i') },
  { label: 'competitor:typeform', pattern: new RegExp('\\btype' + 'form\\b', 'i') },
  { label: 'competitor:surveymonkey', pattern: new RegExp('\\bsurvey' + 'monkey\\b', 'i') },
  { label: 'competitor:qualtrics', pattern: new RegExp('\\bqual' + 'trics\\b', 'i') },
  { label: 'competitor:jotform', pattern: new RegExp('\\bjot' + 'form\\b', 'i') },
  { label: 'competitor:medallia', pattern: new RegExp('\\bmedal' + 'lia\\b', 'i') },
  { label: 'competitor:delighted', pattern: new RegExp('\\bdelight' + 'ed\\b', 'i') },
  { label: 'competitor:hotjar', pattern: new RegExp('\\bhot' + 'jar\\b', 'i') },
  { label: 'competitor:sprig', pattern: new RegExp('\\bspr' + 'ig\\b', 'i') },
  { label: 'competitor:usertesting', pattern: new RegExp('\\buser' + 'testing\\b', 'i') },
  { label: 'competitor:dovetail', pattern: new RegExp('\\bdove' + 'tail\\b', 'i') },
  { label: 'competitor:google-forms', pattern: new RegExp('\\bgoogle\\s+' + 'forms\\b', 'i') },
  { label: 'competitor:survicate', pattern: new RegExp('\\bsurvi' + 'cate\\b', 'i') },
  { label: 'competitor:asknicely', pattern: new RegExp('\\bask' + 'nicely\\b', 'i') },
];

export const REQUIRED_CANONICAL_TERMS = [
  'Rewuu',
  'Rewuu Feedback Forms',
  'AI customer feedback software',
];

async function* walk(directory, rootDir) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.env.example') continue;
    const full = join(directory, entry.name);
    const rel = relative(rootDir, full);
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name)) continue;
      yield* walk(full, rootDir);
      continue;
    }
    if (SKIP_FILES.has(rel)) continue;
    const dot = entry.name.lastIndexOf('.');
    const ext = dot >= 0 ? entry.name.slice(dot) : '';
    if (!TEXT_EXTENSIONS.has(ext) && entry.name !== '.env.example') continue;
    yield full;
  }
}

export async function scanDirectory(rootDir) {
  const findings = [];

  for await (const file of walk(rootDir, rootDir)) {
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch {
      continue;
    }
    const rel = relative(rootDir, file);
    const lines = text.split('\n');
    lines.forEach((line, index) => {
      for (const rule of BANNED_RULES) {
        if (rule.pattern.test(line)) {
          findings.push({
            file: rel,
            line: index + 1,
            phrase: rule.label,
            text: line.trim().slice(0, 160),
          });
        }
      }
    });
  }

  for (const docFile of ['README.md', 'MARKETPLACE_LISTING.md']) {
    try {
      const content = await readFile(join(rootDir, docFile), 'utf8');
      for (const term of REQUIRED_CANONICAL_TERMS) {
        if (!content.includes(term)) {
          findings.push({
            file: docFile,
            line: 1,
            phrase: `missing-required:${term}`,
            text: `Missing required canonical term "${term}"`,
          });
        }
      }
    } catch {
      findings.push({
        file: docFile,
        line: 1,
        phrase: 'missing-file',
        text: `Required document ${docFile} not found`,
      });
    }
  }

  return findings;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const findings = await scanDirectory(rootDir);
  if (findings.length === 0) {
    if (!process.argv.includes('--quiet')) {
      console.log('Wording check: clean. Canonical terms present and zero banned phrases found.');
    }
    process.exit(0);
  }
  console.error(`Wording check: ${findings.length} finding(s).`);
  for (const f of findings) {
    console.error(`  ${f.file}:${f.line}  [${f.phrase}]  ${f.text}`);
  }
  process.exit(1);
}
