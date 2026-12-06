import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'http'
import type { SupabaseClient } from '@supabase/supabase-js'

type AuthUser = { id: string; role: string }
type Dependencies = {
  client: SupabaseClient | null
  req: IncomingMessage
  res: ServerResponse
  pathname: string
  method: string
  clientIp: string
  getAuthUser: (req: IncomingMessage) => Promise<AuthUser | null>
  parseBody: (req: IncomingMessage) => Promise<any>
  checkRateLimit: (key: string) => { allowed: boolean; retryAfterSeconds?: number }
  sendJson: (res: ServerResponse, status: number, data: any) => void
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function handleSupportWorkflowRequest({ client, req, res, pathname, method, clientIp, getAuthUser, parseBody, checkRateLimit, sendJson }: Dependencies): Promise<boolean> {
  const create = pathname === '/api/support/tickets' && method === 'POST'
  const list = pathname === '/api/support/tickets' && method === 'GET'
  const update = /^\/api\/support\/tickets\/[^/]+$/.test(pathname) && method === 'PUT'
  if (!create && !list && !update) return false
  if (!client) return sendJson(res, 503, { error: 'Support service is unavailable.' }), true

  try {
    if (create) {
      const rate = checkRateLimit(`support_${clientIp}`)
      if (!rate.allowed) return sendJson(res, 429, { error: `Too many requests. Please retry in ${rate.retryAfterSeconds} seconds.` }), true
      const body = await parseBody(req)
      const name = typeof body?.name === 'string' ? body.name.trim() : ''
      const email = typeof body?.email === 'string' ? body.email.trim() : ''
      const subject = typeof body?.subject === 'string' ? body.subject.trim() : ''
      const message = typeof body?.message === 'string' ? body.message.trim() : ''
      if (!name || name.length > 255 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || subject.length > 255 || !message || message.length > 10000) {
        return sendJson(res, 400, { error: 'Enter a valid name, email, subject, and message.' }), true
      }
      const user = await getAuthUser(req)
      const referenceCode = `TICK-${randomBytes(8).toString('hex').toUpperCase()}`
      const { error } = await client.from('support_tickets').insert({
        reference_code: referenceCode, user_id: user?.id || null, name, email,
        subject: subject || 'General Support Inquiry', message,
      })
      if (error) throw error
      return sendJson(res, 201, { success: true, referenceCode, message: `Your inquiry has been submitted. Reference: ${referenceCode}.` }), true
    }

    const user = await getAuthUser(req)
    if (!user || (user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN')) {
      return sendJson(res, 403, { error: 'Forbidden: Administrator access required.' }), true
    }
    if (list) {
      const { data, error } = await client.from('support_tickets')
        .select('id,reference_code,user_id,name,email,subject,message,status,admin_notes,resolved_at,resolved_by,created_at,updated_at')
        .order('created_at', { ascending: false }).limit(500)
      if (error) throw error
      const tickets = (data || []).map(ticket => ({
        id: ticket.id, referenceCode: ticket.reference_code, userId: ticket.user_id,
        name: ticket.name, email: ticket.email, subject: ticket.subject, message: ticket.message,
        status: ticket.status, adminNotes: ticket.admin_notes, resolvedAt: ticket.resolved_at,
        resolvedBy: ticket.resolved_by, createdAt: ticket.created_at, updatedAt: ticket.updated_at,
      }))
      return sendJson(res, 200, { tickets }), true
    }

    const ticketId = pathname.slice('/api/support/tickets/'.length)
    const body = await parseBody(req)
    if (!uuidPattern.test(ticketId) || !['OPEN', 'IN_PROGRESS', 'RESOLVED'].includes(body?.status) ||
        (body?.adminNotes !== undefined && (typeof body.adminNotes !== 'string' || body.adminNotes.length > 10000))) {
      return sendJson(res, 400, { error: 'Invalid ticket update.' }), true
    }
    const now = new Date().toISOString()
    const changes: Record<string, string | null> = {
      status: body.status, updated_at: now,
      resolved_at: body.status === 'RESOLVED' ? now : null,
      resolved_by: body.status === 'RESOLVED' ? user.id : null,
    }
    if (body.adminNotes !== undefined) changes.admin_notes = body.adminNotes.trim() || null
    const { data, error } = await client.from('support_tickets').update(changes).eq('id', ticketId).select('id').maybeSingle()
    if (error) throw error
    if (!data) return sendJson(res, 404, { error: 'Support ticket not found.' }), true
    return sendJson(res, 200, { success: true }), true
  } catch (error: any) {
    console.error('[EventPulse] Support workflow failed:', error?.message || 'Unknown error')
    return sendJson(res, 500, { error: 'Unable to complete this request right now.' }), true
  }
}
