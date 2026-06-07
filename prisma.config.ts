// =============================================================================
// PWIP — Prisma Development Kit Configuration (Prisma 7)
// =============================================================================
// Centralizes schema location and datasource connection details for the
// Prisma CLI (generate, migrate, studio, validate, format).
//
// The datasource connection string itself continues to live in the `.env`
// file (see `.env.example` for the required `DATABASE_URL` shape, matching
// the PostgreSQL service defined in `docker/docker-compose.yml`).
// =============================================================================

import { defineConfig, env } from 'prisma/config';
import 'dotenv/config';

export default defineConfig({
  schema: './prisma/schema',
  datasource: {
    url: env('DATABASE_URL'),
  },
  migrations: {
    path: './prisma/migrations',
  },
});
