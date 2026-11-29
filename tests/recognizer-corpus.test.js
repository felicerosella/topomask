// SPDX-License-Identifier: Apache-2.0
"use strict";

// Detection corpus. Token formats follow the gitleaks default rules (v8.30.1) and the
// Presidio predefined recognizers, both MIT licensed; the "ops" cases cover credentials
// that show up in shell history and config files. Values are synthetic and generated at
// run time, so the repository holds no string that a secret scanner would treat as live.
//
// GAPS lists the cases topomask does not detect yet: they run as `todo` and do not fail
// the suite. A recognizer change removes its ids from GAPS in the same commit; the last
// test fails if an id is listed but already detected.

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCore } = require("./load-core");

const { anonymize, newMap } = loadCore();

const GAPS = new Set([
  "gitlab-deploy-token",
  "gitlab-runner-authentication-token",
  "gitlab-ptt",
  "gitlab-cicd-job-token",
  "gitlab-rrt",
  "slack-app-token",
  "slack-webhook-url",
  "microsoft-teams-webhook",
  "age-secret-key",
  "azure-ad-client-secret",
  "hashicorp-tf-api-token",
  "vault-service-token",
  "vault-batch-token",
  "digitalocean-pat",
  "databricks-api-token",
  "doppler-api-token",
  "dynatrace-api-token",
  "grafana-service-account-token",
  "grafana-cloud-api-token",
  "grafana-api-key",
  "huggingface-access-token",
  "npm-access-token",
  "pypi-upload-token",
  "pulumi-api-token",
  "sendgrid-api-token",
  "sentry-user-token",
  "shopify-access-token",
  "linear-api-key",
  "postman-api-token",
  "heroku-api-key-v2",
  "artifactory-api-key",
  "1password-service-account-token",
  "cloudflare-origin-ca-key",
  "openshift-user-token",
  "perplexity-api-key",
  "twilio-api-key",
  "telegram-bot-api-token",
  "okta-access-token",
  "new-relic-user-api-key",
  "mailgun-private-api-token",
  "curl-auth-user",
  "kubernetes-secret-yaml",
  "nuget-config-password",
  "sonar-api-token",
  "azure-storage-account-key",
  "azure-sas-signature",
  "aws-presigned-signature",
  "mysql-password-flag",
  "sshpass",
  "ldapsearch-bind-password",
  "smbclient-user-password",
  "htpasswd-apr1",
  "credit_card",
  "phone-us",
  "it_identity_card",
  "it_passport",
  "it_driver_license",
  "es_nif",
  "uk_nino",
  "us_ssn",
  "pl_pesel",
]);

let state = 0x2f6b9a1d;
function rand() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const DIGITS = "0123456789";
const HEX = "0123456789abcdef";
const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = LOWER.toUpperCase();
const ALNUM = UPPER + LOWER + DIGITS;
const B64URL = ALNUM + "-_";
const B64 = ALNUM + "+/";

const pick = (alphabet, n) => Array.from({ length: n }, () => alphabet[Math.floor(rand() * alphabet.length)]).join("");
const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");

function luhnComplete(body) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    let d = Number(body[body.length - 1 - i]);
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return body + ((10 - (sum % 10)) % 10);
}

function ibanComplete(country, bban) {
  let m = 0;
  for (const ch of bban + country + "00") {
    const v = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) m = (m * 10 + Number(d)) % 97;
  }
  return country + String(98 - m).padStart(2, "0") + bban;
}

const bare = (v) => `upload failed using ${v} after 3 retries`;
const pass = () => pick(ALNUM, 6) + "!" + pick(ALNUM, 8);

