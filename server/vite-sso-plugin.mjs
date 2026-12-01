import { createSsoHandlers } from './entra-sso.mjs';

// Local development/preview only. Vercel runs the same handlers in api/auth/.
export function ssoApiPlugin(environment) {
  const handlers = createSsoHandlers({ environment });
  const middleware = (request, response, next) => {
    const url = new URL(request.url, 'http://localhost');
    const name = /^\/api\/auth\/(login|callback|session|logout)\/?$/.exec(url.pathname)?.[1];
    const rootCallback = url.pathname === '/' && (url.searchParams.has('code') || url.searchParams.has('error'));
    const handler = rootCallback ? handlers.callback : name ? handlers[name] : null;
    if (!handler) { next(); return; }
    void handler(request, response);
  };
  return {
    name: 'nbdt-sso-local-api',
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}
