/**
 * Two letters for an avatar: the first letters of the first two parts of a
 * name ("demo_admin" → "DA"), or its first two letters ("admin" → "AD").
 * Pure, unit-tested.
 */
export function initials(name: string): string {
  const parts = name.trim().split(/[\s._@+-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const letters = parts.length > 1 ? parts[0]!.charAt(0) + parts[1]!.charAt(0) : parts[0]!.slice(0, 2);
  return letters.toUpperCase();
}
