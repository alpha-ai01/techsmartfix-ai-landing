import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const serviceUrl = new URL("../rag-service.js", import.meta.url);

function importRagService(env) {
  return spawnSync(
    process.execPath,
    ["--input-type=module", "-e", `await import(${JSON.stringify(serviceUrl.href)})`],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        FIREBASE_SERVICE_ACCOUNT_JSON: "",
        GOOGLE_APPLICATION_CREDENTIALS: "",
        ...env,
      },
    }
  );
}

test("Firestore loads a service-account file from GOOGLE_APPLICATION_CREDENTIALS", () => {
  const directory = mkdtempSync(join(tmpdir(), "firebase-credentials-"));
  const credentialsPath = join(directory, "firebase-key.json");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  writeFileSync(
    credentialsPath,
    JSON.stringify({
      type: "service_account",
      project_id: "test-project",
      private_key_id: "test-key-id",
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
      client_email: "firebase-admin@test-project.iam.gserviceaccount.com",
      client_id: "123456789",
      auth_uri: "https://accounts.google.com/o/oauth2/auth",
      token_uri: "https://oauth2.googleapis.com/token",
      auth_provider_x509_cert_url: "https://www.googleapis.com/oauth2/v1/certs",
      client_x509_cert_url: "https://www.googleapis.com/robot/v1/metadata/x509/firebase-admin",
    })
  );

  try {
    const result = importRagService({ GOOGLE_APPLICATION_CREDENTIALS: credentialsPath });
    assert.equal(result.status, 0, result.stderr);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Firestore reports malformed inline service-account JSON as a configuration error", () => {
  const result = importRagService({ FIREBASE_SERVICE_ACCOUNT_JSON: "{not-json}" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Invalid FIREBASE_SERVICE_ACCOUNT_JSON: expected a valid JSON service account/);
});

test("Firestore uses ADC when explicit credential settings are empty", () => {
  const result = importRagService({ FIREBASE_SERVICE_ACCOUNT_JSON: " \n " });
  assert.equal(result.status, 0, result.stderr);
});
