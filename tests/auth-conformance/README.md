# JWT / JWKS Conformance Vectors

Shared test fixtures that verify **every JWT validator in the fleet behaves identically**
(Go, TypeScript, Rust). Built from the validation-pipeline rules in deep dive #5
(`jwt-jwks-best-practices-deep-dive.md`), grounded in RFC 8725 / RFC 9068 / OIDC Core.

## What's here

```
auth-conformance/
├── issuer-config.json     # harness config: pinned issuers, algs, aud, typ, ver store
├── jwks.json              # pinned JWKS: active key (test-key-1) + rotation-overlap key (test-key-2)
├── keys/                  # TEST-ONLY RSA keypairs (committed deliberately — never use in prod)
├── vectors/               # 14 fixtures: 3 accept, 11 reject
└── scripts/generate_vectors.py
```

## Vector index

| id                       | expects | pipeline step | what it proves                                                                              |
| ------------------------ | ------- | ------------- | ------------------------------------------------------------------------------------------- |
| `valid-basic`            | accept  | full pipeline | baseline: correct RS256, iss, aud, time, typ, ver                                           |
| `valid-rotation-old-key` | accept  | kid lookup    | rotation overlap: tokens signed by a retired-but-published key still verify                 |
| `valid-tenant-claims`    | accept  | full pipeline | claims convention (tenant_id, scope, role, ver) passes through                              |
| `expired`                | reject  | exp           | expiry enforced                                                                             |
| `not-yet-valid`          | reject  | nbf           | future nbf rejected                                                                         |
| `future-iat`             | reject  | iat           | far-future iat rejected (clock-skew abuse)                                                  |
| `wrong-aud`              | reject  | aud           | **the #1 real-world vuln**: token for another service rejected                              |
| `unknown-iss`            | reject  | iss allowlist | issuer not in allowlist rejected _before_ any JWKS lookup                                   |
| `alg-none`               | reject  | alg allowlist | `none` never accepted                                                                       |
| `alg-confusion-hs256`    | reject  | alg allowlist | RS256→HS256 confusion attack (HMAC over the public key) rejected because HS256 isn't pinned |
| `unknown-kid`            | reject  | kid lookup    | kid not in pinned JWKS → reject after ≤1 refresh (garbage-kid spray must not storm)         |
| `bad-signature`          | reject  | signature     | tampered signature bytes rejected                                                           |
| `typ-mismatch`           | reject  | typ           | ID token (`id_token+jwt`) can't replay as an access token (`at+jwt`, RFC 9068)              |
| `ver-mismatch`           | reject  | ver (custom)  | stale `ver` claim = revoked token family rejected                                           |

Vectors are **timeless**: accept tokens carry `exp` = 2100-01-01, reject tokens use fixed
timestamps — the fixtures never go stale and work as static files in every language's suite.
This fixture profile deliberately does not enforce a maximum token lifetime.

## The harness contract

Each language implements one function:

```
verify(token, config) -> { accept: bool, reason: string, claims?: object }
```

Rules (from `issuer-config.json` — the _only_ source of issuers, keys, and expectations):

1. `alg` must be in the pinned `algs` list — never taken from the token header.
2. `iss` must exactly match a configured issuer, **before** any key lookup. Never derive
   a JWKS URL from the token.
3. Select the key by `kid` from the pinned `jwks.json` only. Unknown `kid` → at most one
   refresh per `kid_refresh` window, then reject.
4. Verify signature, then `aud == expected_aud`, then `exp/nbf/iat` within
   `clock_skew_seconds`, then `typ == expected_typ`, then `ver` against `ver_store`.
5. Only after all checks pass, return the claims.

A test suite passes conformance when, for every vector, its verdict and reason category
match `expected` / `expected_reason`. Three vectors (`typ-mismatch`, `unknown-kid`,
`ver-mismatch`) target steps JWT libraries don't do by default — the harness must
implement them explicitly.

## Wiring per language

- **Go:** iterate vectors in `authz/internal/jwtverify` tests; `lestrrat-go/jwx` or
  `coreos/go-oidc` with explicit `jwt.WithValidateOptions` / expected-alg config.
- **TypeScript:** `jose` — `jwtVerify` with `algorithms: ['RS256']`, `audience`,
  `issuer`, and a local `createLocalJWKSet` from `jwks.json` (avoids any network).
- **Rust:** `jsonwebtoken` `DecodingKey` built from the committed public keys +
  `Validation { algorithms: [RS256], audience, issuer, leeway }`; typ and ver checks are
  manual post-verify steps (read the decoded header/claims).

## Regenerating

```bash
pip install pyjwt cryptography
python3 scripts/generate_vectors.py                # timeless set (committed)
python3 scripts/generate_vectors.py --now-relative --out /tmp/auth-integration # 1h windows
```

The script is deterministic: it reuses the committed keys, so regenerated tokens are
byte-identical for the timeless set. The relative variant requires a separate output
directory so it cannot overwrite the committed timeless fixtures.

## Notes

- The private keys in `keys/` are **committed on purpose** — these fixtures sign with
  them so every language can verify real signatures offline. They are test-only; nothing
- real uses this issuer or keys. A grep for `auth.test.example.com` should never match
  production code.
- `alg-confusion-hs256` is the vector that catches verifiers which read `alg` from the
  header: it is a _correctly-signed HMAC_ over the RSA public key and will validate in
  any library that trusts the header algorithm. It must be rejected because HS256 is not
  in the pinned allowlist.
