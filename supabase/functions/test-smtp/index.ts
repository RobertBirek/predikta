import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type HandshakeSteps = {
  tcp_connect: boolean;
  banner_received: boolean;
  ehlo_ok: boolean;
  tls_upgraded: boolean | null;
  auth_ok: boolean | null;
  issues: string[];
};

type SocketState = {
  conn: Deno.Conn;
  pendingText: string;
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function remainingMs(deadline: number): number {
  return Math.max(deadline - Date.now(), 1);
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, timeoutCode: string): Promise<T> {
  let timeoutHandle: number | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutHandle = setTimeout(() => reject(new Error(timeoutCode)), timeoutMs) as unknown as number;
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeoutHandle !== undefined) {
      clearTimeout(timeoutHandle);
    }
  }
}

async function readLine(socket: SocketState, deadline: number): Promise<string> {
  while (true) {
    const lineEnd = socket.pendingText.indexOf("\n");
    if (lineEnd >= 0) {
      const line = socket.pendingText.slice(0, lineEnd + 1);
      socket.pendingText = socket.pendingText.slice(lineEnd + 1);
      return line.replace(/\r?\n$/, "");
    }

    const chunk = new Uint8Array(1024);
    const readResult = await withTimeout(socket.conn.read(chunk), remainingMs(deadline), "smtp_read_timeout");
    if (readResult === null) {
      throw new Error("smtp_connection_closed");
    }

    socket.pendingText += new TextDecoder().decode(chunk.subarray(0, readResult));
  }
}

async function readSmtpResponse(socket: SocketState, deadline: number): Promise<{ code: number | null; lines: string[] }> {
  const lines: string[] = [];
  let code: number | null = null;

  while (true) {
    const line = await readLine(socket, deadline);
    lines.push(line);

    if (line.length >= 3 && /^\d{3}/.test(line.slice(0, 3))) {
      const parsedCode = Number(line.slice(0, 3));
      if (!Number.isNaN(parsedCode)) {
        code = parsedCode;
      }

      const continuation = line.charAt(3);
      if (continuation === " ") {
        break;
      }
    } else {
      break;
    }
  }

  return { code, lines };
}

async function writeCommand(socket: SocketState, command: string, deadline: number): Promise<void> {
  const payload = new TextEncoder().encode(`${command}\r\n`);
  await withTimeout(socket.conn.write(payload), remainingMs(deadline), "smtp_write_timeout");
}

function parseCapabilities(lines: string[]): string[] {
  return lines
    .map((line) => line.slice(4).trim().toUpperCase())
    .filter((line) => line.length > 0);
}

function hasStartTlsCapability(capabilities: string[]): boolean {
  return capabilities.some((capability) => capability === "STARTTLS");
}

function authMechanisms(capabilities: string[]): string[] {
  const authLine = capabilities.find((capability) => capability.startsWith("AUTH "));
  if (!authLine) {
    return [];
  }

  return authLine
    .replace(/^AUTH\s+/i, "")
    .split(/\s+/)
    .map((entry) => entry.trim().toUpperCase())
    .filter(Boolean);
}

