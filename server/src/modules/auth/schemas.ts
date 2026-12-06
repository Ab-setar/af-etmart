import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const registerBody = z.strictObject({
  fullName: z.string().trim().min(1).max(120),
  email,
  phone: z
    .string()
    .regex(/^\+251[0-9]{9}$/, 'must look like +251900000000')
    .optional(),
  password: z.string().min(10).max(128),
});

export const loginBody = z.strictObject({
  email,
  password: z.string().min(1).max(128),
});

export const refreshBody = z.strictObject({
  refreshToken: z.string().min(20).max(200),
});

export type RegisterInput = z.infer<typeof registerBody>;
export type LoginInput = z.infer<typeof loginBody>;
