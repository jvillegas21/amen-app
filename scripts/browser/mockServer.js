/**
 * A small stand-in for the Supabase REST and auth APIs, for check:browser.
 *
 * Every GET on a table returns the rows in `tables[name]` (empty by default);
 * query filters are not applied. A flow can override any request with
 * `handle(method, pathPattern, (request) => ({ status, body }))`.
 */
const http = require('http');

const USER = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'sam@example.com',
  aud: 'authenticated',
  role: 'authenticated',
  app_metadata: {},
  user_metadata: { display_name: 'Sam Rivera' },
  created_at: '2026-01-01T00:00:00Z',
};

const PROFILE = {
  id: USER.id,
  display_name: 'Sam Rivera',
  location_granularity: 'city',
  onboarding_completed: true,
  email_notifications: true,
  push_notifications: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const session = () => ({
  access_token: 'mock-access-token',
  refresh_token: 'mock-refresh-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: USER,
});

const readBody = (request) =>
  new Promise((resolve) => {
    let data = '';
    request.on('data', (chunk) => (data += chunk));
    request.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : null);
      } catch {
        resolve(data);
      }
    });
  });

const createMockServer = async () => {
  let handlers = [];
  let tables = {};
  let hanging = false;

  const respond = async (request) => {
    const { pathname } = new URL(request.url, 'http://127.0.0.1');
    const override = handlers.find(
      (entry) => entry.method === request.method && entry.pattern.test(pathname)
    );
    if (override) return override.reply(request);

    if (pathname === '/auth/v1/token') return { status: 200, body: session() };
    if (pathname === '/auth/v1/user') return { status: 200, body: USER };
    if (pathname.startsWith('/auth/v1/')) return { status: 200, body: {} };
    if (pathname.startsWith('/rest/v1/rpc/')) return { status: 200, body: [] };

    if (pathname.startsWith('/rest/v1/')) {
      const rows = tables[pathname.slice('/rest/v1/'.length)] || [];
      const wantsOne = (request.headers.accept || '').includes('vnd.pgrst.object');
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        const body = [].concat(request.body || {});
        return { status: 201, body: wantsOne ? body[0] : body };
      }
      if (!wantsOne) return { status: 200, body: rows };
      return rows.length
        ? { status: 200, body: rows[0] }
        : { status: 406, body: { code: 'PGRST116', message: 'No rows', details: '0 rows' } };
    }

    return { status: 404, body: { message: `Not mocked: ${request.method} ${pathname}` } };
  };

  const server = http.createServer(async (request, response) => {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': request.headers['access-control-request-headers'] || '*',
      'Access-Control-Allow-Methods': 'GET,HEAD,POST,PATCH,PUT,DELETE,OPTIONS',
      'Access-Control-Expose-Headers': 'Content-Range',
    };

    if (request.method === 'OPTIONS') {
      response.writeHead(204, cors);
      response.end();
      return;
    }
    if (hanging) return; // never answered: the client sees an unreachable backend

    request.body = await readBody(request);
    const { status, body } = await respond(request);
    response.writeHead(status, {
      ...cors,
      'Content-Type': 'application/json',
      'Content-Range': '0-0/0',
    });
    response.end(request.method === 'HEAD' ? undefined : JSON.stringify(body));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    user: USER,
    profile: PROFILE,
    session,
    handle: (method, pattern, reply) => handlers.unshift({ method, pattern, reply }),
    setTable: (name, rows) => {
      tables[name] = rows;
    },
    setHanging: (value) => {
      hanging = value;
    },
    reset: () => {
      handlers = [];
      tables = {};
      hanging = false;
    },
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
};

module.exports = { createMockServer };
