import { createSsoHandlers } from './entra-sso.mjs';
import {createRbacHandler} from './rbac-api.mjs';

// Local development/preview only. Vercel runs the same handlers in api/auth/.
export function ssoApiPlugin(environment) {
  const handlers = createSsoHandlers({ environment });
  const rbac = createRbacHandler(environment);
  const middleware = (request, response, next) => {
    const url = new URL(request.url, 'http://localhost');
    if(url.pathname==='/api/auth/workspace'){void rbac(request,response);return;}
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
