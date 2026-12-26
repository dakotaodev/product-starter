#!/usr/bin/env python3
"""Generate the JWT/JWKS conformance vector set.

Produces, relative to this script's parent directory (the auth-conformance root):
  - jwks.json            two published RSA keys (active + rotation-overlap)
  - vectors/*.json       one fixture per case (accept / reject), each with the raw JWT
  - keys/test-key-*.pem  the TEST-ONLY signing keys (never use in production)

Design: vectors are TIMELESS — accept tokens carry exp = 2100-01-01, reject tokens use
fixed past/future timestamps — so the fixtures never go stale and every language's test
suite can consume them as static files. Run with --now-relative to emit a parallel set
with current-time-relative timestamps for integration tests.

Usage:
  python3 scripts/generate_vectors.py [--now-relative] [--out DIR]
"""
import argparse
import base64
import json
import os
import time
from pathlib import Path

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

HERE = Path(__file__).resolve().parent.parent          # auth-conformance root
KEYS_DIR = HERE / "keys"
VECTORS_DIR = HERE / "vectors"

ISSUER = "https://auth.test.example.com"
AUD = "api.test.example.com"
ALG = "RS256"

# Timeless anchor points
T_IAT = 1700000000          # 2023-11-14 — plausible issuance time for all tokens
T_EXP_VALID = 4102444800     # 2100-01-01 — accept tokens are "valid" for ~70 years
T_PAST = 946684800           # 2000-01-01 — always expired

SUB = "user-123"
TENANT = "tenant-acme"
STORED_VER = 1               # what the harness's version store returns for SUB
BASE_CLAIMS = {
    "sub": SUB,
    "tenant_id": TENANT,
    "scope": "orders:read orders:write",
    "role": "member",
    "ver": STORED_VER,
}


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def ensure_keys():
    """Generate the two TEST-ONLY RSA keypairs once; reuse on later runs."""
    KEYS_DIR.mkdir(parents=True, exist_ok=True)
    keys = {}
    for kid in ("test-key-1", "test-key-2"):
        priv_path = KEYS_DIR / f"{kid}.pem"
        pub_path = KEYS_DIR / f"{kid}.pub.pem"
        if priv_path.exists():
            priv = serialization.load_pem_private_key(priv_path.read_bytes(), password=None)
        else:
            priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
            priv_path.write_bytes(priv.private_bytes(
                serialization.Encoding.PEM,
                serialization.PrivateFormat.PKCS8,
                serialization.NoEncryption()))
            pub_path.write_bytes(priv.public_key().public_bytes(
                serialization.Encoding.PEM,
                serialization.PublicFormat.SubjectPublicKeyInfo))
            os.chmod(priv_path, 0o600)
        keys[kid] = priv
    return keys


