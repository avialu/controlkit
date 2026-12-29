// End-to-end tests of the API against a real Postgres database.
// They need TEST_DATABASE_URL, a database that may be filled with test data.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('Set TEST_DATABASE_URL to an empty Postgres database, for example controlkit_test.');
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const { pool } = require('../src/db/pool');
const { buildApp } = require('../src/app');

let server;
let base;

async function call(method, url, { body, headers } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

/** A project with its automatic production key, one flag and one int value. */
async function newProject() {
  const project = (await call('POST', '/portal/projects', { body: { name: 'Test', userName: 'tester' } })).body;
  const [key] = (await call('GET', `/portal/projects/${project.id}/api-keys`)).body;
  const flag = (await call('POST', '/portal/flags', {
    body: { projectId: project.id, name: 'dark_mode', enabled: false, environment: 'production' },
  })).body;
  const value = (await call('POST', '/portal/config', {
    body: { projectId: project.id, key: 'max_items', value: 8, type: 'int', environment: 'production' },
  })).body;

  return {
    id: project.id,
    key: key.key,
    flag,
    value,
    sdk: async () => (await call('GET', '/sdk/config', { headers: { 'x-api-key': key.key } })).body,
    publish: async (note) => (await call('POST', '/portal/publish', {
      body: { projectId: project.id, environment: 'production', note, userName: 'tester' },
    })).body,
    pending: async () => (await call('GET', `/portal/draft-status?projectId=${project.id}&environment=production`)).body,
  };
}

test.before(async () => {
  const dir = path.join(__dirname, '..', 'migrations');
  for (const file of fs.readdirSync(dir).sort()) {
    await pool.query(fs.readFileSync(path.join(dir, file), 'utf8'));
  }
  server = buildApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;
});

test.after(async () => {
  server.closeAllConnections();
  server.close();
  await pool.end();
});

test('the SDK endpoint refuses missing, wrong and other-environment keys', async () => {
  const project = await newProject();
  const headers = { 'x-api-key': project.key };

  assert.equal((await call('GET', '/sdk/config')).status, 401);
  assert.equal((await call('GET', '/sdk/config', { headers: { 'x-api-key': 'ck_wrong' } })).status, 401);
  assert.equal((await call('GET', '/sdk/config?environment=staging', { headers })).status, 403);
  assert.equal((await call('GET', '/sdk/config?environment=production', { headers })).status, 200);
});

test('an edit stays a draft until it is published', async () => {
  const project = await newProject();
  const first = await project.publish('First release');

  await call('PUT', `/portal/flags/${project.flag.id}`, { body: { enabled: true } });
  assert.equal((await project.pending()).draftCount, 1);
  assert.deepEqual(await project.sdk(), {
    version: first.version,
    environment: 'production',
    features: { dark_mode: false },
    config: { max_items: 8 },
  });

  const second = await project.publish('Dark mode on');
  assert.equal(second.version, first.version + 1);
  assert.equal((await project.pending()).draftCount, 0);
  assert.equal((await project.sdk()).features.dark_mode, true);
});

test('changing a flag and changing it back leaves nothing to publish', async () => {
  const project = await newProject();
  await project.publish('First release');

  await call('PUT', `/portal/flags/${project.flag.id}`, { body: { enabled: true } });
  await call('PUT', `/portal/flags/${project.flag.id}`, { body: { enabled: false } });
  assert.equal((await project.pending()).draftCount, 0);
});

test('publishing needs a release note', async () => {
  const project = await newProject();
  const res = await call('POST', '/portal/publish', {
    body: { projectId: project.id, environment: 'production', note: '  ' },
  });
  assert.equal(res.status, 400);
});

test('rollback restores the old values as a new version', async () => {
  const project = await newProject();
  const first = await project.publish('Eight items');
  await call('PUT', `/portal/config/${project.value.id}`, { body: { value: 20, type: 'int' } });
  const second = await project.publish('Twenty items');
  assert.equal((await project.sdk()).config.max_items, 20);

  const res = await call('POST', '/portal/rollback', { body: { sourceVersionId: first.id } });
  assert.equal(res.status, 201);

  const served = await project.sdk();
  assert.equal(served.version, second.version + 1);
  assert.equal(served.config.max_items, 8);
});

test('promote copies a release to another environment and keeps value types', async () => {
  const project = await newProject();
  const release = await project.publish('Ready for staging');
  const staging = (await call('POST', `/portal/projects/${project.id}/api-keys`, {
    body: { environment: 'staging' },
  })).body;

  const res = await call('POST', '/portal/promote', {
    body: { sourceVersionId: release.id, targetEnvironment: 'staging' },
  });
  assert.equal(res.status, 201);

  const served = (await call('GET', '/sdk/config', { headers: { 'x-api-key': staging.key } })).body;
  assert.equal(served.environment, 'staging');
  assert.strictEqual(served.config.max_items, 8);
});

test('every change is written to the audit log with the user name', async () => {
  const project = await newProject();
  await call('PUT', `/portal/flags/${project.flag.id}`, { body: { enabled: true, userName: 'tester' } });
  await project.publish('Dark mode on');

  const log = (await call('GET', `/portal/audit-logs?projectId=${project.id}`)).body;
  const update = log.find((row) => row.entity_type === 'flag' && row.action === 'update');
  assert.equal(update.user_name, 'tester');
  assert.equal(update.old_value.enabled, false);
  assert.equal(update.new_value.enabled, true);
  assert.ok(log.some((row) => row.action === 'publish'));
});
