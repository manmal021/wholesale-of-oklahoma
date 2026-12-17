import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../../backend/src/app.js';
import { apiApp } from '../../backend/src/routes/apiRouter.js';
import { openapi } from '../../backend/src/routes/openapi.js';

let server: http.Server;
let baseUrl: string;

test.before(async () => {
  server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.after(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

test('Swagger UI and its locally hosted assets are available through the API mount', async () => {
  const redirect = await fetch(`${baseUrl}/api/docs`, { redirect: 'manual' });
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('location'), '/api/docs/');

  const page = await fetch(`${baseUrl}/api/docs/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /swagger-ui-bundle\.js/);
  assert.match(page.headers.get('content-security-policy') ?? '', /script-src 'self'/);

  const initializer = await fetch(`${baseUrl}/api/docs/swagger-ui-init.js`);
  assert.equal(initializer.status, 200);
  const initialization = await initializer.text();
  assert.match(initialization, /\/api\/openapi\.json/);
  assert.match(initialization, /"validatorUrl": null/);
  assert.equal((await fetch(`${baseUrl}/api/docs/swagger-ui.css`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/docs/swagger-ui-bundle.js`)).status, 200);

  const spec = await fetch(`${baseUrl}/api/openapi.json`);
  assert.equal(spec.status, 200);
  assert.deepEqual(await spec.json(), openapi);
  assert.equal((await fetch(`${baseUrl}/api/admin/stats`)).status, 401);
});

test('OpenAPI covers every canonical API route and its authorization middleware', () => {
  const stack: Array<{
    route?: {
      path: string | string[];
      methods: Record<string, boolean>;
      stack: Array<{ name: string }>;
    };
  }> = apiApp._router.stack;

  const registered = new Set<string>();
  let protectedRoutes = 0;
  for (const layer of stack) {
    if (!layer.route) continue;
    const route = layer.route;
    for (const path of Array.isArray(route.path) ? route.path : [route.path]) {
      if (!path.startsWith('/api/') || path === '/api/openapi.json' || path === '/api/docs') continue;
      const normalized = path.replace(/:([a-zA-Z0-9_]+)/g, '{$1}');
      for (const method of Object.keys(route.methods)) {
        registered.add(`${method} ${normalized}`);
        const operation = openapi.paths[normalized]?.[method];
        assert.ok(operation, `Missing ${method.toUpperCase()} ${normalized}`);
        if (route.stack.some(handler => handler.name === 'requireAdminAuth')) {
          protectedRoutes++;
          assert.ok('security' in operation, `Missing admin security for ${method.toUpperCase()} ${normalized}`);
          assert.match(JSON.stringify(operation.security), /adminKey/);
        }
        if (route.stack.some(handler => handler.name === 'requireCustomerAuth')) {
          protectedRoutes++;
          assert.ok('security' in operation, `Missing customer security for ${method.toUpperCase()} ${normalized}`);
          assert.match(JSON.stringify(operation.security), /sessionToken/);
        }
      }
    }
  }
  assert.ok(protectedRoutes > 0);
  const documented = Object.entries(openapi.paths).flatMap(([path, methods]) =>
    Object.keys(methods).map(method => `${method} ${path}`),
  );
  assert.deepEqual(documented.sort(), [...registered].sort());
});