async function sendQuit(socket: SocketState | null, deadline: number): Promise<void> {
  if (!socket) {
    return;
  }

  try {
    await writeCommand(socket, "QUIT", deadline);
    await readSmtpResponse(socket, deadline);
  } catch {
    // no-op
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  let socket: SocketState | null = null;

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authError,
    } = await caller.auth.getUser();
    if (authError || !user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", user.id);
    const isSuperAdmin = roles?.some((entry) => entry.role === "super_admin");
    if (!isSuperAdmin) {
      return jsonResponse({ error: "Forbidden" }, 403);
    }

    const { data: smtp, error: smtpError } = await admin
      .from("smtp_settings")
      .select("host, port, is_active, encryption_type, username")
      .limit(1)
      .maybeSingle();

    if (smtpError) {
      throw smtpError;
    }

    const steps: HandshakeSteps = {
      tcp_connect: false,
      banner_received: false,
      ehlo_ok: false,
      tls_upgraded: null,
      auth_ok: null,
      issues: [],
    };

    if (!smtp?.is_active) {
      steps.issues.push("smtp_disabled");
      return jsonResponse({ success: false, steps, message: "SMTP jest wylaczony." });
    }

    if (!smtp.host || !smtp.port) {
      steps.issues.push("smtp_missing_host_or_port");
      return jsonResponse({ success: false, steps, message: "Brak hosta lub portu SMTP." });
    }

    const deadline = Date.now() + 10_000;

    const conn = await withTimeout(
      Deno.connect({ hostname: smtp.host, port: smtp.port, transport: "tcp" }),
      remainingMs(deadline),
      "tcp_connect_timeout",
    );

    socket = { conn, pendingText: "" };
    steps.tcp_connect = true;

    const banner = await readSmtpResponse(socket, deadline);
    steps.banner_received = banner.code === 220;
    if (!steps.banner_received) {
      steps.issues.push("smtp_banner_invalid");
      await sendQuit(socket, deadline);
      socket.conn.close();
      socket = null;

      return jsonResponse({
        success: false,
        steps,
        message: "Niepoprawny banner SMTP.",
      });
    }

    await writeCommand(socket, "EHLO localhost", deadline);
    let ehlo = await readSmtpResponse(socket, deadline);
    steps.ehlo_ok = ehlo.code === 250;
    if (!steps.ehlo_ok) {
      steps.issues.push("ehlo_failed");
      await sendQuit(socket, deadline);
      socket.conn.close();
      socket = null;

      return jsonResponse({
        success: false,
        steps,
        message: "EHLO nie powiodlo sie.",
      });
    }

    const encryptionType = String(smtp.encryption_type ?? "").toLowerCase();
    const requiresStartTls = encryptionType === "starttls" || encryptionType === "tls";

    if (requiresStartTls) {
      const capabilities = parseCapabilities(ehlo.lines);
      if (!hasStartTlsCapability(capabilities)) {
        steps.tls_upgraded = false;
        steps.issues.push("starttls_not_supported");
        await sendQuit(socket, deadline);
        socket.conn.close();
        socket = null;

        return jsonResponse({
          success: false,
          steps,
          message: "Serwer SMTP nie wspiera STARTTLS.",
        });
      }

      await writeCommand(socket, "STARTTLS", deadline);
      const startTlsResponse = await readSmtpResponse(socket, deadline);
      if (startTlsResponse.code !== 220) {
        steps.tls_upgraded = false;
        steps.issues.push("starttls_upgrade_failed");
        await sendQuit(socket, deadline);
        socket.conn.close();
        socket = null;

        return jsonResponse({
          success: false,
          steps,
          message: "Serwer odrzucil STARTTLS.",
        });
      }

      const tlsConn = await withTimeout(
        Deno.startTls(socket.conn as Deno.TcpConn, { hostname: smtp.host }),
        remainingMs(deadline),
        "starttls_handshake_timeout",
      );
      socket = { conn: tlsConn, pendingText: "" };
      steps.tls_upgraded = true;

      await writeCommand(socket, "EHLO localhost", deadline);
      ehlo = await readSmtpResponse(socket, deadline);
      steps.ehlo_ok = steps.ehlo_ok && ehlo.code === 250;
      if (ehlo.code !== 250) {
        steps.issues.push("ehlo_after_starttls_failed");
      }
    }

    const { data: smtpPassword, error: smtpPasswordError } = await admin.rpc("get_smtp_password_for_runtime");
    if (smtpPasswordError) {
      steps.issues.push("smtp_credentials_read_failed");
    }

    const username = typeof smtp.username === "string" ? smtp.username : "";
    const password = typeof smtpPassword === "string" ? smtpPassword : "";

    if (!username || !password) {
      steps.auth_ok = null;
      steps.issues.push("auth_skipped_no_credentials");
    } else {
      const mechanisms = authMechanisms(parseCapabilities(ehlo.lines));

      if (mechanisms.includes("PLAIN")) {
        const authPlain = btoa(`\u0000${username}\u0000${password}`);
        await writeCommand(socket, `AUTH PLAIN ${authPlain}`, deadline);
        const authResponse = await readSmtpResponse(socket, deadline);

        steps.auth_ok = authResponse.code === 235;
        if (!steps.auth_ok) {
          steps.issues.push(authResponse.code === 535 ? "auth_invalid_credentials" : "auth_failed");
        }
      } else {
        await writeCommand(socket, "AUTH LOGIN", deadline);
        const challengeUser = await readSmtpResponse(socket, deadline);

        if (challengeUser.code !== 334) {
          steps.auth_ok = false;
          steps.issues.push("auth_login_not_supported");
        } else {
          await writeCommand(socket, btoa(username), deadline);
          const challengePassword = await readSmtpResponse(socket, deadline);

          if (challengePassword.code !== 334) {
            steps.auth_ok = false;
            steps.issues.push("auth_username_rejected");
          } else {
            await writeCommand(socket, btoa(password), deadline);
            const authResponse = await readSmtpResponse(socket, deadline);
            steps.auth_ok = authResponse.code === 235;
            if (!steps.auth_ok) {
              steps.issues.push(authResponse.code === 535 ? "auth_invalid_credentials" : "auth_failed");
            }
          }
        }
      }
    }

    await sendQuit(socket, deadline);
    socket.conn.close();
    socket = null;

    const success = steps.tcp_connect
      && steps.banner_received
      && steps.ehlo_ok
      && steps.tls_upgraded !== false
      && steps.auth_ok !== false;

    await admin.from("audit_logs").insert({
      user_id: user.id,
      action: "settings.smtp_tested",
      entity_type: "smtp_settings",
      details: {
        host: smtp.host,
        port: smtp.port,
        success,
        steps,
      },
    });

    return jsonResponse({
      success,
      steps,
      message: success ? "Handshake SMTP zakonczony powodzeniem." : "Handshake SMTP zakonczony bledem.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";

    if (socket) {
      try {
        socket.conn.close();
      } catch {
        // no-op
      }
    }

    return jsonResponse({
      success: false,
      steps: {
        tcp_connect: false,
        banner_received: false,
        ehlo_ok: false,
        tls_upgraded: null,
        auth_ok: null,
        issues: [message],
      },
      message: `Blad testu SMTP: ${message}`,
    }, 500);
  }
});
