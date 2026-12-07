import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const source = await readFile(new URL('./server/bookmark-workflows.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText
const { handleBookmarkWorkflowRequest } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
const eventId = '11111111-1111-4111-8111-111111111111'

function makeClient(status = 'PUBLISHED') {
  const calls = []
  const client = {
    calls,
    from(table) {
      const filters = []
      const call = { table, filters }
      calls.push(call)
      const query = {
        select() { return query },
        delete() { call.operation = 'delete'; return query },
        eq(key, value) { filters.push([key, value]); return query },
        order: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({ data: { id: eventId, status }, error: null }),
        upsert: async (data, options) => { call.operation = 'upsert'; call.data = data; call.options = options; return { error: null } },
        then(resolve) { return Promise.resolve({ error: null }).then(resolve) },
      }
      return query
    },
  }
  return client
}

async function invoke(method, pathname, user = { id: 'user-a' }, client = makeClient()) {
  let response
  const handled = await handleBookmarkWorkflowRequest({ client, req: {}, res: {}, pathname, method, getAuthUser: async () => user, sendJson: (_res, status, data) => { response = { status, data } } })
  return { handled, response, client }
}

test('requires a verified user before touching bookmark data', async () => {
  for (const [method, path] of [['GET', '/api/bookmarks'], ['PUT', `/api/bookmarks/${eventId}`], ['DELETE', `/api/bookmarks/${eventId}`]]) {
    const { response, client } = await invoke(method, path, null)
    assert.equal(response.status, 401)
    assert.equal(client.calls.length, 0)
  }
})

test('scopes reads and deletes to the authenticated user', async () => {
  const list = await invoke('GET', '/api/bookmarks')
  assert.equal(list.response.status, 200)
  assert.deepEqual(list.client.calls[0].filters, [['user_id', 'user-a']])
  const remove = await invoke('DELETE', `/api/bookmarks/${eventId}`)
  assert.equal(remove.response.status, 200)
  assert.deepEqual(remove.client.calls[0].filters, [['user_id', 'user-a'], ['event_id', eventId]])
})

test('saves only published events and derives the owner server-side', async () => {
  const save = await invoke('PUT', `/api/bookmarks/${eventId}`)
  assert.equal(save.response.status, 200)
  assert.deepEqual(save.client.calls[1].data, { event_id: eventId, user_id: 'user-a' })
  assert.equal(save.client.calls[1].options.ignoreDuplicates, true)
  const draft = await invoke('PUT', `/api/bookmarks/${eventId}`, { id: 'user-a' }, makeClient('DRAFT'))
  assert.equal(draft.response.status, 404)
  assert.equal(draft.client.calls.length, 1)
  const invalid = await invoke('PUT', '/api/bookmarks/not-a-uuid')
  assert.equal(invalid.response.status, 400)
  assert.equal(invalid.client.calls.length, 0)
})
