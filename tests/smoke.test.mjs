import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import defaultHandler, { getSolutionInfo } from '../src/index.mjs';

test('solution runs independently', () => {
  const info = getSolutionInfo();
  assert.equal(info.id, "dom-002-agentic-hr-os");
  assert.equal(info.independent, true);
});

test('default export is a Vercel-compatible HTTP handler', async () => {
  assert.equal(typeof defaultHandler, 'function');
  const prevVercel = process.env.VERCEL;
  const prevDataDir = process.env.DATA_DIR;
  process.env.VERCEL = '1';
  delete process.env.DATA_DIR;
  const server = http.createServer(defaultHandler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const rootRes = await fetch(`${base}/`);
    assert.equal(rootRes.status, 200);
    const html = await rootRes.text();
    assert.ok(html.includes('Agentic HR OS'));
    assert.equal((await fetch(`${base}/health`)).status, 200);
    assert.equal((await fetch(`${base}/ready`)).status, 200);
    assert.equal((await fetch(`${base}/styles.css`)).status, 200);
    assert.equal((await fetch(`${base}/app.js`)).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
  }
});
