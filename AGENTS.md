# Working agreement

- Read README.md and the issue first. Start with `pnpm run setup`. Use one checkout per task. Never point local tooling at hosted databases.
- Keep route composition in app, reusable UI in components/ui, and domain validation and operations in lib. Use a user-scoped server client. Keep privileged credentials out of the application.
- For a new field, add a forward SQL migration, apply it locally, run `pnpm db:types`, then update validation, action, UI and tests. Example: follow the title from lib/notes.ts through app/actions.ts and app/forms.tsx to tests/title.test.ts and tests/e2e/workspace.spec.ts. Exercise unauthorized access in tests/api.test.ts.
- Use `pnpm check` and `pnpm test` while iterating. Stop the dev server and run `pnpm verify` before requesting review. Use the Playwright trace viewer for failures. Next dev diagnostics or a browser MCP client are optional and should target loopback only.
- Include scope, test results, screenshots for UI changes, preview link and unresolved gaps in the PR. Never claim skipped checks passed. Leave merging to the reviewer.
