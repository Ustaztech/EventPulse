import type { IncomingMessage, ServerResponse } from 'http'
import type { SupabaseClient } from '@supabase/supabase-js'

type Dependencies = {
  client: SupabaseClient | null
  req: IncomingMessage
  res: ServerResponse
  pathname: string
  method: string
  getAuthUser: (req: IncomingMessage) => Promise<{ id: string } | null>
  sendJson: (res: ServerResponse, statusCode: number, data: unknown) => void
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function handleBookmarkWorkflowRequest({ client, req, res, pathname, method, getAuthUser, sendJson }: Dependencies): Promise<boolean> {
  const list = pathname === '/api/bookmarks' && method === 'GET'
  const match = pathname.match(/^\/api\/bookmarks\/([^/]+)$/)
  const change = match && (method === 'PUT' || method === 'DELETE')
  if (!list && !change) return false
  if (!client) return sendJson(res, 503, { error: 'Saved events are unavailable.' }), true

  const user = await getAuthUser(req)
  if (!user) return sendJson(res, 401, { error: 'Please log in to save events.' }), true

  try {
    if (list) {
      const { data, error } = await client.from('bookmarks').select('id,event_id,user_id,created_at').eq('user_id', user.id).order('created_at', { ascending: false })
      if (error) throw error
      return sendJson(res, 200, { bookmarks: data || [] }), true
    }

    const eventId = match![1]
    if (!UUID_PATTERN.test(eventId)) return sendJson(res, 400, { error: 'Invalid event.' }), true
    if (method === 'DELETE') {
      const { error } = await client.from('bookmarks').delete().eq('user_id', user.id).eq('event_id', eventId)
      if (error) throw error
      return sendJson(res, 200, { saved: false }), true
    }

    const { data: event, error: eventError } = await client.from('events').select('id,status').eq('id', eventId).maybeSingle()
    if (eventError) throw eventError
    if (!event || event.status !== 'PUBLISHED') return sendJson(res, 404, { error: 'Event not found.' }), true
    const { error } = await client.from('bookmarks').upsert({ event_id: eventId, user_id: user.id }, { onConflict: 'event_id,user_id', ignoreDuplicates: true })
    if (error) throw error
    return sendJson(res, 200, { saved: true }), true
  } catch (error) {
    console.error('[EventPulse] Saved events request failed:', error)
    return sendJson(res, 500, { error: 'Could not update saved events. Please try again.' }), true
  }
}
