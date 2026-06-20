const joinRedirectUrls = (app) => {
  const urls = [app.baseUrl, ...(app.additionalRedirectUrls ?? [])];
  return [...new Set(urls)].join(',');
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
    'COMPOSE_PROJECT_NAME=__SET_COMPOSE_PROJECT_NAME__': `COMPOSE_PROJECT_NAME=${manifest.deploy.composeProjectName}`,
    'PROJECT_SLUG=__SET_PROJECT_SLUG__': `PROJECT_SLUG=${manifest.app.slug}`,
    'APP_BASE_URL=https://__SET_APP_DOMAIN__': `APP_BASE_URL=${manifest.app.baseUrl}`,
    'VITE_SUPABASE_URL=https://__SET_SUPABASE_DOMAIN__': `VITE_SUPABASE_URL=${manifest.supabase.baseUrl}`,
    'VITE_SUPABASE_PROJECT_ID=__SET_PROJECT_ID__': `VITE_SUPABASE_PROJECT_ID=${manifest.supabase.projectId}`,
    'ADDITIONAL_REDIRECT_URLS=https://__SET_APP_DOMAIN__,https://__SET_APP_DOMAIN__/dashboard': `ADDITIONAL_REDIRECT_URLS=${joinRedirectUrls(manifest.app)}`,
    'ADMINCORE_WEB_IMAGE=ghcr.io/__OWNER__/admincore-web:__VERSION__': `ADMINCORE_WEB_IMAGE=${manifest.images.web}`,
    'ADMINCORE_API_IMAGE=ghcr.io/__OWNER__/admincore-api:__VERSION__': `ADMINCORE_API_IMAGE=${manifest.images.api}`,
    'ADMINCORE_FUNCTIONS_IMAGE=ghcr.io/__OWNER__/admincore-functions:__VERSION__': `ADMINCORE_FUNCTIONS_IMAGE=${manifest.images.functions}`,
    'ADMINCORE_GIT_SHA=__GIT_SHA__': `ADMINCORE_GIT_SHA=${manifest.version.gitSha}`,
    'VITE_APP_VERSION=__VERSION__': `VITE_APP_VERSION=${manifest.version.app}`,
    'VITE_DISABLED_MODULES=': `VITE_DISABLED_MODULES=${manifest.modules.disabled.join(',')}`,
    'WEB_BIND_IP=127.0.0.1': `WEB_BIND_IP=${manifest.deploy.bindIp}`,
    'WEB_PORT=8080': `WEB_PORT=${manifest.deploy.webPort}`,
    'KONG_BIND_IP=127.0.0.1': `KONG_BIND_IP=${manifest.deploy.bindIp}`,
    'KONG_PORT=8000': `KONG_PORT=${manifest.deploy.kongPort}`,
    'STUDIO_BIND_IP=127.0.0.1': `STUDIO_BIND_IP=${manifest.deploy.bindIp}`,
    'STUDIO_PORT=3000': `STUDIO_PORT=${manifest.deploy.studioPort}`,
    'META_BIND_IP=127.0.0.1': `META_BIND_IP=${manifest.deploy.bindIp}`,
    'META_PORT=8081': `META_PORT=${manifest.deploy.metaPort}`,
    'DATA_ROOT=./volumes': `DATA_ROOT=${manifest.deploy.dataRoot}`,
    '__SET_APP_LOCAL_HOSTNAME__': appHost,
    '__SET_SUPABASE_LOCAL_HOSTNAME__': supabaseHost,
    '__SET_SMTP_ADMIN_EMAIL__': `${manifest.app.slug}@localhost`,
    '__SET_SMTP_HOST__': 'smtp.localhost',
    '__SET_SMTP_USER__': `${manifest.app.slug}-smtp`,
    '__SET_SMTP_SENDER_NAME__': manifest.app.name,
  });
};
