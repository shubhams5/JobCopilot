/** Prevents a second floating host while one already exists. */
export function canInjectJobCopilotHost(existingHostId: string | null): boolean {
  return !existingHostId;
}

/** Keep the first host; drop the rest (invalid duplicate id mounts). */
export function pickPrimaryHostIds(hostIds: string[]): string[] {
  if (!hostIds.length) return [];
  return [hostIds[0]];
}

export function permissionDeniedMessage(origin: string): string {
  return `Permission denied for ${origin}. JobCopilot will not inject on this site until Chrome grants host access.`;
}

export function pageControlsStayInteractive(widgetPointerEvents: 'auto' | 'none'): boolean {
  return widgetPointerEvents === 'none';
}
