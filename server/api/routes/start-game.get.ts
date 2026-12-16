import { requireSession } from '../../utils/session'
import { velvetUserFetch } from '../../utils/velvet'

export default defineEventHandler(async (event) => {
  const session = requireSession(event)
  const query = getQuery(event)
  const gameSlug = typeof query.slug === 'string' ? query.slug.trim() : ''
  if (!gameSlug) {
    throw createError({ statusCode: 400, statusMessage: 'Requisição inválida', data: { code: 'GAME_SLUG_INVALID' } })
  }

  // O catálogo (gameRoutes.ts) guarda provedor e jogo juntos no startGameSlug
  // ("evolution/bac-bo").
  const slash = gameSlug.indexOf('/')
  if (slash <= 0 || slash !== gameSlug.lastIndexOf('/') || slash === gameSlug.length - 1) {
    throw createError({
      statusCode: 400,
      statusMessage: 'gameSlug deve ser "provider/jogo".',
      data: { code: 'GAME_SLUG_INVALID' },
    })
  }
  const provider = gameSlug.slice(0, slash)
  const gameCode = gameSlug.slice(slash + 1)

  try {
    const launch = await velvetUserFetch<{ url?: string }>(event, session, '/game/init', {
      method: 'POST', body: { slug: gameCode, provider: provider.toLowerCase() },
    })
    if (!launch?.url) throw createError({ statusCode: 502 })
    return { success: true, launchUrl: launch.url, game_url: launch.url }
  } catch (error: any) {
    const status = error?.statusCode || 502
    const code = error?.data?.error
    const isKyc = code === 'kyc_required'
    // Sem e-mail nem dados do jogador no log.
    console.error('[start-game] recusado ' + JSON.stringify({
      gameSlug: /^[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(gameSlug) ? gameSlug : '-',
      status, error: typeof code === 'string' && /^[a-z0-9_-]{1,64}$/i.test(code) ? code : '-',
      reason: isKyc ? 'KYC_REQUIRED' : 'START_GAME_REJECTED',
    }))

    if (isKyc) {
      throw createError({
        statusCode: 403,
        statusMessage: 'Verificação necessária',
        data: { code: 'KYC_REQUIRED' },
      })
    }

    throw createError({
      statusCode: status >= 400 && status < 500 ? status : 502,
      statusMessage: status === 401 ? 'Sessão expirada' : 'Jogo recusado',
      data: { code: status === 401 ? 'SESSION_EXPIRED' : 'START_GAME_REJECTED' },
    })
  }
})
