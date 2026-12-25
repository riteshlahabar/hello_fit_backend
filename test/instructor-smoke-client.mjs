/** The request, upload, assertion and tally helpers both parts of the instructor suite share. */

// Overridable so the suite can run against a second build while a dev
// server already holds 3000.
const BASE = process.env.SMOKE_BASE_URL ?? 'http://localhost:3000/api/v1';

let token = '';
let adminToken = '';
let pass = 0;
let fail = 0;

export async function call(method, path, body, expect = 200, asAdmin = false) {
  const bearer = asAdmin ? adminToken : token;
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({}));
  const ok = res.status === expect;
  if (ok) pass += 1;
  else fail += 1;
  const label = `${ok ? 'PASS' : 'FAIL'}  ${method} ${path}`;
  console.log(
    `${label.padEnd(62)} ${res.status}${ok ? '' : ` (wanted ${expect})`}` +
      (ok ? '' : `  ${JSON.stringify(json).slice(0, 240)}`),
  );
  return json;
}

/** Multipart upload of a tiny in-memory file. */
export async function upload(docType, { mime = 'application/pdf', bytes = 2048, expiryDate } = {}, expect = 201) {
  const form = new FormData();
  form.set('docType', docType);
  if (expiryDate) form.set('expiryDate', expiryDate);
  form.set(
    'file',
    new Blob([new Uint8Array(bytes).fill(37)], { type: mime }),
    `${docType.toLowerCase()}.${mime === 'application/pdf' ? 'pdf' : 'png'}`,
  );

  const res = await fetch(`${BASE}/app/instructor/documents`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  const ok = res.status === expect;
  if (ok) pass += 1;
  else fail += 1;
  console.log(
    `${(ok ? 'PASS  ' : 'FAIL  ') + `upload ${docType}`.padEnd(56)} ${res.status}` +
      (ok ? '' : ` (wanted ${expect})  ${JSON.stringify(json).slice(0, 240)}`),
  );
  return json;
}

export function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) pass += 1;
  else fail += 1;
  console.log(
    ((ok ? 'PASS  ' : 'FAIL  ') + label).padEnd(62) +
      ` ${JSON.stringify(actual)}${ok ? '' : ` (wanted ${JSON.stringify(expected)})`}`,
  );
}

export function setToken(value) {
  token = value;
}

export function setAdminToken(value) {
  adminToken = value;
}

/** Prints the tally and ends the process. */
export function done() {
  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail === 0 ? 0 : 1);
}
