interface VelvetLogin {
  user: Record<string, unknown>
  session?: { token: string; expiresIn?: number }
}

export default defineEventHandler(async (event) => {
  const body = await readBody<{ email?: string; password?: string }>(event)
  const email = body?.email?.trim()
  const password = body?.password
  if (!email || !password) {
    throw createError({ statusCode: 400, statusMessage: 'E-mail/CPF e senha são obrigatórios' })
  }
  const config = useRuntimeConfig()
  if (!config.velvetApiKey) {
    throw createError({ statusCode: 503, statusMessage: 'Serviço de autenticação não configurado' })
  }
  setHeader(event, 'Cache-Control', 'no-store')
  try {
    const response = await $fetch<VelvetLogin>(`${config.public.routesApiBase}/auth/login`, {
      method: 'POST',
      headers: { 'x-api-key': String(config.velvetApiKey) },
      body: { email, password }
    })
    if (!response.session?.token || !response.user) {
      throw createError({ statusCode: 502, statusMessage: 'Resposta de login inválida' })
    }
    return {
      user: response.user,
      access_token: response.session.token,
      token_type: 'Bearer',
      expires_in: response.session.expiresIn || 86400,
      cookie_key: null,
      brand_slug: 'esportiva',
      base_domain: 'bet.br'
    }
  } catch (error: any) {
    const status = Number(error?.response?.status || error?.statusCode || 502)
    const keyInvalid = error?.data?.error_code === 'PROXY_API_KEY_INVALID'
    throw createError({
      statusCode: keyInvalid || status >= 500 ? 503 : status,
      statusMessage: status === 401 && !keyInvalid ? 'E-mail/CPF ou senha incorretos' : 'Falha no login',
      data: { code: keyInvalid ? 'AUTH_PROVIDER_UNAVAILABLE' : error?.data?.error_code }
    })
  }
})