function positives() {
  const c = [];
  const add = (source, id, text, secret) => c.push({ source, id, text, secret });
  const gl = (id, value, text = bare(value), secret = value) => add("gitleaks", id, text, secret);

  gl("aws-access-token", "AKIA" + pick(UPPER + DIGITS, 16));
  gl("github-pat", "ghp_" + pick(ALNUM, 36));
  gl("github-fine-grained-pat", "github_pat_" + pick(ALNUM, 22) + "_" + pick(ALNUM, 59));
  gl("github-oauth", "gho_" + pick(ALNUM, 36));
  gl("github-app-token", "ghs_" + pick(ALNUM, 36));
  gl("github-refresh-token", "ghr_" + pick(ALNUM, 36));
  gl("gitlab-pat", "glpat-" + pick(B64URL, 20));
  gl("gitlab-deploy-token", "gldt-" + pick(ALNUM, 20));
  gl("gitlab-runner-authentication-token", "glrt-" + pick(ALNUM, 20));
  gl("gitlab-ptt", "glptt-" + pick(HEX, 40));
  gl("gitlab-cicd-job-token", "glcbt-" + pick(ALNUM, 2) + "_" + pick(ALNUM, 20));
  gl("gitlab-rrt", "GR1348941" + pick(ALNUM, 20));
  gl("slack-bot-token", `xoxb-${pick(DIGITS, 11)}-${pick(DIGITS, 13)}-${pick(ALNUM, 24)}`);
  gl("slack-app-token", `xapp-1-A${pick(UPPER + DIGITS, 10)}-${pick(DIGITS, 13)}-${pick(HEX, 64)}`);
  {
    const path = pick(ALNUM, 24);
    const url = `https://hooks.slack.com/services/T${pick(UPPER + DIGITS, 8)}/B${pick(UPPER + DIGITS, 10)}/${path}`;
    gl("slack-webhook-url", url, `curl -X POST -d @alert.json ${url}`, path);
  }
  {
    const uuid = () => [8, 4, 4, 4, 12].map((n) => pick(HEX, n)).join("-");
    const key = pick(HEX, 32);
    const url = `https://example.webhook.office.com/webhookb2/${uuid()}@${uuid()}/IncomingWebhook/${key}/${uuid()}`;
    gl("microsoft-teams-webhook", url, `notify ${url}`, key);
  }
  gl("stripe-access-token", "sk_live_" + pick(ALNUM, 24));
  gl("openai-api-key", "sk-proj-" + pick(B64URL, 74) + "T3BlbkFJ" + pick(B64URL, 74));
  gl("anthropic-api-key", "sk-ant-api03-" + pick(B64URL, 93) + "AA");
  gl("gcp-api-key", "AIza" + pick(B64URL, 35));
  gl("jwt", `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ sub: "svc-backup", iat: 1763028131 })}.${pick(B64URL, 43)}`);
  {
    const line = pick(B64, 70);
    const key = ["-----BEGIN OPENSSH PRIVATE KEY-----", pick(B64, 70), line, pick(B64, 40), "-----END OPENSSH PRIVATE KEY-----"];
    gl("private-key", key.join("\n"), `cat id_ed25519\n${key.join("\n")}\n`, line);
  }
  gl("age-secret-key", "AGE-SECRET-KEY-1" + pick("QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L", 58));
  {
    const secret = pick(ALNUM, 3) + pick(DIGITS, 1) + "Q~" + pick(ALNUM + "~._-", 33) + pick(ALNUM, 1);
    gl("azure-ad-client-secret", secret, `az login --service-principal -u svc-backup -p ${secret} --tenant example`);
  }
  gl("hashicorp-tf-api-token", pick(LOWER + DIGITS, 14) + ".atlasv1." + pick(B64URL, 64));
  {
    const token = "hvs." + pick(B64URL, 95);
    gl("vault-service-token", token, `vault login ${token}`);
  }
  gl("vault-batch-token", "hvb." + pick(B64URL, 140));
  gl("digitalocean-pat", "dop_v1_" + pick(HEX, 64));
  gl("databricks-api-token", "dapi" + pick(HEX, 32));
  gl("doppler-api-token", "dp.pt." + pick(ALNUM, 43));
  gl("dynatrace-api-token", `dt0c01.${pick(UPPER + DIGITS, 24)}.${pick(UPPER + DIGITS, 64)}`);
  gl("grafana-service-account-token", `glsa_${pick(ALNUM, 32)}_${pick(HEX, 8)}`);
  gl("grafana-cloud-api-token", "glc_" + pick(ALNUM, 64));
  gl("grafana-api-key", "eyJrIjoi" + pick(ALNUM, 72));
  gl("huggingface-access-token", "hf_" + pick(UPPER + LOWER, 34));
  gl("npm-access-token", "npm_" + pick(ALNUM, 36));
  {
    const token = "pypi-AgEIcHlwaS5vcmc" + pick(B64URL, 60);
    gl("pypi-upload-token", token, `twine upload -u __token__ -p ${token} dist/*`);
  }
  gl("pulumi-api-token", "pul-" + pick(HEX, 40));
  gl("sendgrid-api-token", `SG.${pick(B64URL, 22)}.${pick(B64URL, 43)}`);
  gl("sentry-user-token", "sntryu_" + pick(HEX, 64));
  gl("shopify-access-token", "shpat_" + pick(HEX, 32));
  gl("linear-api-key", "lin_api_" + pick(ALNUM, 40));
  gl("postman-api-token", `PMAK-${pick(HEX, 24)}-${pick(HEX, 34)}`);
  gl("heroku-api-key-v2", "HRKU-AA" + pick(B64URL, 58));
  {
    const key = "AKCp" + pick(ALNUM, 69);
    gl("artifactory-api-key", key, `curl -H "X-JFrog-Art-Api: ${key}" https://repo.example.net/api/system/ping`);
  }
  gl("1password-service-account-token", "ops_eyJ" + pick(B64, 260));
  gl("cloudflare-origin-ca-key", `v1.0-${pick(HEX, 24)}-${pick(HEX, 146)}`);
  gl("openshift-user-token", "sha256~" + pick(B64URL, 43));
  gl("perplexity-api-key", "pplx-" + pick(ALNUM, 48));
  {
    const key = "SK" + pick(HEX, 32);
    gl("twilio-api-key", key, `twilio api:core:messages:list --api-key ${key}`);
  }
  {
    const secret = "AA" + pick(B64URL, 33);
    const url = `https://api.telegram.org/bot${pick(DIGITS, 10)}:${secret}/sendMessage`;
    gl("telegram-bot-api-token", url, `POST ${url} returned 200`, secret);
  }
  {
    const token = "00" + pick(ALNUM, 40);
    gl("okta-access-token", token, `curl -H "Authorization: SSWS ${token}" https://login.example.net/api/v1/users`);
  }
  gl("new-relic-user-api-key", "NRAK-" + pick(UPPER + DIGITS, 27));
  {
    const key = "key-" + pick(HEX, 32);
    gl("mailgun-private-api-token", key, `curl -s --user 'api:${key}' https://api.example.net/v3/messages`);
  }
  {
    const pw = pass();
    gl("curl-auth-user", pw, `curl -u svc-backup:${pw} https://backup.example.net/api/jobs`);
  }
  {
    const token = pick(B64URL, 40);
    gl("curl-auth-header", token, `curl -H "Authorization: Bearer ${token}" https://backup.example.net/api/jobs`);
  }
  {
    const auth = Buffer.from(`svc-backup:${pass()}`).toString("base64");
    const blob = Buffer.from(JSON.stringify({ auths: { "registry.example.net": { auth } } })).toString("base64");
    const yaml = `apiVersion: v1\nkind: Secret\ntype: kubernetes.io/dockerconfigjson\ndata:\n  .dockerconfigjson: ${blob}\n`;
    gl("kubernetes-secret-yaml", blob, yaml, blob.slice(-24));
  }
  {
    const pw = pass();
    gl("nuget-config-password", pw, `<add key="ClearTextPassword" value="${pw}" />`);
  }
  {
    const token = "squ_" + pick(LOWER + DIGITS, 40);
    gl("sonar-api-token", token, `mvn verify sonar:sonar -Dsonar.login=${token}`);
  }
  {
    const key = pick(HEX, 40);
    gl("cisco-meraki-api-key", key, `X-Cisco-Meraki-API-Key: ${key}`);
  }

  const ops = (id, secret, text) => add("ops", id, text, secret);
  {
    const key = pick(B64, 86) + "==";
    ops(
      "azure-storage-account-key",
      key,
      `DefaultEndpointsProtocol=https;AccountName=examplestore;AccountKey=${key};EndpointSuffix=core.windows.net`,
    );
  }
  {
    const sig = pick(B64, 43);
    ops(
      "azure-sas-signature",
      sig,
      `https://examplestore.blob.core.windows.net/backups?sv=2022-11-02&ss=b&sp=rl&se=2026-12-01T00:00:00Z&sig=${sig}%3D`,
    );
  }
  {
    const sig = pick(HEX, 64);
    ops(
      "aws-presigned-signature",
      sig,
      `https://bucket.s3.amazonaws.com/dump.tar?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=3600&X-Amz-Signature=${sig}`,
    );
  }
  {
    const pw = pass();
    ops("mysql-password-flag", pw, `mysql -u root -p${pw} -h db.example.net inventory`);
  }
  {
    const pw = pass();
    ops("sshpass", pw, `sshpass -p '${pw}' ssh admin@backup.example.net`);
  }
  {
    const pw = pass();
    ops("ldapsearch-bind-password", pw, `ldapsearch -x -D "cn=admin,dc=example,dc=net" -w ${pw} -b "dc=example,dc=net"`);
  }
  {
    const pw = pass();
    ops("smbclient-user-password", pw, `smbclient //fs.example.net/share -U svc-backup%${pw}`);
  }
  {
    const hash = `$apr1$${pick(ALNUM, 8)}$${pick(ALNUM + "./", 22)}`;
    ops("htpasswd-apr1", hash, `admin:${hash}`);
  }

  const pr = (id, secret, text = secret) => add("presidio", id, text, secret);
  {
    const cc = luhnComplete("4539" + pick(DIGITS, 11)).match(/.{4}/g).join(" ");
    pr("credit_card", cc, `charged ${cc} on 2026-11-13`);
    pr("credit_card-keyword", cc, `card: ${cc}`);
  }
  {
    const iban = ibanComplete("IT", "X" + pick(DIGITS, 10) + pick(DIGITS, 12));
    pr("iban", iban, `bonifico su ${iban}`);
  }
  pr("email", "jane.doe@example.net", "contact jane.doe@example.net for access");
  pr("ip-v4", "198.51.100.23", "connection from 198.51.100.23 port 52044");
  pr("ip-v6", "fd12:3456:789a:1::25", "peer fd12:3456:789a:1::25 reachable");
  pr("mac", "00:1B:44:11:3A:B7", "dhcp ack for 00:1B:44:11:3A:B7");
  pr("uuid", "6f1c2e8a-4b3d-4f0e-9a7c-2d5e8b1f3c4a", "vm uuid 6f1c2e8a-4b3d-4f0e-9a7c-2d5e8b1f3c4a powered on");
  pr("phone-international", "+44 20 7946 0958", "call +44 20 7946 0958 for support");
  pr("phone-us", "(201) 555-0123", "call (201) 555-0123 for support");
  pr("it_fiscal_code", "RSSMRA85T10A562S", "codice fiscale RSSMRA85T10A562S");
  pr("it_identity_card", "CA12345AB", "carta d'identità n. CA12345AB");
  pr("it_passport", "YA1234567", "passaporto n. YA1234567");
  pr("it_driver_license", "RM1234567X", "patente di guida RM1234567X");
  pr("es_nif", "12345678Z", "NIF: 12345678Z");
  pr("uk_nino", "QQ 12 34 56 C", "National Insurance number: QQ 12 34 56 C");
  pr("us_ssn", "219-09-9999", "SSN 219-09-9999");
  pr("pl_pesel", "44051401359", "PESEL: 44051401359");
  return c;
}

