# Product Starter

A small Next.js application with password authentication and shared workspace notes. Each user belongs to one organization. Postgres row-level security limits access even when a client calls the API directly.

## First run

Use macOS or Linux with Git, Node 24.24.0, pnpm 11.25.0 and a running Docker daemon. Install pnpm with `npm install -g pnpm@11.25.0` if needed. Run from the repo root.

```sh
pnpm run setup
pnpm exec playwright install --with-deps chromium
pnpm dev
```

Use **pnpm run setup** because pnpm has a built-in setup command. The script installs the frozen dependencies, starts Supabase, applies migrations on a fresh stack, writes local public settings and creates two local users. The first run downloads container images. Open the loopback URL printed by the script. Sign in as `ada@example.com` or `lin@example.com` with `Local-only-123!`. Each sees a separate workspace. Never reuse these accounts outside local development.

## Commands

| Command               | Purpose                                                                            |
| --------------------- | ---------------------------------------------------------------------------------- |
| pnpm check            | Prettier, ESLint, Next route generation and strict TypeScript                      |
| pnpm test             | Zod boundaries and embedded PostgreSQL policy tests with an emulated auth identity |
| pnpm test:integration | Two authenticated users against the local Supabase API                             |
| pnpm test:e2e         | Playwright starts its own dev server. Stop pnpm dev first.                         |
| pnpm verify           | All checks, production build and browser journey                                   |
| pnpm db:seed          | Restore missing local accounts and their memberships without deleting notes        |
| pnpm db:reset         | Erase this checkout's local data, replay migrations and seed                       |
| pnpm db:types         | Regenerate the public schema types for commit                                      |
| pnpm db:stop          | Stop this checkout's Supabase project and retain data                              |

Run verification with the dev server stopped. Open retained traces with `pnpm exec playwright show-trace path/to/trace.zip`. CI uses local data and read-only repository permissions. Without Docker, run `pnpm install --frozen-lockfile && pnpm check && pnpm test && pnpm build` for partial coverage.

## Parallel checkouts

```sh
git worktree add -b feature/search ../starter-search HEAD
cd ../starter-search
pnpm run setup
```

The absolute checkout path determines a unique project ID and a block of ports. If a port is taken, stop this project's stack, remove only the generated supabase/config.toml, export STARTER_SLOT=42 (choose a free slot from 0 to 999) and run setup again. Keep that variable set for later commands. Never share generated config or env files between checkouts. Stop each stack before moving its directory. Run `pnpm db:stop` then return to the parent repository and run `git worktree remove ../starter-search` after committing work.

If startup fails check `docker info` and `pnpm exec supabase status`. If the schema has changed, save any needed local notes before running `pnpm db:reset`. The local launcher refuses to overwrite a hand-written .env.development.local.

## Architecture

- Server components authenticate with Supabase and read through the user's session. Server actions handle mutations and refresh cookies. The sample redirects to login when a session expires.
- See lib/notes.ts for app validation and supabase/migrations for the actual access boundary. Membership writes belong to administrators. Add a membership when provisioning a user.
- Keep Supabase CLI migrations as the sole schema history. Generated query types and RLS cover this small app. Reconsider Drizzle for complex transactional queries only after defining how they preserve the caller's authorization context.
- This single-app adaptation uses the shadcn Card and Input from [Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite/tree/9ff430df9c58516add0136bd01ed800ce551675e/packages/ui/src/shadcn), with local styling and a native input. See LICENSE.makerkit. The upstream monorepo and paid packages are not required.

## Start a product and preview it

1. Once the reviewed code is on the default branch, enable **Template repository** under GitHub Settings → General. Use **Use this template** to create a new repository. Rename package.json, app/layout.tsx metadata and the workspace headings. Provision separate services for each product.
2. Import the new repository into Vercel with the Next.js preset and `pnpm build`. Use an isolated Supabase preview branch or disposable project. Apply the SQL migrations in order to that empty database. Create a synthetic confirmed user in Supabase Auth and insert its user UUID with a new organization UUID into public.memberships using the admin SQL editor.
3. Set the two variables from .env.example in Vercel's Preview environment for that branch only. Use the preview API URL and publishable key. Set the Supabase site URL to the preview origin. Redeploy after changes. Never give previews production data, service keys or privileged deploy tokens. Review untrusted changes before authorizing a preview.
4. Open the preview, sign in and confirm a note persists across reload. Remove disposable services after acceptance. See [the evaluation](EVALUATION.md) before tagging a release.
