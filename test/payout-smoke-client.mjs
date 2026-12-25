/** The request, assertion and tally helpers every part of the payout suite shares. */

// Overridable so the suite can run against a second build while a dev
// server already holds 3000.
const BASE = process.env.SMOKE_BASE_URL ?? 'http://localhost:3000/api/v1';

let adminToken = '';
let pass = 0;
let fail = 0;

export async function call(method, path, body, expect = 200, token = adminToken) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({}));
  const ok = res.status === expect;
  if (ok) pass += 1;
  else fail += 1;
  console.log(
    `${(ok ? 'PASS  ' : 'FAIL  ') + `${method} ${path}`.padEnd(58)} ${res.status}` +
      (ok ? '' : ` (wanted ${expect})  ${JSON.stringify(json).slice(0, 280)}`),
  );
  return json;
}

export function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) pass += 1;
  else fail += 1;
  console.log(
    ((ok ? 'PASS  ' : 'FAIL  ') + label).padEnd(64) +
      ` ${JSON.stringify(actual)}${ok ? '' : ` (wanted ${JSON.stringify(expected)})`}`,
  );
}

export function setAdminToken(token) {
  adminToken = token;
}

/** Prints the tally and ends the process. */
export function done() {
  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail === 0 ? 0 : 1);
}
