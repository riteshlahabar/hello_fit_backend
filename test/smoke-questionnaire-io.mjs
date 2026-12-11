/**
 * The admin additions of 10/11-12-2026, called from `smoke-questionnaire.mjs`
 * inside its `withAdmin`: the allowedExperienceOptions rule, the `q` /
 * `isActive` filters, export in CSV/XLSX/XLS and the all-or-nothing import.
 * Every imported row is inactive, so the app-side assertions are untouched.
 */
import { BASE } from './smoke-harness.mjs';
import { uploadTo } from './multipart-upload.mjs';

const CSV = 'text/csv';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const XLS = 'application/vnd.ms-excel';
const HEAD = 'Question,Stage,Answer type,Options,Tiers shown,Sort order,Active';
const SPECIAL = ['PT_SP_1Y_PLUS', 'PT_SP_3Y_PLUS'];

async function download(s, query) {
  const res = await fetch(`${BASE}/admin/questions/export?${query}`, {
    headers: { authorization: `Bearer ${s.getToken('admin')}` },
  });
  return { status: res.status, type: res.headers.get('content-type') ?? '', name: res.headers.get('content-disposition') ?? '', body: Buffer.from(await res.arrayBuffer()) };
}

const upload = (s, body, filename, type) =>
  uploadTo('/admin/questions/import', s.getToken('admin'), {}, { body: Buffer.from(body), filename, type });

const field = (res) => res?.error?.details?.[0]?.field;

