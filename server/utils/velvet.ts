import type { H3Event } from 'h3'

// A chave do aplicativo permanece no servidor; o Bearer identifica o jogador.
export function velvetHeaders(event: H3Event): Record<string, string> {
  const authorization = getHeader(event, 'authorization')
  if (!authorization?.startsWith('Bearer ') || !authorization.slice(7).trim()) {
    throw createError({ statusCode: 401, statusMessage: 'Não autenticado' })
  }
  const config = useRuntimeConfig()
  if (!config.velvetApiKey) {
    throw createError({ statusCode: 503, statusMessage: 'Serviço de autenticação não configurado' })
  }
  return { Authorization: authorization, 'x-api-key': String(config.velvetApiKey) }
}
