<!-- Ten dokument opisuje AdminCore foundation używany przez Prediktę. Ścieżki i nazwy techniczne zachowują historyczną zgodność. -->

# ADMINCORE_RELEASE_PROCESS.md

## Cel

Ustalić powtarzalny proces budowania, tagowania, publikacji i rollbacku obrazów AdminCore.

## Artefakty

- `admincore-web`
- `admincore-api`
- `admincore-functions`

## Tagowanie

Wymagane tagi:

- semver: `0.1.2-alpha`
- semver + git sha: `0.1.2-alpha-ab12cd3`
- opcjonalnie `latest`

## Rekomendowany format

- `ghcr.io/<owner>/admincore-web:<version>`
- `ghcr.io/<owner>/admincore-api:<version>`
- `ghcr.io/<owner>/admincore-functions:<version>`
- `ghcr.io/<owner>/admincore-web:<version>-<gitsha>`
- `ghcr.io/<owner>/admincore-api:<version>-<gitsha>`
- `ghcr.io/<owner>/admincore-functions:<version>-<gitsha>`

## Build lokalny

```bash
docker build -f Dockerfile.web -t admincore-web:local ..
docker build -f Dockerfile.api -t admincore-api:local ..
docker build -f Dockerfile.functions -t admincore-functions:local ..
```

## Build do GHCR

```bash
export VERSION=0.1.2-alpha
export GIT_SHA=$(git rev-parse --short HEAD)

docker build -f Dockerfile.web -t ghcr.io/<owner>/admincore-web:${VERSION} -t ghcr.io/<owner>/admincore-web:${VERSION}-${GIT_SHA} ..
docker build -f Dockerfile.api -t ghcr.io/<owner>/admincore-api:${VERSION} -t ghcr.io/<owner>/admincore-api:${VERSION}-${GIT_SHA} ..
docker build -f Dockerfile.functions -t ghcr.io/<owner>/admincore-functions:${VERSION} -t ghcr.io/<owner>/admincore-functions:${VERSION}-${GIT_SHA} ..
```

## Publikacja do GHCR

```bash
docker login ghcr.io
docker push ghcr.io/<owner>/admincore-web:${VERSION}
docker push ghcr.io/<owner>/admincore-web:${VERSION}-${GIT_SHA}
docker push ghcr.io/<owner>/admincore-api:${VERSION}
docker push ghcr.io/<owner>/admincore-api:${VERSION}-${GIT_SHA}
docker push ghcr.io/<owner>/admincore-functions:${VERSION}
docker push ghcr.io/<owner>/admincore-functions:${VERSION}-${GIT_SHA}
```

## Manifest wersji

Dla każdego releasu zapisuj co najmniej:

- `app_version`
- `git_sha`
- tagi obrazów
- wersje bazowych obrazów Supabase
- minimalną wersję schematu DB

## Wdrożenie nowej wersji

1. Zaktualizuj wartości obrazów w `deploy/.env` lub w pliku CI/CD.
2. Uruchom `docker compose pull`.
3. Uruchom `docker compose up -d`.
4. Uruchom `./scripts/apply-migrations.sh`.
5. Uruchom `./scripts/smoke-test.sh`.

## Rollback

1. Przywróć poprzednie tagi obrazów w `deploy/.env`.
2. Uruchom `docker compose up -d`.
3. Jeśli migracja była niekompatybilna wstecznie, zatrzymaj rollout i użyj osobno backup/restore zgodnie z [ADMINCORE_BACKUP_RESTORE_RUNBOOK.md](ADMINCORE_BACKUP_RESTORE_RUNBOOK.md).

## GHCR vs prywatny registry

### GHCR

Zalety:

- prosty model uprawnień
- dobre tagowanie semver + sha
- naturalny workflow dla repo core

Wady:

- zależność od zewnętrznego rejestru

### Prywatny registry na VPS

Zalety:

- pełna lokalna kontrola
- brak zależności od GHCR przy deployu

Wady:

- dodatkowa administracja TLS, auth, storage, monitoring
- łatwiej o ręczne rozjechanie tagów i polityk retencji

## Rekomendacja

GHCR jako źródło prawdy dla core. Prywatny `registry:2` tylko jako opcjonalny mirror lub lokalny cache operacyjny.
