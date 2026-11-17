import assert from 'node:assert/strict';
import test from 'node:test';

// Keep these helpers inline so Node's test runner does not need TS path extensions.
function normalizeHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^www\./, '');
}

function builtinDomainKeyForHost(hostname: string): string | null {
  const host = normalizeHostname(hostname);
  for (const key of [
    'linkedin.com',
    'naukri.com',
    'indeed.com',
    'greenhouse.io',
    'lever.co',
    'myworkdayjobs.com',
    'ashbyhq.com',
  ]) {
    if (host === key || host.endsWith(`.${key}`)) return key;
  }
  return null;
}

type Prefs = {
  launchMode: 'auto' | 'manual';
  domainEnabled: Record<string, boolean>;
};

function defaultDomainEnabled(hostname: string, domainEnabled: Record<string, boolean>): boolean {
  const builtin = builtinDomainKeyForHost(hostname);
  if (builtin) return domainEnabled[builtin] !== false;
  const host = normalizeHostname(hostname);
  if (host in domainEnabled) return domainEnabled[host] !== false;
  return false;
}

function shouldAutoShowLauncher(args: {
  prefs: Prefs;
  hostname: string;
  pageEligible: boolean;
  forceActivate?: boolean;
}): boolean {
  if (args.forceActivate) return true;
  if (!args.pageEligible) return false;
  if (!defaultDomainEnabled(args.hostname, args.prefs.domainEnabled)) return false;
  return args.prefs.launchMode === 'auto';
}

function clampPosition(
  x: number,
  y: number,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = 8,
) {
  const maxX = Math.max(margin, viewport.width - size.width - margin);
  const maxY = Math.max(margin, viewport.height - size.height - margin);
  return {
    x: Math.min(Math.max(margin, x), maxX),
    y: Math.min(Math.max(margin, y), maxY),
  };
}

function dockPosition(
  dock: string,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = 16,
) {
  if (dock === 'none') return null;
  if (dock === 'bottom-right') {
    return clampPosition(viewport.width - size.width - margin, viewport.height - size.height - margin, size, viewport, margin);
  }
  return clampPosition(margin, viewport.height - size.height - margin, size, viewport, margin);
}

function nearestDock(
  position: { x: number; y: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  threshold = 28,
) {
  const nearLeft = position.x <= threshold;
  const nearRight = position.x + size.width >= viewport.width - threshold;
  const nearBottom = position.y + size.height >= viewport.height - threshold;
  if (nearBottom && nearRight) return 'bottom-right';
  if (nearBottom && nearLeft) return 'bottom-left';
  return 'none';
}

function didDragExceedThreshold(
  start: { x: number; y: number },
  current: { x: number; y: number },
  threshold = 6,
) {
  const dx = current.x - start.x;
  const dy = current.y - start.y;
  return dx * dx + dy * dy >= threshold * threshold;
}

test('unsupported websites stay hidden unless force-activated', () => {
  const prefs = { launchMode: 'auto' as const, domainEnabled: {} };
  assert.equal(shouldAutoShowLauncher({ prefs, hostname: 'example.com', pageEligible: false }), false);
  assert.equal(
    shouldAutoShowLauncher({ prefs, hostname: 'example.com', pageEligible: true, forceActivate: true }),
    true,
  );
});

test('manual launch mode hides auto launcher on eligible pages', () => {
  const prefs = { launchMode: 'manual' as const, domainEnabled: { 'linkedin.com': true } };
  assert.equal(shouldAutoShowLauncher({ prefs, hostname: 'linkedin.com', pageEligible: true }), false);
});

test('per-domain disable blocks auto launcher', () => {
  const prefs = { launchMode: 'auto' as const, domainEnabled: { 'linkedin.com': false } };
  assert.equal(defaultDomainEnabled('www.linkedin.com', prefs.domainEnabled), false);
  assert.equal(shouldAutoShowLauncher({ prefs, hostname: 'www.linkedin.com', pageEligible: true }), false);
});

test('clamp keeps the widget inside the viewport', () => {
  assert.deepEqual(
    clampPosition(-40, 900, { width: 52, height: 52 }, { width: 400, height: 300 }),
    { x: 8, y: 240 },
  );
});

test('dock and nearest-dock restore edge positions', () => {
  const size = { width: 52, height: 52 };
  const viewport = { width: 800, height: 600 };
  assert.deepEqual(dockPosition('bottom-right', size, viewport), {
    x: 800 - 52 - 16,
    y: 600 - 52 - 16,
  });
  assert.equal(nearestDock({ x: 4, y: 560 }, size, viewport), 'bottom-left');
});

test('small pointer jitter does not count as a drag', () => {
  assert.equal(didDragExceedThreshold({ x: 10, y: 10 }, { x: 12, y: 11 }), false);
  assert.equal(didDragExceedThreshold({ x: 10, y: 10 }, { x: 20, y: 20 }), true);
});
