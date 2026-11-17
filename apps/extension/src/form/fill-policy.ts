/** Final application controls are never clicked by the extension. */
export function isFinalSubmitLabel(
  type: string | null | undefined,
  text: string,
): boolean {
  if (type && /^(submit|image)$/i.test(type)) return true;
  const label = text.replace(/\s+/g, " ").trim();
  return /^(apply|apply now|easy apply|submit|submit application|send application|submit your application)$/i.test(
    label,
  );
}

export function didFormChange(previous: string[], next: string[]): boolean {
  if (previous.length !== next.length) return true;
  const left = [...previous].sort();
  const right = [...next].sort();
  return left.some((value, index) => value !== right[index]);
}

export function optionMatches(option: string, value: string): boolean {
  const left = option.trim().toLowerCase();
  const right = value.trim().toLowerCase();
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}
