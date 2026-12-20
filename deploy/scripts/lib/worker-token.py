"""Krótkie poświadczenie jednej operacji harmonogramu, bez sesji użytkownika."""
import base64
import hashlib
import hmac
import json
import os
import sys
import time


def encode(value):
    return base64.urlsafe_b64encode(value).rstrip(b"=")


def segment(value):
    return encode(json.dumps(value, separators=(",", ":")).encode())


if __name__ == "__main__":
    actor, scope = sys.argv[1:]
    secret = os.environ.get("JWT_SECRET")
    if not secret or not actor or not scope:
        sys.exit("Brak konfiguracji zadania.")
    now = int(time.time())
    claims = {
        "iss": "predikta-scheduler", "role": "anon", "iat": now, "exp": now + 300,
        "worker_actor": actor, "worker_scope": scope,
    }
    message = segment({"alg": "HS256", "typ": "JWT"}) + b"." + segment(claims)
    signature = hmac.new(secret.encode(), message, hashlib.sha256).digest()
    print((message + b"." + encode(signature)).decode())
