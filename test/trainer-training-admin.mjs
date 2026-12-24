/**
 * The admin half of `smoke-trainer-training.mjs`: CRUD, every refusal by
 * field, search / filter / sort / page, and import / export. Everything it
 * makes is **inactive**, so no other local trainer is locked while it runs.
 */
import { BASE } from './smoke-harness.mjs';
import { uploadTo } from './multipart-upload.mjs';

export const PATH = '/admin/training-questions';
const CSV = 'text/csv';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const HEAD = 'Question,Correct answer,Sort order,Status';

async function download(s, query) {
  const res = await fetch(`${BASE}${PATH}/export?${query}`, {
    headers: { authorization: `Bearer ${s.getToken('admin')}` },
  });
  return {
    status: res.status,
    name: res.headers.get('content-disposition') ?? '',
    body: Buffer.from(await res.arrayBuffer()),
  };
}

const upload = (s, body, filename = 'q.csv', type = CSV) =>
  uploadTo(`${PATH}/import`, s.getToken('admin'), {}, { body: Buffer.from(body), filename, type });

export async function assertAdmin(s, tag) {
  s.section('admin adds, edits, switches off, deletes');
  const body = { question: `  ${tag} alpha?  `, correctAnswer: false, sortOrder: 7, isActive: false };
  const a = (await s.call('POST', PATH, body, 201))?.data;
  s.check('saved trimmed, answer No', [a?.question, a?.correctAnswer, a?.sortOrder, a?.isActive], [`${tag} alpha?`, false, 7, false]);
  s.check('created dd-mm-yyyy HH:mm:ss', /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}$/.test(a?.createdAt), true);
  const b = (await s.call('POST', PATH, { question: `${tag} beta?`, correctAnswer: true, isActive: false }, 201))?.data;
  s.check('no sort order lands after the last', b?.sortOrder > 7, true);
  const edited = await s.call('PUT', `${PATH}/${a.id}`, { question: `${tag} alpha 2?`, correctAnswer: true });
  s.check('edit keeps order and status left out', [edited?.data?.correctAnswer, edited?.data?.sortOrder, edited?.data?.isActive], [true, 7, false]);

  s.section('refusals name the field');
  const named = async (sent, field) => {
    const res = await s.call('POST', PATH, { question: 'Q?', correctAnswer: true, isActive: false, ...sent }, 400);
    s.check(`${JSON.stringify(sent).slice(0, 40)} -> ${field}`, String(res?.error?.details?.[0]).startsWith(field), true);
  };
  await named({ question: '' }, 'question');
  await named({ question: '   ' }, 'question');
  await named({ question: 'x'.repeat(1001) }, 'question');
  await named({ correctAnswer: undefined }, 'correctAnswer');
  await named({ correctAnswer: 'No' }, 'correctAnswer');
  await named({ sortOrder: -1 }, 'sortOrder');
  await named({ sortOrder: 1.5 }, 'sortOrder');
  await named({ isActive: 'false' }, 'isActive');
  await s.call('POST', PATH, { question: 'Q?', correctAnswer: true, id: a.id }, 400);
  await s.call('PUT', `${PATH}/${crypto.randomUUID()}`, { question: 'Q?', correctAnswer: true }, 404);
  await s.call('PUT', `${PATH}/not-a-uuid`, { question: 'Q?', correctAnswer: true }, 400);

  s.section('search, filter, sort, page');
  const q = encodeURIComponent(tag);
  const names = async (query) => (await s.call('GET', `${PATH}?q=${q}&${query}`))?.data?.map((r) => r.question.replace(`${tag} `, ''));
  s.check('search is case-blind', (await s.call('GET', `${PATH}?q=${encodeURIComponent(tag.toUpperCase())}`))?.data?.length, 2);
  s.check('sorted by order', await names('sortBy=sortOrder'), ['alpha 2?', 'beta?']);
  s.check('sorted by question desc', await names('sortBy=question&sortDir=desc'), ['beta?', 'alpha 2?']);
  await names('sortBy=correctAnswer');
  await names('sortBy=isActive');
  s.check('active filter', await names('isActive=true'), []);
  s.check('inactive filter', (await names('isActive=false'))?.length, 2);
  const paged = await s.call('GET', `${PATH}?q=${q}&limit=1&page=2`);
  s.check('page 2 of 2', [paged?.data?.length, paged?.meta?.total, paged?.meta?.pages], [1, 2, 2]);
  await s.call('GET', `${PATH}?sortBy=password`, undefined, 400);
  await s.call('GET', `${PATH}?isActive=maybe`, undefined, 400);
  await s.call('GET', `${PATH}?limit=101`, undefined, 400);

  s.section('export');
  const csv = await download(s, `format=csv&q=${q}&sortBy=question`);
  const lines = csv.body.toString('utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  s.check('dated file name', /filename="training-questions-\d{2}-\d{2}-\d{4}\.csv"/.test(csv.name), true);
  s.check('header', lines[0], `${HEAD},Created,Updated`);
  s.check('rows carry words, not booleans', lines[1].startsWith(`${tag} alpha 2?,Yes,7,Inactive,`), true);
  s.check('xls refused by name, as for health questions', (await download(s, 'format=xls')).status, 400);
  s.check('unknown format refused', (await download(s, 'format=pdf')).status, 400);

  s.section('import: all or nothing');
  const ok = await upload(s, `${HEAD}\n${tag} in one?,yes,3,Inactive\n${tag} in two?,NO,,inactive\n`);
  s.check('two rows in', [ok.status, ok.json?.data?.imported], [200, 2]);
  s.check('answers read', ok.json?.data?.rows?.map((r) => [r.correctAnswer, r.isActive]), [[true, false], [false, false]]);
  const bad = await upload(s, `${HEAD}\n${tag} keep out?,Yes,,Inactive\n,Yes,,Inactive\n${tag} x?,Maybe,,Inactive\n${tag} y?,No,abc,Off\n`);
  s.check('row and field per error', [bad.status, bad.json?.error?.details?.map((e) => `${e.row}:${e.field}`)], [400, ['3:question', '4:correctAnswer', '5:sortOrder', '5:isActive']]);
  s.check('the good row was not written', (await s.call('GET', `${PATH}?q=${encodeURIComponent(`${tag} keep`)}`))?.data?.length, 0);
  const head = await upload(s, 'Question\nx?\n');
  s.check('missing column named', head.json?.error?.details?.[0]?.field, 'correctAnswer');
  s.check('.txt refused', (await upload(s, 'x', 'q.txt', 'text/plain')).status, 400);
  const xlsx = await download(s, `format=xlsx&q=${encodeURIComponent(`${tag} in`)}`);
  const back = await upload(s, xlsx.body, 'q.xlsx', XLSX);
  s.check('an xlsx export re-imports', back.json?.data?.rows?.map((r) => r.correctAnswer).sort(), [false, true]);

  s.section('delete');
  await s.call('DELETE', `${PATH}/${b.id}`);
  await s.call('DELETE', `${PATH}/${b.id}`, undefined, 404);
  s.check('gone from the list', await names('sortBy=question&isActive=false&limit=1'), ['alpha 2?']);
}

/** No token, a trainer's token (wrong audience: 401), and an admin whose role has no catalog access. */
export async function assertAccess(s, db, adminUserId, login) {
  s.section('who may reach the admin routes');
  const id = crypto.randomUUID();
  const body = { question: 'Q?', correctAnswer: true, isActive: false };
  const routes = [['GET', PATH], ['GET', `${PATH}/export?format=csv`], ['POST', PATH, body], ['POST', `${PATH}/import`, {}], ['PUT', `${PATH}/${id}`, body], ['DELETE', `${PATH}/${id}`]];
  for (const [method, path, sent] of routes) {
    await s.noToken(method, path, sent);
    await s.call(method, path, sent, 401, 'instructor');
  }

  const role = await db.role.findFirstOrThrow({
    where: { rolePermissions: { none: { permission: { module: 'catalog' } } }, slug: { not: 'super-admin' } },
  });
  await db.adminUser.update({ where: { id: adminUserId }, data: { roleId: role.id } });
  s.setToken('admin', await login());
  for (const [method, path, sent] of routes) await s.call(method, path, sent, 403);
}
