import { BUILTIN_DOMAIN_KEYS, builtinDomainKeyForHost, normalizeHostname } from '../sites/supported';

export type WidgetLaunchMode = 'auto' | 'manual';
export type WidgetDock = 'none' | 'left' | 'right' | 'bottom-left' | 'bottom-right';

export type WidgetPrefs = {
  launchMode: WidgetLaunchMode;
  domainEnabled: Record<string, boolean>;
  position: { x: number; y: number } | null;
  minimized: boolean;
  dock: WidgetDock;
};

export type WidgetChromeState = {
  position: { x: number; y: number };
  minimized: boolean;
  dock: WidgetDock;
  hidden: boolean;
};

const STORAGE_KEY = 'jobcopilotWidgetPrefs';

export const DEFAULT_WIDGET_PREFS: WidgetPrefs = {
  launchMode: 'auto',
  domainEnabled: Object.fromEntries(BUILTIN_DOMAIN_KEYS.map((key) => [key, true])),
  position: null,
  minimized: false,
  dock: 'bottom-left',
};

export function defaultDomainEnabled(hostname: string, domainEnabled: Record<string, boolean>): boolean {
  const builtin = builtinDomainKeyForHost(hostname);
  if (builtin) {
    return domainEnabled[builtin] !== false;
  }
  const host = normalizeHostname(hostname);
  if (host in domainEnabled) {
    return domainEnabled[host] !== false;
  }
  // Generic portals stay off until the user activates or enables the host.
  return false;
}

export function shouldAutoShowLauncher(args: {
  prefs: WidgetPrefs;
  hostname: string;
  pageEligible: boolean;
  forceActivate?: boolean;
}): boolean {
  if (args.forceActivate) return true;
  if (!args.pageEligible) return false;
  if (!defaultDomainEnabled(args.hostname, args.prefs.domainEnabled)) return false;
  return args.prefs.launchMode === 'auto';
}

export function clampPosition(
  x: number,
  y: number,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = 8,
): { x: number; y: number } {
  const maxX = Math.max(margin, viewport.width - size.width - margin);
  const maxY = Math.max(margin, viewport.height - size.height - margin);
  return {
    x: Math.min(Math.max(margin, x), maxX),
    y: Math.min(Math.max(margin, y), maxY),
  };
}

export function dockPosition(
  dock: WidgetDock,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = 16,
): { x: number; y: number } | null {
  if (dock === 'none') return null;
  if (dock === 'left') {
    return clampPosition(margin, (viewport.height - size.height) / 2, size, viewport, margin);
  }
  if (dock === 'right') {
    return clampPosition(viewport.width - size.width - margin, (viewport.height - size.height) / 2, size, viewport, margin);
  }
  if (dock === 'bottom-right') {
    return clampPosition(viewport.width - size.width - margin, viewport.height - size.height - margin, size, viewport, margin);
  }
  return clampPosition(margin, viewport.height - size.height - margin, size, viewport, margin);
}

export function nearestDock(
  position: { x: number; y: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  threshold = 28,
): WidgetDock {
  const centerX = position.x + size.width / 2;
  const centerY = position.y + size.height / 2;
  const nearLeft = position.x <= threshold;
  const nearRight = position.x + size.width >= viewport.width - threshold;
  const nearBottom = position.y + size.height >= viewport.height - threshold;
  if (nearBottom && nearRight) return 'bottom-right';
  if (nearBottom && nearLeft) return 'bottom-left';
  if (nearLeft && centerY > viewport.height * 0.25 && centerY < viewport.height * 0.75) return 'left';
  if (nearRight && centerY > viewport.height * 0.25 && centerY < viewport.height * 0.75) return 'right';
  return 'none';
}

export function didDragExceedThreshold(
  start: { x: number; y: number },
  current: { x: number; y: number },
  threshold = 6,
): boolean {
  const dx = current.x - start.x;
  const dy = current.y - start.y;
  return dx * dx + dy * dy >= threshold * threshold;
}

export function normalizeWidgetPrefs(raw: unknown): WidgetPrefs {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<WidgetPrefs>;
  const domainEnabled = { ...DEFAULT_WIDGET_PREFS.domainEnabled };
  if (value.domainEnabled && typeof value.domainEnabled === 'object') {
    for (const [key, enabled] of Object.entries(value.domainEnabled)) {
      domainEnabled[key] = enabled !== false;
    }
  }
  const position =
    value.position &&
    typeof value.position.x === 'number' &&
    typeof value.position.y === 'number'
      ? { x: value.position.x, y: value.position.y }
      : null;
  return {
    launchMode: value.launchMode === 'manual' ? 'manual' : 'auto',
    domainEnabled,
    position,
    minimized: value.minimized === true,
    dock:
      value.dock === 'left' ||
      value.dock === 'right' ||
      value.dock === 'bottom-right' ||
      value.dock === 'none' ||
      value.dock === 'bottom-left'
        ? value.dock
        : DEFAULT_WIDGET_PREFS.dock,
  };
}

export async function getWidgetPrefs(): Promise<WidgetPrefs> {
  const stored = await browser.storage.local.get(STORAGE_KEY);
  return normalizeWidgetPrefs(stored[STORAGE_KEY]);
}

export async function saveWidgetPrefs(prefs: Partial<WidgetPrefs>): Promise<WidgetPrefs> {
  const current = await getWidgetPrefs();
  const next = normalizeWidgetPrefs({
    ...current,
    ...prefs,
    domainEnabled: {
      ...current.domainEnabled,
      ...(prefs.domainEnabled ?? {}),
    },
  });
  await browser.storage.local.set({ [STORAGE_KEY]: next });
  return next;
}

export function pageHiddenKey(hostname: string): string {
  return `jobcopilot:widgetHidden:${normalizeHostname(hostname)}`;
}
