import { createPublicKey, createSign, createVerify } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/**
 * Reference JWT validation harness for the conformance vector set in
 * tests/auth-conformance/. This implements the harness contract from
 * tests/auth-conformance/README.md:
 *
 *   alg allowlist -> iss allowlist -> kid lookup -> signature -> aud -> time
 *   windows -> typ -> ver
 *
 * It uses only node:crypto primitives (RSA-SHA256 via createVerify) so the suite
 * has no dependencies beyond the fixtures themselves. When the product adopts a
 * JWT verification library (e.g. jose), point these vectors at that wrapper —
 * the fixtures, not this harness, are the specification.
 */

interface Jwk {
  kty: string;
  use?: string;
  alg?: string;
  kid: string;
  n: string;
  e: string;
}

interface Vector {
  id: string;
  description: string;
  token: string;
  expected: "accept" | "reject";
  expected_reason: string;
  pipeline_step: string;
}

const config = JSON.parse(
  readFileSync("tests/auth-conformance/issuer-config.json", "utf8"),
) as {
  issuers: { iss: string; algs: string[] }[];
  expected_aud: string;
  expected_typ: string;
  clock_skew_seconds: number;
  ver_store: Record<string, number>;
  required_claims: string[];
};

const jwks = JSON.parse(
  readFileSync("tests/auth-conformance/jwks.json", "utf8"),
) as { keys: Jwk[] };

const vectorsDir = "tests/auth-conformance/vectors";
const vectors = readdirSync(vectorsDir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(join(vectorsDir, f), "utf8")) as Vector)
  .sort((a, b) => a.id.localeCompare(b.id));

const decode = (b64url: string) =>
  JSON.parse(Buffer.from(b64url, "base64url").toString("utf8"));

function rsaVerify(jwk: Jwk, signingInput: string, signature: Buffer) {
  const key = createPublicKey({ key: jwk as never, format: "jwk" });
  return createVerify("RSA-SHA256").update(signingInput).verify(key, signature);
}

/**
 * The conformance harness: every verdict flows through this function.
 * Rejects return the pipeline step that fired; accepts return the claims.
 */
function verify(token: string): {
  accept: boolean;
  step: string;
  claims?: Record<string, unknown>;
} {
  const parts = token.split(".");
  if (parts.length !== 3) return { accept: false, step: "malformed" };

  // Step 1: alg must be pinned — never taken from the token header.
  const header = decode(parts[0]);
  const allowed = new Set(config.issuers.flatMap((i) => i.algs));
  if (typeof header.alg !== "string" || !allowed.has(header.alg))
    return { accept: false, step: "alg allowlist" };

  // Parse (untrusted) claims only to select configuration.
  const claims = decode(parts[1]);

  // Step 2: iss must exactly match a configured issuer, before any key lookup.
  const issuer = config.issuers.find((i) => i.iss === claims.iss);
  if (!issuer) return { accept: false, step: "iss allowlist" };

  // Step 3: select the key by kid from the pinned JWKS only.
  const jwk = jwks.keys.find((k) => k.kid === header.kid);
  if (!jwk) return { accept: false, step: "kid lookup" };

  // Step 4: verify the signature.
  const signature = Buffer.from(parts[2], "base64url");
  if (!rsaVerify(jwk, `${parts[0]}.${parts[1]}`, signature))
    return { accept: false, step: "signature" };

  // Step 5: audience must be this service.
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(config.expected_aud)) return { accept: false, step: "aud" };

  // Step 6: time windows, with the configured skew leeway.
  const now = Math.floor(Date.now() / 1000);
  const skew = config.clock_skew_seconds;
  for (const claim of config.required_claims)
    if (!(claim in claims)) return { accept: false, step: "required claims" };
  if (typeof claims.exp !== "number" || claims.exp <= now - skew)
    return { accept: false, step: "exp/nbf/iat" };
  if (
    typeof claims.nbf !== "number" ||
    !Number.isFinite(claims.nbf) ||
    claims.nbf > now + skew
  )
    return { accept: false, step: "exp/nbf/iat" };
  if (
    typeof claims.iat !== "number" ||
    !Number.isFinite(claims.iat) ||
    claims.iat > now + skew
  )
    return { accept: false, step: "exp/nbf/iat" };

  // Step 7: token type must match the expected access-token profile (RFC 9068).
  if (header.typ !== config.expected_typ)
    return { accept: false, step: "typ check" };

  // Step 8: ver claim must match the stored version for the subject.
  const stored = config.ver_store[claims.sub as string];
  if (stored === undefined || claims.ver !== stored)
    return { accept: false, step: "ver (custom)" };

  return { accept: true, step: "full pipeline", claims };
}

it("exercises every conformance vector with identical rules", () => {
  expect(vectors).toHaveLength(14);
  const seen = new Set<string>();
  for (const vector of vectors) {
    seen.add(vector.id);
    const result = verify(vector.token);
    if (vector.expected === "accept") {
      expect(
        result.accept,
        `${vector.id} should be accepted, rejected at ${result.step}`,
      ).toBe(true);
      expect(result.claims).toBeDefined();
    } else {
      expect(
        result.accept,
        `${vector.id} should be rejected (${vector.expected_reason})`,
      ).toBe(false);
      expect(
        result.step,
        `${vector.id} should fail at '${vector.pipeline_step}', failed at '${result.step}'`,
      ).toBe(vector.pipeline_step);
    }
  }
  expect([...seen].sort()).toEqual(
    [
      "alg-confusion-hs256",
      "alg-none",
      "bad-signature",
      "expired",
      "future-iat",
      "not-yet-valid",
      "typ-mismatch",
      "unknown-iss",
      "unknown-kid",
      "valid-basic",
      "valid-rotation-old-key",
      "valid-tenant-claims",
      "ver-mismatch",
      "wrong-aud",
    ].sort(),
  );
});

it("accepts a rotation-overlap token signed by the retired key", () => {
  const vector = vectors.find((v) => v.id === "valid-rotation-old-key");
  expect(vector).toBeDefined();
  const result = verify(vector!.token);
  expect(result.accept).toBe(true);
  // The header's kid is the OLD key: publish-before-sign rotation contract.
  expect(decode(vector!.token.split(".")[0]).kid).toBe("test-key-2");
});

it("rejects non-numeric and non-finite nbf and iat timestamps", () => {
  const vector = vectors.find((v) => v.id === "valid-basic")!;
  const [header, payload] = vector.token.split(".");
  const key = readFileSync("tests/auth-conformance/keys/test-key-1.pem");
  for (const claim of ["nbf", "iat"]) {
    for (const value of [null, "1700000000", "__nonfinite__"]) {
      const claims = { ...decode(payload), [claim]: value };
      const json = JSON.stringify(claims).replace('"__nonfinite__"', "1e400");
      const input = `${header}.${Buffer.from(json).toString("base64url")}`;
      const signature = createSign("RSA-SHA256")
        .update(input)
        .sign(key, "base64url");
      expect(verify(`${input}.${signature}`)).toEqual({
        accept: false,
        step: "exp/nbf/iat",
      });
    }
  }
});
