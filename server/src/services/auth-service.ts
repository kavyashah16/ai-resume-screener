import type { UserDto } from '@screener/shared';
import { isUniqueViolation } from '../db/client.js';
import type { User } from '../db/schema.js';
import { ConflictError, UnauthorizedError } from '../lib/errors.js';
import { getDummyHash, hashPassword, verifyPassword } from '../lib/password.js';
import type { UsersRepo } from '../repositories/users-repo.js';

export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt.toISOString(),
  };
}

export function createAuthService(users: UsersRepo) {
  return {
    async register(input: { name: string; email: string; password: string }): Promise<UserDto> {
      const passwordHash = await hashPassword(input.password);
      try {
        const user = await users.insert({ name: input.name, email: input.email, passwordHash });
        return toUserDto(user);
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new ConflictError('An account with this email already exists');
        }
        throw err;
      }
    },

    /** Same error and similar timing for unknown email and wrong password. */
    async login(input: { email: string; password: string }): Promise<UserDto> {
      const user = await users.findByEmail(input.email);
      const ok = await verifyPassword(input.password, user?.passwordHash ?? (await getDummyHash()));
      if (!user || !ok) throw new UnauthorizedError('Invalid email or password');
      return toUserDto(user);
    },

    async getById(id: string): Promise<UserDto> {
      const user = await users.findById(id);
      if (!user) throw new UnauthorizedError();
      return toUserDto(user);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