function negatives() {
  const sha256 = pick(HEX, 64);
  return [
    { id: "git-commit", text: `Merge commit ${pick(HEX, 40)} into main` },
    { id: "sha256sum", text: `${sha256}  topomask-setup.exe` },
    { id: "image-digest", text: `pulled app@sha256:${sha256}`, keep: `sha256:${sha256}` },
    { id: "rpm-nevra", text: "Installed: openssl-libs-3.2.2-6.el9_5.x86_64", keep: "openssl-libs-3.2.2-6.el9_5.x86_64" },
    { id: "iso-timestamp", text: "job finished at 2026-11-13T10:02:11.123Z", keep: "2026-11-13T10:02:11.123Z" },
    { id: "hresult", text: "error 0x80070005 (access denied)", keep: "0x80070005" },
  ].map((n) => ({ ...n, keep: n.keep || n.text.split(" ").find((w) => /^[0-9a-f]{40,}$/.test(w)) || n.text }));
}

const POSITIVES = positives();
const NEGATIVES = negatives();

function mask(text) {
  return anonymize(text, newMap(), "", {}).text;
}

function leaked(c) {
  const out = mask(c.text).toLowerCase();
  const s = c.secret.toLowerCase();
  return out.includes(s) || (s.length > 16 && out.includes(s.slice(-12)));
}

for (const c of POSITIVES) {
  test(`detects ${c.source}:${c.id}`, { todo: GAPS.has(c.id) }, () => {
    assert.ok(!leaked(c), `"${c.secret}" leaked in: ${mask(c.text)}`);
  });
}

for (const n of NEGATIVES) {
  test(`leaves ${n.id} untouched`, () => {
    const out = mask(n.text);
    assert.ok(out.includes(n.keep), `"${n.keep}" altered in: ${out}`);
  });
}

test("GAPS lists only known, still undetected cases", () => {
  const ids = new Set(POSITIVES.map((c) => c.id));
  assert.equal(ids.size, POSITIVES.length, "duplicate case ids");
  for (const id of GAPS) {
    assert.ok(ids.has(id), `unknown id in GAPS: ${id}`);
    assert.ok(leaked(POSITIVES.find((c) => c.id === id)), `${id} is detected now: remove it from GAPS`);
  }
});
