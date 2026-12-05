import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decryptApiKey,
  encryptApiKey,
  isPrivateHost,
  isValidRedirectUri,
  mapRpcError,
  parseBearer,
  randomToken,
  sha256Hex,
  validateBaseUrl,
} from "../lib/security.mjs";

test("oauth tokens are prefixed, unique, hashed deterministically", () => {
  const a = randomToken("moat_");
  const b = randomToken("moat_");
  assert.ok(a.startsWith("moat_") && a.length > 40);
  assert.notEqual(a, b);
  assert.equal(sha256Hex("abc"), sha256Hex("abc"));
  assert.notEqual(sha256Hex("abc"), sha256Hex("abd"));
  assert.match(sha256Hex("abc"), /^[0-9a-f]{64}$/);
});

test("redirect URIs: https or loopback http only, no fragment/space", () => {
  assert.equal(isValidRedirectUri("https://client.example/cb"), true);
  assert.equal(isValidRedirectUri("http://localhost:3000/cb"), true);
  assert.equal(isValidRedirectUri("http://127.0.0.1/cb"), true);
  assert.equal(isValidRedirectUri("http://evil.example/cb"), false);
  assert.equal(isValidRedirectUri("https://client.example/cb#frag"), false);
  assert.equal(isValidRedirectUri("javascript:alert(1)"), false);
  assert.equal(isValidRedirectUri("not a url"), false);
});

test("provider key encryption round-trips and fails closed", () => {
  const secret = "s".repeat(40);
  const payload = encryptApiKey("sk-test-123", secret);
  assert.ok(!payload.includes("sk-test-123"));
  assert.equal(decryptApiKey(payload, secret), "sk-test-123");
  assert.throws(() => decryptApiKey(payload, "x".repeat(40)));
  assert.throws(() => decryptApiKey("v1.bad.bad.bad", secret));
  assert.throws(() => decryptApiKey("garbage", secret));
  // tampered ciphertext must not decrypt
  const parts = payload.split(".");
  parts[3] = Buffer.from("tampered!!").toString("base64url");
  assert.throws(() => decryptApiKey(parts.join("."), secret));
});

test("SSRF guard rejects private/loopback/credentialed base URLs in prod", () => {
  for (const bad of [
    "https://127.0.0.1/v1",
    "https://10.0.0.5/v1",
    "https://172.16.0.1/v1",
    "https://192.168.1.1/v1",
    "https://169.254.169.254/latest",
    "https://[::1]/v1",
    "https://[::ffff:127.0.0.1]/v1",
    "https://localhost/v1",
    "https://svc.internal/v1",
    "https://user:pass@api.example.com/v1",
    "http://api.example.com/v1",
    "not-a-url",
  ]) {
    assert.ok(validateBaseUrl(bad, "production").error, bad);
  }
  assert.equal(
    validateBaseUrl("https://api.example.com/v1/", "production").url,
    "https://api.example.com/v1",
  );
  // loopback mock allowed outside production only
  assert.ok(validateBaseUrl("http://127.0.0.1:9999/v1", "development").url);
  assert.equal(isPrivateHost("8.8.8.8"), false);
  assert.equal(isPrivateHost("fe80::1"), true);
});

test("RPC auth helpers: bearer parsing and error mapping", () => {
  assert.equal(parseBearer("Bearer abc123"), "abc123");
  assert.equal(parseBearer("bearer  abc123 "), "abc123");
  assert.equal(parseBearer("Basic abc"), null);
  assert.equal(parseBearer("Bearer "), null);
  assert.equal(parseBearer(null), null);
  assert.equal(mapRpcError("invalid token").status, 401);
  assert.equal(mapRpcError("agent inactive").status, 401);
  assert.equal(mapRpcError("task not found").status, 404);
  assert.equal(mapRpcError("already claimed").status, 409);
  assert.equal(mapRpcError("boom").status, 400);
  // 401 mapping must not echo the raw DB message
  assert.ok(!mapRpcError("invalid token xyz").message.includes("xyz"));
});
