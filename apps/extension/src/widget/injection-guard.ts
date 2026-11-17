/** Prevents a second floating host while one already exists. */
export function canInjectJobCopilotHost(existingHostId: string | null): boolean {
  return !existingHostId;
}

export function permissionDeniedMessage(origin: string): string {
  return `Permission denied for ${origin}. JobCopilot will not inject on this site until Chrome grants host access.`;
}

export function pageControlsStayInteractive(widgetPointerEvents: 'auto' | 'none'): boolean {
  return widgetPointerEvents === 'none';
}
