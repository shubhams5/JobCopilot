/**
 * Builds Naukri SRP URLs that match live SEO + jobapi/v3/search query params.
 *
 * Example:
 *   node.js, react.js + Pune + 5 yrs →
 *   https://www.naukri.com/node-dot-js-react-dot-js-jobs-in-pune?k=node.js%2C%20react.js&l=pune&experience=5
 */

export function toNaukriSeoSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\./g, '-dot-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildNaukriSearchUrl(
  query: string,
  location?: string,
  experienceYears?: number,
) {
  const keyword = query.trim() || 'software';
  const keywordSlug = toNaukriSeoSlug(keyword);
  const locationRaw = location?.trim() ?? '';
  // "Pune, India" → use first city segment for SEO path / l= param
  const locationCity = locationRaw.split(',')[0]?.trim() ?? '';
  const locationSlug = locationCity ? toNaukriSeoSlug(locationCity) : '';

  const path = locationSlug
    ? `https://www.naukri.com/${keywordSlug}-jobs-in-${locationSlug}`
    : `https://www.naukri.com/${keywordSlug}-jobs`;

  const params = new URLSearchParams();
  params.set('k', keyword);
  if (locationCity) {
    params.set('l', locationCity.toLowerCase());
  }
  if (
    typeof experienceYears === 'number' &&
    Number.isFinite(experienceYears) &&
    experienceYears >= 0
  ) {
    params.set('experience', String(Math.round(experienceYears)));
  }

  return `${path}?${params.toString()}`;
}
