import type { IncomingMessage, ServerResponse } from 'http'
import type { SupabaseClient } from '@supabase/supabase-js'

type AuthUser = {
  id: string
  email: string
  name: string
  role: string
  emailVerified: boolean
  createdAt: string
}

type Dependencies = {
  client: SupabaseClient | null
  req: IncomingMessage
  res: ServerResponse
  pathname: string
  method: string
  getAuthUser: (req: IncomingMessage) => Promise<AuthUser | null>
  parseBody: (req: IncomingMessage) => Promise<any>
  sendJson: (res: ServerResponse, status: number, data: any) => void
}

const preferenceFields = {
  emailAnnouncements: 'email_announcements',
  reminder24h: 'reminder_24h',
  reminder1h: 'reminder_1h',
  eventStartingNow: 'event_starting_now',
  eventChanges: 'event_changes',
} as const

export async function handleAccountWorkflowRequest({ client, req, res, pathname, method, getAuthUser, parseBody, sendJson }: Dependencies): Promise<boolean> {
  const me = pathname === '/api/auth/me' && method === 'GET'
  const profileUpdate = pathname === '/api/auth/profile' && method === 'PUT'
  const notifications = pathname === '/api/notifications' && method === 'GET'
  const markRead = pathname === '/api/notifications/mark-read' && method === 'POST'
  const preferences = pathname === '/api/notifications/preferences' && (method === 'GET' || method === 'PUT')
  if (!me && !profileUpdate && !notifications && !markRead && !preferences) return false
  if (!client) return sendJson(res, 503, { error: 'Account data service is unavailable.' }), true

  try {
    const user = await getAuthUser(req)
    if (!user) return sendJson(res, 401, { error: 'Unauthorized session.' }), true

    if (me || profileUpdate) {
      if (profileUpdate) {
        const body = await parseBody(req)
        const updates: Record<string, string | null> = {}
        const fields = { name: 'display_name', phone: 'phone', faculty: 'faculty', department: 'department' } as const
        for (const [input, column] of Object.entries(fields)) {
          if (body[input] === undefined) continue
          if (typeof body[input] !== 'string' || body[input].length > 255 || (input === 'name' && !body[input].trim())) {
            return sendJson(res, 400, { error: `Invalid ${input}.` }), true
          }
          updates[column] = body[input].trim() || null
        }
        if (Object.keys(updates).length > 0) {
          updates.updated_at = new Date().toISOString()
          const { error } = await client.from('profiles').update(updates).eq('id', user.id)
          if (error) throw error
        }
      }
      const { data, error } = await client.from('profiles').select('display_name, role, user_type, faculty, department, phone, created_at').eq('id', user.id).maybeSingle()
      if (error) throw error
      if (!data) return sendJson(res, 404, { error: 'User profile not found.' }), true
      return sendJson(res, 200, { ...(profileUpdate ? { success: true } : {}), user: {
        id: user.id, name: data.display_name || user.name, email: user.email, role: data.role,
        userType: data.user_type, faculty: data.faculty, department: data.department, phone: data.phone,
        emailVerified: user.emailVerified, createdAt: data.created_at || user.createdAt,
      } }), true
    }

    if (notifications) {
      const { data, error } = await client.from('in_app_notifications').select('*').eq('user_id', user.id).order('created_at', { ascending: false })
      if (error) throw error
      return sendJson(res, 200, { notifications: data || [] }), true
    }

    if (markRead) {
      const body = await parseBody(req)
      if (body.all !== true && (typeof body.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.id))) {
        return sendJson(res, 400, { error: 'A notification ID or all=true is required.' }), true
      }
      let request = client.from('in_app_notifications').update({ is_read: true }).eq('user_id', user.id)
      if (body.all !== true) request = request.eq('id', body.id)
      const { error } = await request
      if (error) throw error
      return sendJson(res, 200, { success: true }), true
    }

    if (preferences) {
      const { error: createError } = await client.from('notification_preferences').upsert({ user_id: user.id }, { onConflict: 'user_id', ignoreDuplicates: true })
      if (createError) throw createError
      if (method === 'PUT') {
        const body = await parseBody(req)
        const updates: Record<string, boolean | string> = {}
        for (const [input, column] of Object.entries(preferenceFields)) {
          if (body[input] === undefined) continue
          if (typeof body[input] !== 'boolean') return sendJson(res, 400, { error: `Invalid ${input} preference.` }), true
          updates[column] = body[input]
        }
        if (Object.keys(updates).length > 0) {
          updates.updated_at = new Date().toISOString()
          const { error } = await client.from('notification_preferences').update(updates).eq('user_id', user.id)
          if (error) throw error
        }
      }
      const { data, error } = await client.from('notification_preferences').select('*').eq('user_id', user.id).single()
      if (error) throw error
      return sendJson(res, 200, { ...(method === 'PUT' ? { success: true } : {}), preferences: data }), true
    }
  } catch (error: any) {
    console.error('[EventPulse] Account workflow failed:', error?.message || 'Unknown error')
    return sendJson(res, 500, { error: 'Unable to complete this request right now.' }), true
  }
  return false
}
