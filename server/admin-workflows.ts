import type { IncomingMessage, ServerResponse } from 'http'
import type { SupabaseClient } from '@supabase/supabase-js'

type AuthUser = { id: string; role: string }
type Dependencies = {
  client: SupabaseClient | null
  req: IncomingMessage
  res: ServerResponse
  pathname: string
  method: string
  getAuthUser: (req: IncomingMessage) => Promise<AuthUser | null>
  sendJson: (res: ServerResponse, status: number, data: any) => void
}

export async function handleAdminWorkflowRequest({ client, req, res, pathname, method, getAuthUser, sendJson }: Dependencies): Promise<boolean> {
  const users = pathname === '/api/admin/users' && method === 'GET'
  const logs = pathname === '/api/admin/audit-logs' && method === 'GET'
  const outbox = pathname === '/api/admin/outbox' && method === 'GET'
  const roleChange = /^\/api\/admin\/users\/[^/]+\/role$/.test(pathname) && method === 'PUT'
  const retry = /^\/api\/admin\/outbox\/[^/]+\/retry$/.test(pathname) && method === 'POST'
  if (!users && !logs && !outbox && !roleChange && !retry) return false
  if (!client) return sendJson(res, 503, { error: 'Administrator data service is unavailable.' }), true

  try {
    const user = await getAuthUser(req)
    if (!user || (user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN')) {
      return sendJson(res, 403, { error: 'Administrator access required.' }), true
    }

    // The SQLite operations do not affect Supabase; fail closed until their replacements are transactional.
    if (roleChange || retry) {
      return sendJson(res, 503, { error: roleChange
        ? 'Role changes are temporarily unavailable during the database migration.'
        : 'Email retries are temporarily unavailable during the database migration.' }), true
    }

    if (logs || outbox) {
      const table = logs ? 'audit_logs' : 'email_outbox'
      const { data, error } = await client.from(table).select('*').order('created_at', { ascending: false }).limit(500)
      if (error) throw error
      return sendJson(res, 200, logs ? { logs: data || [] } : { outbox: data || [] }), true
    }

    const profiles: any[] = []
    const authUsers: any[] = []
    const pageSize = 1000
    for (let page = 0; ; page++) {
      const { data, error } = await client.from('profiles')
        .select('id,display_name,role,user_type,faculty,department,phone,created_at')
        .order('id').range(page * pageSize, (page + 1) * pageSize - 1)
      if (error) throw error
      profiles.push(...(data || []))
      if (!data || data.length < pageSize) break
    }
    for (let page = 1; ; page++) {
      const { data, error } = await client.auth.admin.listUsers({ page, perPage: pageSize })
      if (error) throw error
      authUsers.push(...data.users)
      if (data.users.length < pageSize) break
    }
    const authById = new Map(authUsers.map(authUser => [authUser.id, authUser]))
    const result = profiles.map(profile => {
      const authUser = authById.get(profile.id)
      return {
        ...profile,
        name: profile.display_name || authUser?.email || 'User',
        email: authUser?.email || '',
        email_verified: Boolean(authUser?.email_confirmed_at),
      }
    })
    return sendJson(res, 200, { users: result }), true
  } catch (error: any) {
    console.error('[EventPulse] Admin workflow failed:', error?.message || 'Unknown error')
    return sendJson(res, 500, { error: 'Unable to load administrator data right now.' }), true
  }
}
