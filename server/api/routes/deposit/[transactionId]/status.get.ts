import { requireSession } from '../../../../utils/session'
import { pixStatus, velvetUserFetch } from '../../../../utils/velvet'

// Situação de um PIX gerado: pending | completed | failed (o front consulta
// a cada poucos segundos enquanto o modal de depósito está aberto).
export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'no-store')
  const session = requireSession(event)
  const id = getRouterParam(event, 'transactionId')
  if (!id || id === '.' || id === '..') {
    throw createError({ statusCode: 400, statusMessage: 'transactionId obrigatório' })
  }

  const result = await velvetUserFetch<string | { status?: string }>(
    event, session, '/balance/deposit/' + encodeURIComponent(id),
  ).catch((e) => {
    if (e.statusCode === 404) return null
    throw e
  })
  const raw = typeof result === 'string' ? result : result?.status ?? null
  return { success: true, status: pixStatus(raw), raw_status: raw }
})
