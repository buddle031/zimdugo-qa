import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import newman from 'newman';

const { values } = parseArgs({
  options: { 'product-port': { type: 'string' }, 'output-dir': { type: 'string' } },
});
const usingProduct = values['product-port'] !== undefined;
const port = usingProduct ? Number(values['product-port']) : 0;
if (usingProduct && (!/^[0-9]+$/.test(values['product-port']) || port < 1024 || port > 65535)) {
  throw new Error('Use a valid port on the local QA stack.');
}
const mode = usingProduct ? 'product' : 'fixture';
const output = resolve(values['output-dir'] ?? 'test-results/api-contract-' + mode);
const protectedPaths = new Set([
  '/api/v1/me/summary',
  '/api/v1/me/favorite-lockers',
  '/api/v1/me/locker-reports',
]);

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
}

function serveContract(req, res) {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'GET' && protectedPaths.has(url.pathname)) {
    return json(res, 401, { status: 401 });
  }
  if (req.method === 'POST' && url.pathname === '/api/auth/refresh') {
    return json(res, 400, { status: 400, code: 'AUTH-400-1' });
  }
  if (req.method === 'GET' && url.pathname === '/admin/locker-reports') {
    res.writeHead(302, { Location: '/admin/login' });
    return res.end();
  }
  if (req.method === 'GET' && url.pathname === '/api/v1/lockers/search' && !url.searchParams.has('keyword')) {
    return json(res, 400, { status: 400 });
  }
  return json(res, 404, { status: 404 });
}

const collection = JSON.parse((await readFile(new URL('../postman/cycle2-local-contracts.postman_collection.json', import.meta.url), 'utf8')).replace(/^\uFEFF/, ''));
await mkdir(output, { recursive: true });
const server = usingProduct ? null : createServer(serveContract);
try {
  if (server) {
    await new Promise((resolveListen, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolveListen);
    });
  }
  const origin = 'http://127.0.0.1:' + (server?.address().port ?? port);
  if (usingProduct) {
    const health = await fetch(origin + '/admin/login', { redirect: 'manual', signal: AbortSignal.timeout(5000) });
    if (health.status !== 200) throw new Error('Isolated backend must be ready before Newman.');
  }
  for (const item of collection.item) {
    const source = new URL(item.request.url);
    if (source.origin !== 'http://127.0.0.1:18149') throw new Error('Unexpected source collection origin.');
    item.request.url = origin + source.pathname + source.search;
  }
  console.log('Newman API contracts · target mode: ' + mode);
  const summary = await new Promise((resolveRun, reject) => {
    newman.run({
      collection,
      ignoreRedirects: true,
      timeoutRequest: 8000,
      reporters: ['cli', 'json', 'junit'],
      reporter: {
        json: { export: resolve(output, 'newman.json') },
        junit: { export: resolve(output, 'newman.xml') },
      },
    }, (error, report) => error ? reject(error) : resolveRun(report));
  });
  if (summary.run.failures.length) process.exitCode = 1;
} finally {
  if (server?.listening) await new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
}
