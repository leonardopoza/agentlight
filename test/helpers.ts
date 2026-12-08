import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyze } from '../src/engine/index.js';
import { LocalSource } from '../src/engine/source.js';

export type Files = Record<string, string>;

/** Creates a throwaway git repo with the given files committed. */
export function makeRepo(files: Files, opts: { commitMessage?: string } = {}): string {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'agentlight-test-')));
  writeFiles(dir, files);
  git(dir, ['init', '-q']);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '--allow-empty', '-m', opts.commitMessage ?? 'init']);
  return dir;
}

export function writeFiles(dir: string, files: Files): void {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
}

export function commit(dir: string, files: Files, message: string): void {
  writeFiles(dir, files);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', message]);
}

/**
 * Hermetic git: ignores the developer's global and system config, including the default
 * global ignore file (~/.config/git/ignore), which git reads even without any config.
 */
export const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: os.tmpdir() };

const GIT_FLAGS = ['-c', 'user.email=test@example.com', '-c', 'user.name=Test', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', '-c', `core.excludesFile=${os.devNull}`, '-c', `core.hooksPath=${os.devNull}`];

export function git(dir: string, args: string[]): string {
  return execFileSync('git', [...GIT_FLAGS, ...args], { cwd: dir, encoding: 'utf8', env: GIT_ENV });
}

export async function report(dir: string) {
  return analyze(new LocalSource(dir));
}

export function check(r: Awaited<ReturnType<typeof report>>, id: string) {
  const c = r.checks.find((k) => k.id === id);
  if (!c) throw new Error(`check ${id} not found`);
  return c;
}

export const GOOD_AGENTS_MD = `# Acme API

Orders backend in TypeScript (Node 20) with Fastify and Prisma.

## Commands

\`\`\`bash
pnpm install
pnpm dev            # starts on localhost:3000
pnpm test           # all tests (Vitest)
pnpm lint
pnpm typecheck
pnpm check          # lint + typecheck + test: run it before considering a task done
\`\`\`

To run a single test: \`pnpm vitest run src/orders/orders.test.ts\`.

## Project structure

- \`src/orders/\`: orders domain (service, routes and tests).
- \`src/db/\`: Prisma client and transaction helpers.
- \`prisma/schema.prisma\`: data model. After changing it, run \`pnpm db:generate\`.

## Conventions

- Validate all inputs with \`zod\` in \`src/orders/schemas.ts\`.
- Domain errors extend \`DomainError\` from \`src/errors.ts\`.
- Tests next to the code, with the \`.test.ts\` suffix.
- File names in kebab-case.

## Boundaries

- Never run \`pnpm deploy:prod\`: deployments are done only by humans.
- Do not edit files inside \`prisma/migrations/\`; create a new migration.
- Do not read or modify \`.env\`.

## Before finishing

Verify that \`pnpm check\` passes and that you have added tests for the change.
`;

export const GOOD_REPO: Files = {
  'AGENTS.md': GOOD_AGENTS_MD,
  'CLAUDE.md': '@AGENTS.md\n',
  'package.json': JSON.stringify({
    name: 'acme-api',
    packageManager: 'pnpm@9.0.0',
    scripts: {
      dev: 'tsx watch src/index.ts',
      test: 'vitest run',
      lint: 'eslint .',
      typecheck: 'tsc --noEmit',
      check: 'pnpm lint && pnpm typecheck && pnpm test',
      'db:generate': 'prisma generate',
      'deploy:prod': 'fly deploy',
    },
    dependencies: { fastify: '^5.0.0', '@prisma/client': '^6.0.0', zod: '^4.0.0' },
    devDependencies: { vitest: '^5.0.0', eslint: '^9.0.0', typescript: '^7.0.0', prisma: '^6.0.0' },
  }, null, 2),
  'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
  'src/orders/orders.service.ts': 'export const x = 1;\n',
  'src/orders/orders.test.ts': 'import { test } from "vitest"; test("x", () => {});\n',
  'src/orders/schemas.ts': 'export {};\n',
  'src/db/client.ts': 'export {};\n',
  'src/errors.ts': 'export class DomainError extends Error {}\n',
  'prisma/schema.prisma': 'datasource db { provider = "postgresql" url = env("DATABASE_URL") }\n',
  'prisma/migrations/0001_init/migration.sql': 'CREATE TABLE orders (id int);\n',
  '.gitignore': 'node_modules\n.env\n.claude/settings.local.json\n',
  '.claude/settings.json': JSON.stringify({
    permissions: {
      allow: ['Bash(pnpm test:*)', 'Bash(pnpm lint)', 'Bash(pnpm check)'],
      deny: ['Bash(pnpm deploy:prod:*)', 'Read(./.env)'],
    },
    hooks: { PostToolUse: [{ matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'pnpm lint --fix' }] }] },
  }, null, 2),
  '.claude/commands/new-endpoint.md': 'Create an endpoint in src/orders following the conventions in AGENTS.md.\n',
  '.github/workflows/ci.yml': 'name: CI\non:\n  pull_request:\n  push:\n    branches: [main]\njobs:\n  check:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v7\n      - run: pnpm install --frozen-lockfile\n      - run: pnpm check\n',
  '.devcontainer/devcontainer.json': JSON.stringify({ image: 'mcr.microsoft.com/devcontainers/typescript-node:22', postCreateCommand: 'pnpm install' }, null, 2),
  '.env.example': 'DATABASE_URL=postgres://user:password@localhost:5432/acme\n',
};
