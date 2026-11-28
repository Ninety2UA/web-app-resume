/**
 * The line under a capped field that says how many characters are left (ruling 132b: Ask on Home and the Agenda
 * Builder's goal, 500 characters each). It shows once 50 or fewer are left, so from 450 typed, and the field's
 * description points to it (aria-describedby) while it shows. The words are in src/content/shell.ts (CHARS_LEFT).
 */
export const LEFT_FROM = 50;

/** How many characters are left, or null while more than LEFT_FROM are. */
export function charsLeft(length: number, max: number): number | null {
  const left = max - length;
  return left <= LEFT_FROM ? Math.max(0, left) : null;
}

/** The line itself: "1 character left", otherwise "{n} characters left". */
export function leftLine(left: number, words: { readonly one: string; readonly many: string }): string {
  return left === 1 ? words.one : words.many.replace('{n}', String(left));
}
