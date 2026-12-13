import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const client = 'qa-local-naver';
function localPort(name, fallback) {
  const port = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid local port: ' + name);
  return port;
}
const providerPort = localPort('ZIMDUGO_QA_OAUTH_PORT', 18249);
const backendPort = localPort('ZIMDUGO_QA_BACKEND_PORT', 18149);
const callback = 'http://localhost:' + backendPort + '/login/oauth2/code/naver';
const accounts = ['A', 'B'];
const flows = new Map();
const codes = new Map();
const tokens = new Map();

function json(response, status, data) {
  response.writeHead(status, {'Content-Type':'application/json','Cache-Control':'no-store'});
  response.end(JSON.stringify(data));
}

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost:' + providerPort);
  const params = url.searchParams;
  if (request.method === 'GET' && url.pathname === '/authorize') {
    if (params.get('client_id') !== client || params.get('redirect_uri') !== callback
      || params.get('response_type') !== 'code' || params.get('code_challenge_method') !== 'S256'
      || !params.get('state') || !params.get('code_challenge')) {
      return json(response, 400, { error: 'invalid_request' });
    }
    const flow = randomUUID();
    flows.set(flow, { state: params.get('state'), challenge: params.get('code_challenge') });
    const links = accounts.map(account => '<p><a href="/choose?flow=' + flow + '&amp;account=' + account + '">QA account ' + account + '</a></p>');
    response.writeHead(200, {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
    return response.end('<!doctype html><title>Local QA provider</title><h1>Select a QA account</h1>' + links.join(''));
  }
  if (request.method === 'GET' && url.pathname === '/choose') {
    const id = params.get('flow');
    const account = params.get('account');
    const flow = flows.get(id);
    if (!flow || !accounts.includes(account)) return json(response, 400, { error: 'invalid_request' });
    flows.delete(id);
    const code = randomUUID();
    codes.set(code, { ...flow, account });
    const target = new URL(callback);
    target.searchParams.set('code', code);
    target.searchParams.set('state', flow.state);
    response.writeHead(302, { Location: target.href, 'Cache-Control':'no-store' });
    return response.end();
  }
  if (request.method === 'POST' && url.pathname === '/token') {
    let body = '';
    for await (const chunk of request) {
      body += chunk;
      if (body.length > 4096) return json(response, 413, { error: 'invalid_request' });
    }
    const form = new URLSearchParams(body);
    const code = form.get('code');
    const auth = codes.get(code);
    const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
    if (!auth || auth.challenge !== challenge || form.get('grant_type') !== 'authorization_code'
      || form.get('redirect_uri') !== callback) {
      return json(response, 400, { error: 'invalid_grant' });
    }
    const token = randomUUID();
    codes.delete(code);
    tokens.set(token, auth.account);
    return json(response, 200, { access_token:token, token_type:'Bearer', expires_in:600 });
  }
  if (request.method === 'GET' && url.pathname === '/userinfo') {
    const account = tokens.get(request.headers.authorization?.replace(/^Bearer /, ''));
    if (!account) return json(response, 401, { error: 'invalid_token' });
    return json(response, 200, { response:{ id:'qa-switch-' + account, email:'qa-switch-' + account.toLowerCase() + '@example.test' } });
  }
  if (request.method === 'GET' && url.pathname === '/health') return json(response, 200, { status:'up' });
  return json(response, 404, { error: 'not_found' });
}).listen(providerPort, '127.0.0.1');
