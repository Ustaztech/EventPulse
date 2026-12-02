import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const source = await readFile(new URL('./server/admin-workflows.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText
const { handleAdminWorkflowRequest } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

function makeClient() {
  const calls = []
  const rows = {
    profiles: [{ id: '1', display_name: 'Admin', role: 'SUPER_ADMIN', user_type: 'STAFF', created_at: '2026-01-01' }],
    audit_logs: [{ id: 'log-1', action: 'SIGN_IN' }],
    email_outbox: [{ id: 'mail-1', status: 'FAILED' }],
  }
  return {
    calls,
    from(table) {
      calls.push(table)
      const query = {
        select() { return query },
        order() { return query },
        limit() { return Promise.resolve({ data: rows[table], error: null }) },
        range() { return Promise.resolve({ data: rows[table], error: null }) },
      }
      return query
    },
    auth: { admin: { listUsers: async () => ({ data: { users: [{ id: '1', email: 'admin@example.org', email_confirmed_at: '2026-01-01' }] }, error: null }) } },
  }
}

async function invoke(pathname, method = 'GET', role = 'ADMIN', client = makeClient()) {
  let response
  const handled = await handleAdminWorkflowRequest({
    client, req: {}, res: {}, pathname, method,
    getAuthUser: async () => role ? { id: '1', role } : null,
    sendJson: (_res, status, data) => { response = { status, data } },
  })
  return { handled, response, client }
}

test('admin lists read the Supabase audit log and outbox', async () => {
  for (const [path, table, key] of [['/api/admin/audit-logs', 'audit_logs', 'logs'], ['/api/admin/outbox', 'email_outbox', 'outbox']]) {
    const { response, client } = await invoke(path)
    assert.equal(response.status, 200)
    assert.equal(response.data[key].length, 1)
    assert.deepEqual(client.calls, [table])
  }
})

test('administrator user list combines protected roles with auth email verification', async () => {
  const { response } = await invoke('/api/admin/users')
  assert.equal(response.status, 200)
  assert.equal(response.data.users[0].role, 'SUPER_ADMIN')
  assert.equal(response.data.users[0].email, 'admin@example.org')
  assert.equal(response.data.users[0].email_verified, true)
})

test('private admin reads deny non-admin users without querying data', async () => {
  for (const role of [null, 'STUDENT', 'ORGANIZER']) {
    const { response, client } = await invoke('/api/admin/outbox', 'GET', role)
    assert.equal(response.status, 403)
    assert.deepEqual(client.calls, [])
  }
})

test('legacy role changes and retries fail closed', async () => {
  for (const [path, method] of [['/api/admin/users/123/role', 'PUT'], ['/api/admin/outbox/123/retry', 'POST']]) {
    const { response, client } = await invoke(path, method)
    assert.equal(response.status, 503)
    assert.deepEqual(client.calls, [])
  }
})

test('unrelated routes pass through', async () => {
  const { handled } = await invoke('/api/events')
  assert.equal(handled, false)
})
