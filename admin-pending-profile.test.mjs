import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { createAdminApi } from './admin-api.mjs';

test('pending list returns submitted and missing profile states without leaking profile details', async () => {
  const rows = [
    { username: 'waiting', profile_submitted_at: null },
    { username: 'complete', profile_submitted_at: '2026-12-01T00:00:00Z' }
  ];
  const reviewDb = { query: async sql => {
    assert.match(sql, /profile_submitted_at from linebot_private\.admin_accounts/);
    assert.doesNotMatch(sql, /phone|full_name|department/);
    return { rows };
  } };
  const handler = createAdminApi({ reviewDb, publicOrigin: 'http://127.0.0.1', authorize: async () => ({ id: 'admin', passwordVerified: true }) });
  const server = createServer(async (req, res) => { if (!await handler(req, res)) { res.writeHead(404); res.end(); } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/admin-api/pending`);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).accounts, rows);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
