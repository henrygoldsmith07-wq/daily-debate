# Agent notes

## Git workflow (enforced by GitHub, not convention)

`main` is protected by repository ruleset `protect-main`: pull request required,
required checks `verify`, `e2e`, `topic-pipeline` (strict), no force push, no
deletion, **no bypass actors** (admins included). Direct `git push origin main`
fails with GH013 — always:

```text
git switch -c <type>/<topic> → commit → git push -u origin <branch>
→ open PR (REST or gh) → wait for verify+e2e+topic-pipeline green → merge (squash)
→ git checkout main && git pull --ff-only && git branch -d <branch>
```

The weekly judge-benchmark workflow follows the same path for its artifact
commits (chore branch → PR → merges only on green checks).

## Verification commands (the CI contract, run before pushing)

```text
npm run lint -- --max-warnings 0
npm run type-check
npm test
npm run test:scripts
npm run build
node scripts/check-corpus-invariants.mjs   # needs DATABASE_URL
```

Judge experiments: NEVER edit gate thresholds to make something pass.
Pre-register (`docs/judge-experiments/registrations/`), then
`npm run benchmark:study -- --registration <file>` - the runner seals the
registration hash into `registration-snapshot.json`, probes the provider
before EVERY arm, keeps A/B counts balanced on resume, and refuses to run
under a drifted registration (changed registration = new study). Verdicts:
supported / rejected / inconclusive; usable = reliability >= registered
floor AND registered count per arm, else inconclusive. Excluded runs stay in
the raw evidence, never in inference. Two arms must never run concurrently.
Model surveys: `npm run benchmark:survey -- --provider <label> --models a,b`.

Real-Postgres DB suites (`*.db.test.ts`) auto-skip unless `TEST_DATABASE_URL`
and `DATABASE_URL` are set; CI runs them in the `e2e` job, including the corpus
closure-race and repair-race suites. Never convert those to mocks.

## Non-negotiables from the project's validation discipline

- Judge gate thresholds (`config/judge-gates.json`) never loosen; new gates
  may only tighten. `allPass=false` and `INSUFFICIENT DATA` are honest outputs,
  never to be hidden.
- Prompt changes go through the single-variable experiment protocol
  (`docs/validation.md` § "Judge improvement protocol"); no multi-rule stacking,
  no per-fixture tuning.
- Corpus ratings are append-once; corrections only via the admin route with a
  self-contained audit event.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
