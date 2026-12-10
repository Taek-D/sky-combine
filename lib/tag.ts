/** 3-letter arcade tags. Blocks a short list of offensive combinations. */
export const TAG_LEN = 3;
export const TAG_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');

const BLOCKED = new Set([
  'ASS', 'FUK', 'FUC', 'FCK', 'FAG', 'CUM', 'DIK', 'DIC', 'KKK', 'NIG', 'NGR', 'SEX', 'TIT', 'XXX', 'CNT', 'KYS', 'WTF', 'NAZ', 'HTL',
]);

export function cleanTag(input: string): string {
  const t = input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, TAG_LEN);
  if (t.length === 0) return '???';
  if (BLOCKED.has(t)) return '***';
  return t;
}
