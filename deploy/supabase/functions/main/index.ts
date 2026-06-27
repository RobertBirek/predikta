import * as jose from 'https://deno.land/x/jose@v4.14.4/index.ts'

const JWT_SECRET = Deno.env.get('JWT_SECRET')
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
const VERIFY_JWT = Deno.env.get('VERIFY_JWT') === 'true'
const WORKER_CONCURRENCY_LIMIT = (() => {
  const raw = Number(Deno.env.get('FUNCTION_WORKER_CONCURRENCY_LIMIT') ?? '8')
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 8
})()

let activeWorkers = 0

let SUPABASE_JWT_KEYS: ReturnType<typeof jose.createRemoteJWKSet> | null = null
if (SUPABASE_URL) {
  try {
    SUPABASE_JWT_KEYS = jose.createRemoteJWKSet(new URL('/auth/v1/.well-known/jwks.json', SUPABASE_URL))
  } catch (error) {
    console.error('Failed to configure JWKS', error)
  }
}

function getAuthToken(req: Request) {
  const authHeader = req.headers.get('authorization')
  if (!authHeader) {
    throw new Error('Missing authorization header')
  }

  const [bearer, token] = authHeader.split(' ')
  if (bearer !== 'Bearer') {
    throw new Error("Auth header is not 'Bearer {token}'")
  }

  return token
}

async function isValidLegacyJWT(jwt: string): Promise<boolean> {
  if (!JWT_SECRET) {
    return false
  }

  try {
    await jose.jwtVerify(jwt, new TextEncoder().encode(JWT_SECRET))
    return true
  } catch {
    return false
  }
}

async function isValidJWT(jwt: string): Promise<boolean> {
  if (!SUPABASE_JWT_KEYS) {
    return false
  }

  try {
    await jose.jwtVerify(jwt, SUPABASE_JWT_KEYS)
    return true
  } catch {
    return false
  }
}

async function isValidHybridJWT(jwt: string): Promise<boolean> {
  const { alg } = jose.decodeProtectedHeader(jwt)
  if (alg === 'HS256') {
    return isValidLegacyJWT(jwt)
  }

  if (alg === 'ES256' || alg === 'RS256') {
    return isValidJWT(jwt)
  }

  return false
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'OPTIONS' && VERIFY_JWT) {
    try {
      const token = getAuthToken(req)
      if (!(await isValidHybridJWT(token))) {
        return new Response(JSON.stringify({ msg: 'Invalid JWT' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      }
    } catch (error) {
      return new Response(JSON.stringify({ msg: String(error) }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    }
  }

  const url = new URL(req.url)
  const serviceName = url.pathname.split('/')[1]
  if (!serviceName) {
    return new Response(JSON.stringify({ msg: 'missing function name in request' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const FUNCTION_ENV_KEYS: Record<string, string[]> = {
    "admin-users": ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SMTP_SECURE", "VAULT_ENC_KEY", "ENVIRONMENT"],
    "ai-providers": ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GOOGLE_AI_API_KEY", "AZURE_OPENAI_API_KEY", "AZURE_OPENAI_ENDPOINT", "VAULT_ENC_KEY", "ENVIRONMENT"],
    "ai-runtime": ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "VAULT_ENC_KEY", "ENVIRONMENT"],
    "branding-themes": ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "ENVIRONMENT"],
    "db-management": ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "VAULT_ENC_KEY", "ENVIRONMENT"],
    "dispatch-webhook": ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "WEBHOOK_HMAC_SECRET", "ENVIRONMENT"],
    "module-notify": ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SMTP_SECURE", "ENVIRONMENT"],
    "process-email-outbox": ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SMTP_SECURE", "ENVIRONMENT"],
    "support-notify": ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SMTP_SECURE", "ENVIRONMENT"],
    "survey-notify": ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SMTP_SECURE", "ENVIRONMENT"],
    "test-smtp": ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "ENVIRONMENT"],
    "widgetlab-assets": ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "WIDGETLAB_API_URL", "WIDGETLAB_ADMINCORE_TOKEN", "ENVIRONMENT"],
  }

  const servicePath = `/home/deno/functions/${serviceName}`
  const allEnv = Deno.env.toObject()
  const funcName = url.pathname.split("/").filter(Boolean).join("-") || "unknown"
  const allowedKeys = FUNCTION_ENV_KEYS[funcName] ?? []
  if (allowedKeys.length === 0) {
    console.warn(`No env key whitelist defined for function: ${funcName}`)
  }
  const envVars = allowedKeys.map((key) => [key, allEnv[key] ?? ""] as [string, string])
  let acquiredWorkerSlot = false

  try {
    if (activeWorkers >= WORKER_CONCURRENCY_LIMIT) {
      return new Response(JSON.stringify({ msg: 'Function worker concurrency limit exceeded' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    activeWorkers += 1
    acquiredWorkerSlot = true
    const worker = await EdgeRuntime.userWorkers.create({
      servicePath,
      memoryLimitMb: 150,
      workerTimeoutMs: 60 * 1000,
      noModuleCache: false,
      importMapPath: null,
      envVars,
    })
    return await worker.fetch(req)
  } catch (error) {
    return new Response(JSON.stringify({ msg: String(error) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  } finally {
    if (acquiredWorkerSlot && activeWorkers > 0) {
      activeWorkers -= 1
    }
  }
})
