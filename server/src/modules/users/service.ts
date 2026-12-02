import { conflictError, unauthorizedError } from '../../lib/errors.ts';
import { hasPgCode } from '../../lib/pgErrors.ts';
import type { AuthDependencies } from '../auth/service.ts';
import type { UpdateProfileInput } from './schemas.ts';

type UserRow = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: string;
};

export async function updateProfile(
  deps: AuthDependencies,
  userId: string,
  input: UpdateProfileInput,
) {
  try {
    // Only name and phone can change here. Role and status never come from the client.
    const { rows } = await deps.db.query<UserRow>(
      `UPDATE users
       SET full_name = COALESCE($2, full_name), phone = COALESCE($3, phone)
       WHERE id = $1 AND status = 'active'
       RETURNING id, full_name, email, phone, role`,
      [userId, input.fullName ?? null, input.phone ?? null],
    );
    const user = rows[0];
    if (!user) throw unauthorizedError();

    return {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role,
    };
  } catch (error) {
    if (hasPgCode(error, '23505')) {
      throw conflictError('That phone number is already in use', 'PHONE_EXISTS');
    }
    throw error;
  }
}
