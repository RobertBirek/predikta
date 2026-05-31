# Registry dla AdminCore

## Rekomendacja

Źródłem prawdy dla obrazów produkcyjnych powinien być GHCR z niemutowalnymi tagami semver i semver+gitsha.

## Prywatny registry na VPS

Jeżeli potrzebujesz lokalnego registry na VPS, użyj `registry:2` za reverse proxy z TLS.

Minimalny wariant:

```yaml
services:
  registry:
    image: registry:2
    restart: unless-stopped
    ports:
      - 127.0.0.1:5000:5000
    environment:
      REGISTRY_AUTH: htpasswd
      REGISTRY_AUTH_HTPASSWD_REALM: AdminCore Registry
      REGISTRY_AUTH_HTPASSWD_PATH: /auth/htpasswd
      REGISTRY_STORAGE_FILESYSTEM_ROOTDIRECTORY: /var/lib/registry
    volumes:
      - ./registry/data:/var/lib/registry
      - ./registry/auth:/auth:ro
```

## Push / pull

```bash
docker login ghcr.io
docker build -t ghcr.io/<owner>/admincore-web:<version> -f Dockerfile.web ..
docker push ghcr.io/<owner>/admincore-web:<version>
```

Analogicznie dla `admincore-api` i `admincore-functions`.
