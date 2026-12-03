import { randomBytes } from 'node:crypto';

// No 0, 1, I, L or O, so numbers are easy to read out over the phone.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// Example: AF-20261203-7K3QZP
export function newOrderNumber(now: Date = new Date()): string {
  const date = now.toISOString().slice(0, 10).replaceAll('-', '');
  const code = Array.from(randomBytes(6), (byte) => ALPHABET.charAt(byte % ALPHABET.length)).join('');
  return `AF-${date}-${code}`;
}
