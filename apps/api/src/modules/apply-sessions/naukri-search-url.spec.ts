import {
  buildNaukriSearchUrl,
  toNaukriSeoSlug,
} from './naukri-search-url';

describe('naukri-search-url', () => {
  it('maps dots to -dot- in SEO slugs', () => {
    expect(toNaukriSeoSlug('node.js, react.js')).toBe(
      'node-dot-js-react-dot-js',
    );
  });

  it('builds jobs-in-{city} path with k, l, and experience params', () => {
    const url = buildNaukriSearchUrl(
      'node.js, react.js, nextjs, nestjs',
      'Pune, India',
      5,
    );

    expect(url).toContain(
      'https://www.naukri.com/node-dot-js-react-dot-js-nextjs-nestjs-jobs-in-pune?',
    );
    const parsed = new URL(url);
    expect(parsed.searchParams.get('k')).toBe(
      'node.js, react.js, nextjs, nestjs',
    );
    expect(parsed.searchParams.get('l')).toBe('pune');
    expect(parsed.searchParams.get('experience')).toBe('5');
  });

  it('omits -in- segment and l when location is missing', () => {
    const url = buildNaukriSearchUrl('Backend Engineer');
    expect(url.startsWith('https://www.naukri.com/backend-engineer-jobs?')).toBe(
      true,
    );
    const parsed = new URL(url);
    expect(parsed.searchParams.get('k')).toBe('Backend Engineer');
    expect(parsed.searchParams.get('l')).toBeNull();
    expect(parsed.searchParams.get('experience')).toBeNull();
  });

  it('omits experience when not provided', () => {
    const url = buildNaukriSearchUrl('Full Stack Developer', 'Bengaluru');
    const parsed = new URL(url);
    expect(parsed.pathname).toBe('/full-stack-developer-jobs-in-bengaluru');
    expect(parsed.searchParams.get('l')).toBe('bengaluru');
    expect(parsed.searchParams.get('experience')).toBeNull();
  });
});