def build_jwks(keys):
    jwks = {"keys": []}
    for kid, priv in keys.items():
        pub = priv.public_key().public_numbers()
        jwks["keys"].append({
            "kty": "RSA",
            "use": "sig",
            "alg": ALG,
            "kid": kid,
            "n": b64url(pub.n.to_bytes((pub.n.bit_length() + 7) // 8, "big")),
            "e": b64url(pub.e.to_bytes((pub.e.bit_length() + 7) // 8, "big")),
        })
    # key-1 is active; key-2 is published-but-no-longer-signing (rotation overlap)
    jwks["keys"][1]["note"] = "rotation overlap: still published, no longer signs new tokens"
    return jwks


def sign(claims, key, kid=..., typ="at+jwt", alg=ALG, headers=None):
    hdr = dict(headers or {})
    if kid is not ...:
        hdr.setdefault("kid", kid)
    hdr.setdefault("typ", typ)
    hdr.setdefault("alg", alg)
    return jwt.encode(claims, key, algorithm=alg, headers=hdr)


def hs_confusion_token(pub_pem: bytes) -> str:
    """The classic RS256->HS256 confusion token: HMAC signed with the public key."""
    header = {"alg": "HS256", "typ": "at+jwt", "kid": "test-key-1"}
    claims = {**BASE_CLAIMS, "iss": ISSUER, "aud": AUD,
              "iat": T_IAT, "exp": T_EXP_VALID, "nbf": T_IAT, "jti": "confusion-1"}
    signing_input = b64url(json.dumps(header, separators=(",", ":")).encode()) + "." + \
        b64url(json.dumps(claims, separators=(",", ":")).encode())
    import hmac, hashlib
    sig = hmac.new(pub_pem, signing_input.encode(), hashlib.sha256).digest()
    return signing_input + "." + b64url(sig)


def none_token() -> str:
    header = {"alg": "none", "typ": "at+jwt"}
    claims = {**BASE_CLAIMS, "iss": ISSUER, "aud": AUD,
              "iat": T_IAT, "exp": T_EXP_VALID, "nbf": T_IAT, "jti": "none-1"}
    return b64url(json.dumps(header, separators=(",", ":")).encode()) + "." + \
        b64url(json.dumps(claims, separators=(",", ":")).encode()) + "."


def vector(vid, description, category, token, expected, reason, pipeline_step, notes=""):
    return {
        "id": vid,
        "description": description,
        "category": category,
        "token": token,
        "expected": expected,
        "expected_reason": reason,
        "pipeline_step": pipeline_step,
        "notes": notes,
    }


def build_vectors(keys, now_relative=False):
    now = int(time.time()) if now_relative else T_IAT
    exp_valid = now + 3600 if now_relative else T_EXP_VALID

    def base(over=None):
        c = {**BASE_CLAIMS, "iss": ISSUER, "aud": AUD,
             "iat": now if now_relative else T_IAT,
             "exp": exp_valid, "nbf": now if now_relative else T_IAT}
        c.update(over or {})
        return c

    k1, k2 = keys["test-key-1"], keys["test-key-2"]
    out = []

    # ---------- ACCEPT ----------
    out.append(vector(
        "valid-basic",
        "Correctly signed RS256 token, all claims valid",
        "accept", sign(base({"jti": "v-basic"}), k1, kid="test-key-1"),
        "accept", "all checks pass", "full pipeline"))
    out.append(vector(
        "valid-rotation-old-key",
        "Signed by the OLD key (kid test-key-2) still published in JWKS during rotation overlap",
        "accept", sign(base({"jti": "v-rot"}), k2, kid="test-key-2"),
        "accept", "rotation overlap: retired signing key remains a valid verification key",
        "kid lookup", "Guards the publish-before-sign rotation contract"))
    out.append(vector(
        "valid-tenant-claims",
        "Valid token exercising the claims convention (tenant_id, scope, role, ver)",
        "accept", sign(base({"jti": "v-conv", "role": "admin", "scope": "orders:delete"}),
                       k1, kid="test-key-1"),
        "accept", "all checks pass", "full pipeline"))

    # ---------- REJECT: time windows ----------
    out.append(vector(
        "expired",
        "exp in the past (2000-01-01)",
        "reject", sign(base({"jti": "x-exp", "exp": T_PAST}), k1, kid="test-key-1"),
        "reject", "token expired", "exp/nbf/iat"))
    out.append(vector(
        "not-yet-valid",
        "nbf in the far future (2100)",
        "reject", sign(base({"jti": "x-nbf", "nbf": T_EXP_VALID}), k1, kid="test-key-1"),
        "reject", "token not yet valid", "exp/nbf/iat"))
    out.append(vector(
        "future-iat",
        "iat in the far future (clock-skew abuse)",
        "reject", sign(base({"jti": "x-iat", "iat": T_EXP_VALID}), k1, kid="test-key-1"),
        "reject", "issued in the future beyond skew leeway", "exp/nbf/iat"))

    # ---------- REJECT: identity / audience ----------
    out.append(vector(
        "wrong-aud",
        "Valid token, but audience is a different service",
        "reject", sign(base({"jti": "x-aud", "aud": "other-api.test.example.com"}),
                       k1, kid="test-key-1"),
        "reject", "aud does not match this service", "aud"))
    out.append(vector(
        "unknown-iss",
        "Correctly signed by our key, but iss is not in the allowlist",
        "reject", sign(base({"jti": "x-iss", "iss": "https://evil.example.com"}),
                       k1, kid="test-key-1"),
        "reject", "issuer not in allowlist", "iss allowlist",
        "The harness must reject BEFORE any JWKS lookup keyed off the token's iss"))

    # ---------- REJECT: algorithm attacks ----------
    out.append(vector(
        "alg-none",
        "Unsecured JWT (alg: none, empty signature)",
        "reject", none_token(),
        "reject", "alg none is never in the allowlist", "alg allowlist"))
    out.append(vector(
        "alg-confusion-hs256",
        "RS256->HS256 confusion: header says HS256, HMAC signature over the RSA public key",
        "reject",
        hs_confusion_token((KEYS_DIR / "test-key-1.pub.pem").read_bytes()),
        "reject", "HS256 is not in the pinned alg allowlist", "alg allowlist",
        "A verifier that reads alg from the header would ACCEPT this token"))

    # ---------- REJECT: key/signature ----------
    out.append(vector(
        "unknown-kid",
        "Correctly signed, but kid is not in the JWKS",
        "reject", sign(base({"jti": "x-kid"}), k1, kid="attacker-key-xyz"),
        "reject", "no key matches kid after one forced refresh", "kid lookup",
        "Harness: rate-limit the refresh; a garbage-kid spray must not cause a fetch storm"))
    out.append(vector(
        "bad-signature",
        "Valid header and payload, tampered signature bytes",
        "reject", None,  # filled in below after valid-basic exists
        "reject", "signature verification failed", "signature"))

    # ---------- REJECT: typ / conventions ----------
    out.append(vector(
        "typ-mismatch",
        "Signed as an ID token (typ: id_token+jwt) presented where an access token is required",
        "reject", sign(base({"jti": "x-typ"}), k1, kid="test-key-1", typ="id_token+jwt"),
        "reject", "typ does not match expected access-token type (RFC 9068)",
        "typ check"))
    out.append(vector(
        "ver-mismatch",
        "Valid token, but ver claim does not match the stored version (revoked family)",
        "reject", sign(base({"jti": "x-ver", "ver": 999}), k1, kid="test-key-1"),
        "reject", "ver mismatch with stored user version", "ver (custom)"))

    # fill bad-signature from valid-basic
    valid_basic = next(v for v in out if v["id"] == "valid-basic")
    sig = valid_basic["token"].rsplit(".", 1)[1]
    tampered = ("A" if sig[0] != "A" else "B") + sig[1:]
    out[next(i for i, v in enumerate(out) if v["id"] == "bad-signature")]["token"] = \
        valid_basic["token"].rsplit(".", 1)[0] + "." + tampered

    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--now-relative", action="store_true",
                    help="emit current-time-relative vectors (integration variant)")
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args()

    if args.now_relative and (args.out is None or args.out.resolve() == HERE):
        ap.error("--now-relative requires --out pointing to a separate directory")

    keys = ensure_keys()
    jwks = build_jwks(keys)
    vectors = build_vectors(keys, now_relative=args.now_relative)

    out_root = args.out or HERE
    out_root.mkdir(parents=True, exist_ok=True)
    (out_root / "jwks.json").write_text(json.dumps(jwks, indent=2) + "\n")
    vdir = out_root / "vectors"
    vdir.mkdir(parents=True, exist_ok=True)
    for v in vectors:
        (vdir / f"{v['id']}.json").write_text(json.dumps(v, indent=2) + "\n")
    print(f"wrote jwks.json ({len(jwks['keys'])} keys) and {len(vectors)} vectors to {out_root}")


if __name__ == "__main__":
    main()
