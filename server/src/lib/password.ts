import { hash, verify } from 'argon2';

// Argon2id is the library default; the password test confirms it.
// Settings: 19 MiB of memory, 2 passes, 1 thread.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string): Promise<string> => hash(password, OPTIONS);

export const verifyPassword = (passwordHash: string, password: string): Promise<boolean> =>
  verify(passwordHash, password);
