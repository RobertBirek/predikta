const INJECTION_RE = /[\n\r\0$`\\'"]|\(\(|\)\)/;

const rejectInjectionChars = (value, field) => {
  if (INJECTION_RE.test(String(value))) {
    throw new Error(`Rejected injection characters in manifest.${field}: "${String(value)}"`);
  }
};

const shellQuoteValue = (value) => {
  const str = String(value);
  rejectInjectionChars(str, '<shell-quoted>');
  return `'${str.replaceAll(/'/g, "'\\''")}'`;
};

const envLine = (key, value, field) => {
  rejectInjectionChars(value, field);
  return `${key}=${shellQuoteValue(value)}`;
};

const envLineRaw = (key, value) => `${key}=${value}`;

const joinRedirectUrls = (app) => {
  const urls = [app.baseUrl, ...(app.additionalRedirectUrls ?? [])];
  const joined = [...new Set(urls)].join(',');
  rejectInjectionChars(joined, 'app.additionalRedirectUrls');
  return joined;
};

const replaceAll = (text, replacements) => {
  let output = text;
  for (const [from, to] of Object.entries(replacements)) {
    output = output.replaceAll(from, to);
  }
  return output;
};

export const renderInstanceEnv = (templateText, manifest) => {
  const appHost = new URL(manifest.app.baseUrl).hostname;
  const supabaseHost = new URL(manifest.supabase.baseUrl).hostname;

  return replaceAll(templateText, {
    'COMPOSE_PROJECT_NAME=__SET_COMPOSE_PROJECT_NAME__': envLine('COMPOSE_PROJECT_NAME', manifest.deploy.composeProjectName, 'deploy.composeProjectName'),
    'PROJECT_SLUG=__SET_PROJECT_SLUG__': envLine('PROJECT_SLUG', manifest.app.slug, 'app.slug'),
    'APP_BASE_URL=https://__SET_APP_DOMAIN__': envLine('APP_BASE_URL', manifest.app.baseUrl, 'app.baseUrl'),
    'VITE_SUPABASE_URL=https://__SET_SUPABASE_DOMAIN__': envLine('VITE_SUPABASE_URL', manifest.supabase.baseUrl, 'supabase.baseUrl'),
    'VITE_SUPABASE_PROJECT_ID=__SET_PROJECT_ID__': envLine('VITE_SUPABASE_PROJECT_ID', manifest.supabase.projectId, 'supabase.projectId'),
    'ADDITIONAL_REDIRECT_URLS=https://__SET_APP_DOMAIN__,https://__SET_APP_DOMAIN__/dashboard': envLineRaw('ADDITIONAL_REDIRECT_URLS', joinRedirectUrls(manifest.app)),
    'ADMINCORE_WEB_IMAGE=ghcr.io/__OWNER__/admincore-web:__VERSION__': envLine('ADMINCORE_WEB_IMAGE', manifest.images.web, 'images.web'),
    'ADMINCORE_API_IMAGE=ghcr.io/__OWNER__/admincore-api:__VERSION__': envLine('ADMINCORE_API_IMAGE', manifest.images.api, 'images.api'),
    'ADMINCORE_FUNCTIONS_IMAGE=ghcr.io/__OWNER__/admincore-functions:__VERSION__': envLine('ADMINCORE_FUNCTIONS_IMAGE', manifest.images.functions, 'images.functions'),
    'ADMINCORE_GIT_SHA=__GIT_SHA__': envLine('ADMINCORE_GIT_SHA', manifest.version.gitSha, 'version.gitSha'),
    'VITE_APP_VERSION=__VERSION__': envLine('VITE_APP_VERSION', manifest.version.app, 'version.app'),
    'VITE_DISABLED_MODULES=': envLineRaw('VITE_DISABLED_MODULES', manifest.modules.disabled.join(',')),
    'WEB_BIND_IP=127.0.0.1': envLine('WEB_BIND_IP', manifest.deploy.bindIp, 'deploy.bindIp'),
    'WEB_PORT=8080': envLineRaw('WEB_PORT', String(manifest.deploy.webPort)),
    'KONG_BIND_IP=127.0.0.1': envLine('KONG_BIND_IP', manifest.deploy.bindIp, 'deploy.bindIp'),
    'KONG_PORT=8000': envLineRaw('KONG_PORT', String(manifest.deploy.kongPort)),
    'STUDIO_BIND_IP=127.0.0.1': envLine('STUDIO_BIND_IP', manifest.deploy.bindIp, 'deploy.bindIp'),
    'STUDIO_PORT=3000': envLineRaw('STUDIO_PORT', String(manifest.deploy.studioPort)),
    'META_BIND_IP=127.0.0.1': envLine('META_BIND_IP', manifest.deploy.bindIp, 'deploy.bindIp'),
    'META_PORT=8081': envLineRaw('META_PORT', String(manifest.deploy.metaPort)),
    'DATA_ROOT=./volumes': envLine('DATA_ROOT', manifest.deploy.dataRoot, 'deploy.dataRoot'),
    '__SET_APP_LOCAL_HOSTNAME__': shellQuoteValue(appHost),
    '__SET_SUPABASE_LOCAL_HOSTNAME__': shellQuoteValue(supabaseHost),
    '__SET_SMTP_ADMIN_EMAIL__': shellQuoteValue(`${manifest.app.slug}@localhost`),
    '__SET_SMTP_HOST__': "'smtp.localhost'",
    '__SET_SMTP_USER__': shellQuoteValue(`${manifest.app.slug}-smtp`),
    '__SET_SMTP_SENDER_NAME__': shellQuoteValue(manifest.app.name),
    'SMTP_PASS=__SET_SMTP_PASS__': "SMTP_PASS=''",
  });
};
