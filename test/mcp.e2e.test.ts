import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { existsSync, mkdtempSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GOOD_REPO, makeRepo } from './helpers.js';

const CLI = path.resolve('dist/cli.js');

/** Talks to the built server exactly like Claude Code or Cursor would: a child process over stdio. */
describe.skipIf(!existsSync(CLI))('MCP server (requires npm run build)', () => {
  let client: Client;
  let repo: string;
  let outside: string;

  beforeAll(async () => {
    repo = makeRepo(GOOD_REPO);
    outside = makeRepo({ 'a.txt': 'x' }); // another repo, NOT inside the allowed folder
    client = new Client({ name: 'e2e', version: '1.0.0' });
    // Only the good repo is allowed, as a user would do with "agentlight mcp ~/code".
    // HOME points to a temp folder so generate_wrapped does not leave images in your real Downloads.
    const home = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'home-')));
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [CLI, 'mcp', repo], stderr: 'ignore', env: { ...(process.env as Record<string, string>), HOME: home } }));
  });

  afterAll(async () => {
    await client?.close();
  });

  it('exposes the tools; the analysis ones are read-only', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['analyze_repo', 'check_instructions', 'explain_check', 'generate_wrapped', 'get_fix_plan', 'list_repos', 'publish_score']);
    for (const t of tools.filter((t) => !['generate_wrapped', 'publish_score'].includes(t.name))) expect(t.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === 'publish_score')?.annotations?.openWorldHint).toBe(true);
  });

  it('lists the allowed repos and accepts the name', async () => {
    const list = await client.callTool({ name: 'list_repos', arguments: {} });
    expect((list.content as Array<{ text: string }>)[0]!.text).toContain(repo);
    const byName = await client.callTool({ name: 'analyze_repo', arguments: { path: path.basename(repo) } });
    expect(byName.isError).toBeFalsy();
  });

  it('publish_score without confirm only shows the preview', async () => {
    const res = await client.callTool({ name: 'publish_score', arguments: { path: repo } });
    const text = (res.content as Array<{ text: string }>)[0]!.text;
    expect(text).toContain('Nothing has been sent');
  });

  it('generate_wrapped devuelve la imagen', async () => {
    const res = await client.callTool({ name: 'generate_wrapped', arguments: { path: repo, before: 40 } });
    const content = res.content as Array<{ type: string; mimeType?: string }>;
    expect(content[0]).toMatchObject({ type: 'image', mimeType: 'image/png' });
  }, 30_000);

  it('analiza un repo permitido', async () => {
    const res = await client.callTool({ name: 'analyze_repo', arguments: { path: repo } });
    const text = (res.content as Array<{ type: string; text: string }>)[0]!.text;
    expect(res.isError).toBeFalsy();
    expect(text).toMatch(/agentlight: \d+\/100/);
  });

  it('devuelve JSON si se pide', async () => {
    const res = await client.callTool({ name: 'analyze_repo', arguments: { path: repo, format: 'json' } });
    const json = JSON.parse((res.content as Array<{ text: string }>)[0]!.text);
    expect(json.score).toBeGreaterThanOrEqual(90);
  });

  it('rejects repos outside the allowed folders', async () => {
    const res = await client.callTool({ name: 'analyze_repo', arguments: { path: outside } });
    expect(res.isError).toBe(true);
    expect((res.content as Array<{ text: string }>)[0]!.text).toMatch(/Access denied/);
  });

  it('explains a check', async () => {
    const res = await client.callTool({ name: 'explain_check', arguments: { checkId: 'commands-valid' } });
    expect((res.content as Array<{ text: string }>)[0]!.text).toMatch(/npm run e2e/);
  });

  it('offers the audit prompt', async () => {
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toContain('audit-ai-setup');
    const p = await client.getPrompt({ name: 'audit-ai-setup', arguments: { path: repo } });
    expect(JSON.stringify(p.messages)).toContain('analyze_repo');
  });
});
