/**
 * verify-signature.mjs — check an anchor file's signatures, offline.
 *
 * Usage (Node 18 or later, no dependencies):
 *   node examples/verify-signature.mjs daily-seals/2026-12-15.json [fingerprint ...]
 *
 * Reads the anchor file and the signature file beside it
 * (daily-seals/2026-12-15.sig.json). The signature file holds one signature
 * per signing key, each over the anchor file's exact bytes (format
 * luu-anchor-signature/2; the single-signature format 1 is read as well).
 * Every signature must verify, and each key's fingerprint must match the key
 * inside the file. Give the fingerprints the programme publishes as further
 * arguments to check that the file was signed by the programme's keys: any key
 * verifies its own signatures, so this is the check that matters.
 *
 * The hash-based signature (SLH-DSA) needs Node 24 or later. On an older Node
 * it is reported as NOT CHECKED and the script does not report success.
 *
 * Exit status: 0 when every signature verifies (and every fingerprint is one
 * of those given, if any were given); 1 when a signature fails; 2 when nothing
 * failed but a signature could not be checked on this Node.
 */
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const KEY_TYPES = {
  Ed25519: "ed25519",
  "SLH-DSA-SHA2-128s": "slh-dsa-sha2-128s",
  "SLH-DSA-SHA2-192s": "slh-dsa-sha2-192s",
  "SLH-DSA-SHA2-256s": "slh-dsa-sha2-256s",
};

const sha256Hex = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** The signature entries of a format 1 or format 2 signature file. */
export function signatureEntries(sig) {
  if (sig?.format === "luu-anchor-signature/2") {
    if (!Array.isArray(sig.signatures) || sig.signatures.length === 0) {
      throw new Error("the signature file lists no signature");
    }
    return sig.signatures;
  }
  if (sig?.format === "luu-anchor-signature/1") {
    if (sig.algorithm !== "Ed25519") {
      throw new Error(`unexpected algorithm ${sig.algorithm}`);
    }
    return [sig];
  }
  throw new Error(`unexpected format ${sig?.format}`);
}

/**
 * Checks one entry against the anchor file's bytes.
 * Returns { status: "verified" | "failed" | "unchecked", reason? }.
 */
export function checkEntry(entry, bytes, expected) {
  const keyType = KEY_TYPES[entry.algorithm];
  if (!keyType) {
    return { status: "failed", reason: `unexpected algorithm ${entry.algorithm}` };
  }
  let key;
  try {
    key = createPublicKey({ key: entry.publicKeyPem, format: "pem" });
  } catch {
    return entry.algorithm.startsWith("SLH-DSA-")
      ? {
          status: "unchecked",
          reason: `this Node cannot check ${entry.algorithm} (Node 24 or later can)`,
        }
      : { status: "failed", reason: "the public key does not parse" };
  }
  if (key.asymmetricKeyType !== keyType) {
    return { status: "failed", reason: `the key is not a ${entry.algorithm} key` };
  }
  const fingerprint = sha256Hex(key.export({ format: "der", type: "spki" }));
  if (fingerprint !== entry.publicKeySha256) {
    return { status: "failed", reason: "the key's fingerprint does not match the key" };
  }
  if (expected.length > 0 && !expected.includes(fingerprint)) {
    return {
      status: "failed",
      reason: `signed by key ${fingerprint}, which is not one of the fingerprints given`,
    };
  }
  let ok = false;
  try {
    ok = verify(null, bytes, key, Buffer.from(entry.signature, "base64"));
  } catch {
    ok = false;
  }
  return ok
    ? { status: "verified" }
    : { status: "failed", reason: "the signature does not verify" };
}

/** Checks a signature file's JSON against the anchor file's bytes. */
export function checkSignatureFile(bytes, sig, expected = []) {
  if (sha256Hex(bytes) !== sig.fileSha256) {
    return {
      ok: false,
      exitCode: 1,
      results: [],
      reason: "the file's SHA-256 does not match the signature file",
    };
  }
  let entries;
  try {
    entries = signatureEntries(sig);
  } catch (error) {
    return { ok: false, exitCode: 1, results: [], reason: error.message };
  }
  const results = entries.map((entry) => ({
    algorithm: entry.algorithm,
    keyId: entry.keyId,
    publicKeySha256: entry.publicKeySha256,
    ...checkEntry(entry, bytes, expected),
  }));
  const failed = results.some((r) => r.status === "failed");
  const unchecked = results.some((r) => r.status === "unchecked");
  return {
    ok: !failed && !unchecked,
    exitCode: failed ? 1 : unchecked ? 2 : 0,
    results,
  };
}

export async function main(argv, log = console.log) {
  const [file, ...expected] = argv;
  if (!file || !file.endsWith(".json")) {
    log("usage: node verify-signature.mjs <anchor file .json> [fingerprint ...]");
    return 1;
  }
  const sigFile = file.replace(/\.json$/, ".sig.json");
  const bytes = await readFile(file);
  const sig = JSON.parse(await readFile(sigFile, "utf8"));
  const outcome = checkSignatureFile(bytes, sig, expected);
  if (outcome.reason) log(`FAIL ${file}: ${outcome.reason}`);
  for (const r of outcome.results) {
    const who = `${r.algorithm} signature by key ${r.keyId} (${r.publicKeySha256})`;
    if (r.status === "verified") log(`OK ${who}`);
    else if (r.status === "unchecked") log(`NOT CHECKED ${who}: ${r.reason}`);
    else log(`FAIL ${who}: ${r.reason}`);
  }
  if (outcome.ok) {
    log(
      expected.length > 0
        ? `${file}: every signature verifies, by the keys given.`
        : `${file}: every signature verifies. Compare the fingerprints with the ones the programme publishes.`,
    );
  } else if (outcome.exitCode === 2) {
    log(`${file}: nothing failed, but not every signature was checked.`);
  }
  return outcome.exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main(process.argv.slice(2)));
}