export async function runIo(s, stamp, tempIds) {
  s.section('allowedExperienceOptions only on a BEFORE_TRAINER Yes/No');
  const late = await s.call('POST', '/admin/questions', { question: 'Q', stage: 'AFTER_BOOKING', answerType: 'YES_NO', allowedExperienceOptions: SPECIAL }, 400);
  s.check('after-booking refused on allowedExperienceOptions', field(late), 'allowedExperienceOptions');
  const text = await s.call('POST', '/admin/questions', { question: 'Q', stage: 'BEFORE_TRAINER', answerType: 'TEXT', allowedExperienceOptions: SPECIAL }, 400);
  s.check('TEXT refused on allowedExperienceOptions', field(text), 'allowedExperienceOptions');
  const unknown = await s.call('POST', '/admin/questions', { question: 'Q', stage: 'BEFORE_TRAINER', answerType: 'YES_NO', allowedExperienceOptions: ['GOLD'] }, 400);
  s.check('unknown tier key refused', JSON.stringify(unknown?.error?.details ?? '').includes('allowedExperienceOptions'), true);
  await s.call('POST', '/admin/questions', { question: 'Q', stage: 'BEFORE_TRAINER', answerType: 'YES_NO', allowedExperienceOptions: [SPECIAL[0], SPECIAL[0]] }, 400);
  await s.call('POST', '/admin/questions', { question: 'Q', stage: 'BEFORE_TRAINER', answerType: 'YES_NO', allowedExperienceOptions: 'PT_SP_1Y_PLUS' }, 400);
  const first = (await s.call('GET', '/admin/questions?stage=BEFORE_TRAINER'))?.data?.[0];
  s.check('seeded first question shows Premium + Elite', first?.allowedExperienceOptions, SPECIAL);
  const merged = await s.call('PUT', `/admin/questions/${first.id}`, { question: first.question, stage: 'BEFORE_TRAINER', answerType: 'TEXT' }, 400);
  s.check('update checks the merged row (tiers kept)', field(merged), 'allowedExperienceOptions');

  s.section('filters q + isActive');
  const q = await s.call('GET', '/admin/questions?q=PREGNANT');
  s.check('q is case-insensitive contains', q?.data?.map((r) => r.question), ['Are you pregnant?']);
  s.check('pregnant question restricts nobody', q?.data?.[0]?.allowedExperienceOptions, []);
  const inactive = await s.call('GET', '/admin/questions?isActive=false&limit=100');
  s.check('isActive=false only inactive rows', (inactive?.data ?? []).every((r) => r.isActive === false), true);
  const active = await s.call('GET', '/admin/questions?isActive=true&limit=100');
  s.check('isActive=true has the 12', (active?.data ?? []).length >= 12, true);
  await s.call('GET', '/admin/questions?isActive=maybe', undefined, 400);

  s.section('export csv / xlsx / xls');
  const csv = await download(s, 'format=csv&q=pregnant');
  s.check('csv 200', csv.status, 200);
  s.check('csv content type', csv.type.startsWith('text/csv'), true);
  s.check('filename dated dd-mm-yyyy', /filename="questions-\d{2}-\d{2}-\d{4}\.csv"/.test(csv.name), true);
  const lines = csv.body.toString('utf8').replace(/^﻿/, '').trim().split('\n');
  s.check('header + 1 filtered row', lines.length, 2);
  s.check('header has Tiers shown', lines[0].includes('Tiers shown'), true);
  s.check('created dd-mm-yyyy HH:mm:ss', /\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}/.test(lines[1]), true);
  const med = await download(s, 'format=csv&q=ongoing%20medical');
  s.check('tiers exported as labels', med.body.toString('utf8').includes('Premium, Elite'), true);
  const multi = await download(s, 'format=csv&q=following%20health');
  s.check('options joined with " | "', multi.body.toString('utf8').includes('Heart Attack | Stroke'), true);
  const x = await download(s, 'format=xlsx');
  s.check('xlsx is a zip', x.status === 200 && x.body[0] === 0x50 && x.body[1] === 0x4b, true);
  // .xls needs SheetJS, not fetchable here (state/backend/questionnaire.md): a named 400 meanwhile.
  const xl = await download(s, 'format=xls');
  s.check('xls refused by name until SheetJS', `${xl.status}:${JSON.parse(xl.body.toString()).error?.details?.[0]?.field}`, '400:format');
  s.check('bad format 400', (await download(s, 'format=pdf')).status, 400);

  s.section('import — all or nothing, per-row errors');
  const tag = `Imp ${stamp}`;
  const good = `${HEAD}\n${tag} one,AFTER_BOOKING,TEXT,,,,No\n"${tag} two",AFTER_BOOKING,MULTI_CHOICE,A | B,,,No\n"${tag} three",BEFORE_TRAINER,YES_NO,,"premium, ELITE",,No\n`;
  const ok = await upload(s, good, 'q.csv', CSV);
  s.check('csv import 200', ok.status, 200);
  s.check('data.imported = 3', ok.json?.data?.imported, 3);
  tempIds.push(...(ok.json?.data?.rows ?? []).map((r) => r.id));
  s.check('options split on |', ok.json?.data?.rows?.[1]?.options, ['A', 'B']);
  s.check('tier labels read case-insensitively', ok.json?.data?.rows?.[2]?.allowedExperienceOptions, SPECIAL);

  const bad = `${HEAD}\n${tag} keep-out,AFTER_BOOKING,TEXT,,,,No\n${tag} x,AFTER_BOOKING,ESSAY,,,,No\n${tag} y,AFTER_BOOKING,MULTI_CHOICE,Only,,,No\n${tag} z,AFTER_BOOKING,TEXT,,Elite,,No\n"${tag} w",BEFORE_TRAINER,YES_NO,,"Premium, Gold",,No\n`;
  const no = await upload(s, bad, 'q.csv', CSV);
  s.check('bad rows 400', no.status, 400);
  s.check('row + field per error', (no.json?.error?.details ?? []).map((e) => `${e.row}:${e.field}`), ['3:answerType', '4:options', '5:allowedExperienceOptions', '6:allowedExperienceOptions']);
  s.check('unknown label named', (no.json?.error?.details ?? []).some((e) => String(e.message).includes('"Gold" is not a tier')), true);
  const leaked = await s.call('GET', `/admin/questions?q=${encodeURIComponent(`${tag} keep-out`)}`);
  s.check('the valid row was not written', leaked?.data?.length, 0);

  const ext = await upload(s, good, 'q.txt', 'text/plain');
  s.check('.txt refused on file', `${ext.status}:${ext.json?.error?.details?.[0]?.field}`, '400:file');
  const mime = await upload(s, good, 'q.csv', 'application/pdf');
  s.check('mime mismatch refused', mime.status, 400);
  const fake = await upload(s, good, 'q.xlsx', XLSX);
  s.check('csv bytes named .xlsx refused', fake.status, 400);
  const head = await upload(s, 'Name,Stage\nx,AFTER_BOOKING\n', 'q.csv', CSV);
  s.check('missing column named', head.json?.error?.details?.[0]?.field, 'question');
  const big = await upload(s, `${HEAD}\n${'x'.repeat(2 * 1024 * 1024 + 10)}`, 'q.csv', CSV);
  s.check('over 2 MB refused', big.status === 413 || big.status === 400, true);
  const none = await uploadTo('/admin/questions/import', s.getToken('admin'), {}, { body: null });
  s.check('no file 400', none.status, 400);

  s.section('round trip: an xlsx export re-imports');
  for (const [fmt, type, rows] of [['xlsx', XLSX, 3]]) {
    const file = await download(s, `format=${fmt}&q=${encodeURIComponent(tag)}`);
    const back = await upload(s, file.body, `q.${fmt}`, type);
    s.check(`${fmt} re-imports its ${rows} rows`, back.json?.data?.imported, rows);
    const tiers = (back.json?.data?.rows ?? []).find((r) => r.stage === 'BEFORE_TRAINER')?.allowedExperienceOptions;
    s.check(`${fmt} round-trips the tiers`, tiers, SPECIAL);
    tempIds.push(...(back.json?.data?.rows ?? []).map((r) => r.id));
  }

  const xlsUp = await upload(s, Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0]), 'q.xls', XLS);
  s.check('xls import refused until SheetJS', xlsUp.status, 400);

  const anon = await fetch(`${BASE}/admin/questions/export?format=csv`);
  s.check('export needs a token', anon.status, 401);
  const anonUp = await uploadTo('/admin/questions/import', '', {}, { body: Buffer.from(good), filename: 'q.csv', type: CSV });
  s.check('import needs a token', anonUp.status, 401);
}
