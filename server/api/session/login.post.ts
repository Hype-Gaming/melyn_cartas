import { jwtPayload, sessionExpiry, velvetFetch, type VelvetProfile, type VelvetTokens } from '../../utils/velvet'
import { DEFAULT_BRAND, getBrand } from '../../../shared/brands'
import { setSession, type UserSession } from '../../utils/session'

// Login do jogador com a conta da Velvet (e-mail e senha), direto na API nova.
// Os tokens ficam no cookie assinado do servidor; a resposta não devolve token.

interface LoginBody {
  email?: string
  password?: string
  // O front aceita os dois formatos de nome (camelCase da versão de outubro).
  brand_slug?: string
  brandSlug?: string
  base_domain?: string
  baseDomain?: string
}

interface PlayerIdentity {
  id?: string | number
  _id?: string | number
  user_id?: string | number
  userId?: string | number
  player_id?: string | number
  playerId?: string | number
  userInfo?: PlayerIdentity
  user_info?: PlayerIdentity
}

function resolvePlayerId(user?: PlayerIdentity): string | null {
  const candidates = [
    user?.id,
    user?.user_id,
    user?.userId,
    user?.player_id,
    user?.playerId,
    user?.userInfo?.id,
    user?.userInfo?._id,
    user?.user_info?.id,
    user?.user_info?._id,
    user?._id,
  ]

  for (const candidate of candidates) {
    const value = String(candidate ?? '').trim()
    if (value) return value
  }
  return null
}

const optionalString = (value: unknown) => value == null || typeof value === 'string'

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'no-store')
  const body = await readBody<LoginBody>(event)
  const rawBrand = body?.brand_slug ?? body?.brandSlug
  const rawDomain = body?.base_domain ?? body?.baseDomain
  if (typeof body?.email !== 'string' || typeof body.password !== 'string'
    || !optionalString(rawBrand) || !optionalString(rawDomain)) {
    throw createError({ statusCode: 400, statusMessage: 'Dados de login inválidos.' })
  }
  const email = body.email.trim()
  const password = body.password
  const requestedBrand = rawBrand?.trim() || DEFAULT_BRAND.slug
  const brand = getBrand(requestedBrand)

  if (!email || !password) {
    throw createError({ statusCode: 400, statusMessage: 'E-mail/CPF e senha são obrigatórios.' })
  }
  if (brand.slug !== requestedBrand || (rawDomain?.trim() && rawDomain.trim() !== brand.baseDomain)) {
    throw createError({ statusCode: 400, statusMessage: 'Marca inválida.' })
  }

  let tokens: VelvetTokens
  try {
    tokens = await velvetFetch<VelvetTokens>('/auth/login', {
      method: 'POST', body: { email, password },
    })
  } catch (e: any) {
    const upstreamStatus = e?.response?.status || e?.statusCode || 500
    const code = e?.data?.error
    const logCode = typeof code === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(code) ? code : '-'
    console.warn(`[login] recusado pela casa status=${upstreamStatus} code=${logCode}`)
    const invalidCredentials = code !== 'partner_not_found' && [400, 401].includes(upstreamStatus)
    const providerUnavailable = code === 'partner_not_found' || [428, 451].includes(upstreamStatus) || upstreamStatus >= 500
    const status = invalidCredentials
      ? 401
      : providerUnavailable
        ? 503
        : (upstreamStatus === 403 || upstreamStatus === 429 ? upstreamStatus : 502)

    // Preserva o tempo de espera do provedor para que o cliente não dispare
    // novas tentativas quando receber rate limit.
    const retryAfterHeader = e?.response?.headers?.get?.('retry-after') ?? e?.data?.retryAfter
    const retryAfterValue = Number(retryAfterHeader || e?.data?.retry_after)
    const retryAfter = Number.isFinite(retryAfterValue) && retryAfterValue > 0
      ? Math.min(Math.ceil(retryAfterValue), 15 * 60)
      : undefined

    if (status === 429 && retryAfter) {
      setHeader(event, 'Retry-After', String(retryAfter))
    }

    throw createError({
      statusCode: status,
      statusMessage: invalidCredentials ? 'E-mail/CPF ou senha incorretos' : 'Falha no login',
      data: invalidCredentials ? { invalidCredentials: true }
        : providerUnavailable ? { code: 'AUTH_PROVIDER_UNAVAILABLE', retryAfter: 120 }
        : { code: logCode === '-' ? undefined : logCode, retryAfter },
    })
  }

  const accessToken = tokens?.accessToken
  if (!accessToken) throw createError({ statusCode: 502, statusMessage: 'Login sem token de sessao' })

  const profile = await velvetFetch<VelvetProfile & PlayerIdentity>('/user/profile', { token: accessToken }).catch(() => null)
  const claims = jwtPayload(accessToken)
  const playerId = resolvePlayerId(profile ?? undefined)
    || resolvePlayerId({ id: claims.sub }) || resolvePlayerId({ id: claims.id, user_id: claims.user_id })

  const session: UserSession = {
    accessToken,
    refreshToken: tokens.refreshToken,
    user: {
      id: playerId ?? '',
      email: (profile?.email || email).trim().toLowerCase(),
      name: profile?.name || '',
    },
    brandSlug: brand.slug,
    baseDomain: brand.baseDomain,
    expiresAt: sessionExpiry(tokens),
  }
  setSession(event, session)
  return {
    success: true,
    authenticated: true,
    user: { ...session.user, phone: typeof profile?.phone === 'string' ? profile.phone : '' },
    brandSlug: brand.slug,
    baseDomain: brand.baseDomain,
  }
})
