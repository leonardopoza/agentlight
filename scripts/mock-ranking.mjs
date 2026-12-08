#!/usr/bin/env node
// Fake ranking to test "publish" locally, without a real server.
// Usage: node scripts/mock-ranking.mjs          (listens on http://localhost:8787)
// Then:  AGENTLIGHT_API=http://localhost:8787 agentlight publish --confirm
// It verifies nothing with GitHub: it only checks that a token arrives and keeps entries in memory.
import { createServer } from 'node:http';

const PORT = Number(process.env.PORT ?? 8787);
const entries = [];

const html = () => `<!doctype html><meta charset="utf-8"><title>agentlight · ranking (local)</title>
<style>body{font-family:system-ui;margin:40px;max-width:760px}td,th{padding:6px 12px;text-align:left;border-bottom:1px solid #ddd}</style>
<h1>agentlight ranking (local test)</h1>
<table><tr><th>#</th><th>Repo</th><th>Score</th><th>Archetype</th><th>Date</th></tr>
${entries
  .filter((e) => e.payload.repo)
  .sort((a, b) => b.payload.score - a.payload.score)
  .map((e, i) => `<tr><td>${i + 1}</td><td>${escape(e.payload.repo.slug)}</td><td>${e.payload.score}</td><td>${escape(e.payload.wrapped?.archetype ?? '')}</td><td>${e.at}</td></tr>`)
  .join('')}
</table><p>${entries.filter((e) => !e.payload.repo).length} anonymous publications.</p>`;

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/ranking')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html());
    return;
  }
  if (req.method === 'POST' && req.url === '/v1/publish') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let payload;
      try {
        payload = JSON.parse(body);
      } catch {
        res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ message: 'Invalid JSON' }));
        return;
      }
      if (payload.schema !== 'agentlight/publish@1') {
        res.writeHead(422, { 'content-type': 'application/json' }).end(JSON.stringify({ message: 'Unknown schema' }));
        return;
      }
      if (!payload.anonymous && !req.headers.authorization) {
        res.writeHead(401, { 'content-type': 'application/json' }).end(JSON.stringify({ message: 'Missing GitHub token' }));
        return;
      }
      const id = Math.random().toString(36).slice(2, 10);
      entries.push({ id, payload, at: new Date().toISOString().slice(0, 16).replace('T', ' ') });
      console.log(`published ${payload.repo?.slug ?? '(anonymous)'} → ${payload.score}`);
      res.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({ url: `http://localhost:${PORT}/#${id}`, message: 'Published to the local test ranking.' }));
    });
    return;
  }
  res.writeHead(404).end();
}).listen(PORT, () => console.log(`Test ranking on http://localhost:${PORT}`));
