/**
 * Word-boundary and alias-aware skill & keyword matching.
 * Prevents false positives such as "Go" matching "MongoDB"/"good",
 * "Java" matching "JavaScript", "C" matching "CSS"/"CI/CD", or "SQL" matching "NoSQL".
 */

const SKILL_ALIAS_GROUPS: string[][] = [
  ['postgresql', 'postgres', 'psql'],
  ['node.js', 'nodejs', 'node'],
  ['react.js', 'reactjs', 'react'],
  ['next.js', 'nextjs', 'next'],
  ['nestjs', 'nest.js', 'nest'],
  ['express.js', 'expressjs', 'express'],
  ['typescript', 'ts'],
  ['javascript', 'js', 'ecmascript'],
  ['kubernetes', 'k8s'],
  ['amazon web services', 'aws'],
  ['google cloud platform', 'google cloud', 'gcp'],
  ['mongodb', 'mongo'],
  ['golang', 'go'],
  ['c#', 'csharp', 'c sharp'],
  ['c++', 'cpp'],
  ['ci/cd', 'cicd', 'ci cd'],
  ['elasticsearch', 'elastic search', 'elastic'],
  ['graphql', 'graph ql'],
  ['rest', 'restful', 'rest api'],
  ['spring boot', 'springboot'],
  ['fastapi', 'fast api'],
  ['python', 'py'],
  ['tailwindcss', 'tailwind css', 'tailwind'],
  ['vue.js', 'vuejs', 'vue'],
  ['angular.js', 'angularjs', 'angular'],
  ['docker', 'containers'],
  ['redis', 'redis cache'],
];

const ALIAS_LOOKUP = buildAliasLookup();

function buildAliasLookup(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const group of SKILL_ALIAS_GROUPS) {
    const normalizedGroup = group.map((term) => normalizeForLookup(term));
    for (const key of normalizedGroup) {
      map.set(key, normalizedGroup);
    }
  }
  return map;
}

function normalizeForLookup(value: string): string {
  return value.toLowerCase().trim().replace(/\s+/g, ' ');
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Checks whether `term` appears in `text` on clean token boundaries.
 * Uses lookarounds over `[a-z0-9+#]` so "Java" never matches "JavaScript",
 * "Go" never matches "MongoDB"/"good", "SQL" never matches "NoSQL",
 * and "C" never matches "C++" or "C#" or "CSS".
 */
export function matchesTermWithBoundaries(text: string, term: string): boolean {
  const normalizedTerm = normalizeForLookup(term);
  if (!normalizedTerm || !text) {
    return false;
  }

  const haystack = text.toLowerCase();
  const escaped = escapeRegex(normalizedTerm).replace(/\\ /g, '[\\s\\-_/]+');
  const pattern = new RegExp(
    `(?<![a-z0-9+#])${escaped}(?![a-z0-9+#])`,
    'i',
  );
  return pattern.test(haystack);
}

/**
 * Expands a skill term into itself plus known aliases.
 */
export function expandSkillAliases(term: string): string[] {
  const normalized = normalizeForLookup(term);
  if (!normalized) {
    return [];
  }

  const group = ALIAS_LOOKUP.get(normalized);
  if (group) {
    return group;
  }

  // Handle dotted ".js" suffix variations generically (e.g. "svelte.js" <-> "sveltejs")
  if (normalized.endsWith('.js')) {
    const base = normalized.slice(0, -3);
    return [normalized, `${base}js`, base];
  }
  if (normalized.endsWith('js') && normalized.length > 3) {
    const base = normalized.slice(0, -2);
    return [normalized, `${base}.js`];
  }

  return [normalized];
}

export function matchesSkill(text: string, skill: string): boolean {
  const variants = expandSkillAliases(skill);
  return variants.some((variant) => matchesTermWithBoundaries(text, variant));
}

export function findSkillMatches(text: string, skills: string[]): string[] {
  return skills.filter((skill) => matchesSkill(text, skill));
}

export function findKeywordMatches(text: string, keywords: string[]): string[] {
  return keywords.filter((keyword) => matchesTermWithBoundaries(text, keyword));
}
