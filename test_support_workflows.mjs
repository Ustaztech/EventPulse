import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const source = await readFile(new URL('./server/support-workflows.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText
const { handleSupportWorkflowRequest } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
const id = '12345678-1234-1234-1234-123456789abc'

function makeClient() {
  const calls = []
  const row = { id, reference_code: 'TICK-123', name: 'Ada', email: 'ada@example.org', subject: 'Help', message: 'Hello', status: 'OPEN', created_at: '2026-01-01' }
  return {
    calls,
    from(table) {
      calls.push({ table })
      const call = calls.at(-1)
      const query = {
        insert(value) { call.insert = value; return Promise.resolve({ error: null }) },
        update(value) { call.update = value; return query },
        eq(column, value) { call.filter = { column, value }; return query },
        select() { return query },
        order() { return query },
        limit() { return Promise.resolve({ data: [row], error: null }) },
        maybeSingle() { return Promise.resolve({ data: call.filter.value === id ? { id } : null, error: null }) },
      }
      return query
    },
  }
}

async function invoke({ pathname = '/api/support/tickets', method = 'GET', user = null, body = {}, client = makeClient(), allowed = true } = {}) {
  let response
  const handled = await handleSupportWorkflowRequest({ client, req: {}, res: {}, pathname, method, clientIp: '127.0.0.1',
    getAuthUser: async () => user, parseBody: async () => body, checkRateLimit: () => ({ allowed, retryAfterSeconds: 10 }),
    sendJson: (_res, status, data) => { response = { status, data } },
  })
  return { handled, response, client }
}
const admin = { id, role: 'ADMIN' }

test('public submission persists a validated ticket with a generated reference', async () => {
  const { response, client } = await invoke({ method: 'POST', body: { name: ' Ada ', email: 'ada@example.org', message: ' Help ' } })
  assert.equal(response.status, 201)
  assert.match(response.data.referenceCode, /^TICK-[A-F0-9]{16}$/)
  assert.deepEqual(client.calls[0].insert, { reference_code: response.data.referenceCode, user_id: null, name: 'Ada', email: 'ada@example.org', subject: 'General Support Inquiry', message: 'Help' })
})

test('invalid and rate-limited submissions never reach the database', async () => {
  for (const options of [{ body: { name: ' ', email: 'invalid', message: 'x' } }, { allowed: false }]) {
    const { response, client } = await invoke({ method: 'POST', ...options })
    assert.equal(response.status, options.allowed === false ? 429 : 400)
    assert.equal(client.calls.length, 0)
  }
})

test('only administrators can list or update tickets', async () => {
  for (const user of [null, { id, role: 'STUDENT' }, { id, role: 'ORGANIZER' }]) {
    for (const [method, pathname] of [['GET', '/api/support/tickets'], ['PUT', `/api/support/tickets/${id}`]]) {
      const { response, client } = await invoke({ method, pathname, user })
      assert.equal(response.status, 403)
      assert.equal(client.calls.length, 0)
    }
  }
})

test('administrator listing returns camelCase fields expected by the dashboard', async () => {
  const { response } = await invoke({ user: admin })
  assert.equal(response.status, 200)
  assert.equal(response.data.tickets[0].referenceCode, 'TICK-123')
  assert.equal(response.data.tickets[0].createdAt, '2026-01-01')
})

test('resolution tracks the administrator and reopening clears resolution', async () => {
  for (const status of ['RESOLVED', 'OPEN']) {
    const { response, client } = await invoke({ method: 'PUT', pathname: `/api/support/tickets/${id}`, user: admin, body: { status } })
    assert.equal(response.status, 200)
    assert.equal(client.calls[0].update.resolved_by, status === 'RESOLVED' ? id : null)
    assert.equal(Boolean(client.calls[0].update.resolved_at), status === 'RESOLVED')
  }
})

test('invalid and missing ticket updates fail', async () => {
  const invalid = await invoke({ method: 'PUT', pathname: `/api/support/tickets/${id}`, user: admin, body: { status: 'INVALID' } })
  assert.equal(invalid.response.status, 400)
  assert.equal(invalid.client.calls.length, 0)
  const missing = await invoke({ method: 'PUT', pathname: '/api/support/tickets/00000000-0000-0000-0000-000000000000', user: admin, body: { status: 'OPEN' } })
  assert.equal(missing.response.status, 404)
})

test('unavailable service fails closed and unrelated paths pass through', async () => {
  assert.equal((await invoke({ client: null })).response.status, 503)
  assert.equal((await invoke({ pathname: '/api/events' })).handled, false)
})
