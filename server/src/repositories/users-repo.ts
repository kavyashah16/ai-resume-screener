import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { users, type User } from '../db/schema.js';

export function createUsersRepo(db: Db) {
  return {
    async findByEmail(email: string): Promise<User | undefined> {
      const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      return row;
    },

    async findById(id: string): Promise<User | undefined> {
      const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      return row;
    },

    async insert(input: { email: string; name: string; passwordHash: string }): Promise<User> {
      const [row] = await db.insert(users).values(input).returning();
      if (!row) throw new Error('insert returned no row');
      return row;
    },
  };
}

export type UsersRepo = ReturnType<typeof createUsersRepo>;
