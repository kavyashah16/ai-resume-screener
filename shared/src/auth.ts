import { z } from 'zod';
import { emailSchema } from './common.js';

/** UTF-8 byte length without relying on DOM/Node globals. */
function utf8Length(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** bcrypt only uses the first 72 bytes of a password, so cap the length. */
const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .refine((v) => utf8Length(v) <= 72, 'Password is too long');

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: emailSchema,
  password: passwordSchema,
});
export type RegisterInput = z.input<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  // No strength rules on login: just bound the input.
  password: z.string().min(1, 'Password is required').max(72),
});
export type LoginInput = z.input<typeof loginSchema>;

export interface UserDto {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}
