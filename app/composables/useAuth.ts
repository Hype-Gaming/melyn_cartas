// Composable de Autenticação - Mr Cartas
// Integração com a Velvet pelo servidor do aplicativo.
//
// A sessão vive num cookie httpOnly assinado pelo servidor (mrc_session): o token
// da casa viaja dentro dele, mas o JS da página não consegue lê-lo. Toda chamada
// autenticada passa por /api/routes/* e quem decide se há sessão é o servidor.

import { DEFAULT_BRAND, getBrand } from '../../shared/brands'

// Chaves de versões antigas que guardavam o token no navegador.
const LEGACY_STORAGE_KEYS = ['melyn_velvet_auth', 'irmandade_auth']

// Tipos
export interface Wallet {
  credit: number
  balance: number
  bonus: number
  locked: number
  currency: string
}

export interface User {
  id: string
  name: string
  email: string
  phone?: string
  wallet?: Wallet
  kyc_validated_at?: string | null
}

export interface AuthState {
  user: User | null
  isAuthenticated: boolean
  sessionChecked: boolean
  balance: number
  profileLoading: boolean
  needsKyc: boolean
  kycChecked: boolean
  // Marca (brand) com que o usuário autenticou
  brandSlug: string
  baseDomain: string
  userCollection: string
}

// Estado global reativo
const authState = reactive<AuthState>({
  user: null,
  isAuthenticated: false,
  sessionChecked: false,
  balance: 0,
  profileLoading: false,
  needsKyc: false,
  kycChecked: false,
  brandSlug: DEFAULT_BRAND.slug,
  baseDomain: DEFAULT_BRAND.baseDomain,
  userCollection: DEFAULT_BRAND.userCollection
})

let sessionPromise: Promise<void> | null = null

const clearLegacyStorage = () => {
  if (!import.meta.client) return
  try {
    for (const key of LEGACY_STORAGE_KEYS) localStorage.removeItem(key)
  } catch {
    // Armazenamento indisponível (modo privado etc.): nada a limpar.
  }
}

export const useAuth = () => {
  const loading = ref(false)
  const error = ref<string | null>(null)

  const applyBrand = (slug?: string | null) => {
    const brand = getBrand(slug)
    authState.brandSlug = brand.slug
    authState.baseDomain = brand.baseDomain
    authState.userCollection = brand.userCollection
  }

  // Limpar autenticação (só o estado da tela; o cookie é do servidor)
  const clearAuth = () => {
    authState.user = null
    authState.isAuthenticated = false
    authState.balance = 0
    authState.profileLoading = false
    authState.needsKyc = false
    authState.kycChecked = false
    applyBrand(DEFAULT_BRAND.slug)
    clearLegacyStorage()
  }

  const setKycRequired = (value = true) => {
    authState.needsKyc = value
    authState.kycChecked = true
  }

  /**
   * Lê a sessão do cookie. Substitui o antigo carregamento do localStorage.
   */
  const refreshSession = async (): Promise<void> => {
    if (sessionPromise) return sessionPromise
    sessionPromise = (async () => {
      clearLegacyStorage()
      try {
        const res = await $fetch<{
          authenticated: boolean
          user: User | null
          brandSlug: string | null
        }>('/api/session', { credentials: 'include' })

        authState.isAuthenticated = !!res.authenticated
        authState.user = res.authenticated ? res.user : null
        applyBrand(res.brandSlug)
        if (!res.authenticated) authState.balance = 0
      } catch {
        clearAuth()
      } finally {
        authState.sessionChecked = true
      }
    })()
    try {
      await sessionPromise
    } finally {
      sessionPromise = null
    }
  }

  // Perfil + saldo pela nossa rota (o servidor fala com a Velvet).
  const fetchUserProfile = async (): Promise<void> => {
    if (!authState.isAuthenticated) return

    authState.profileLoading = true
    try {
      const response = await $fetch<User & { wallet: Wallet; kyc_known?: boolean }>(
        '/api/routes/user',
        { credentials: 'include' }
      )

      authState.user = { ...authState.user, ...response } as User
      authState.balance = (response.wallet?.credit || 0) / 100

      // Só bloqueia por KYC se a casa realmente informar o campo. A Velvet
      // não expõe KYC hoje: sem isto, needsKyc ficaria true para todo mundo.
      authState.needsKyc = response.kyc_known === true && !response.kyc_validated_at
      authState.kycChecked = true
    } catch (err: any) {
      if (err?.statusCode === 401 || err?.response?.status === 401) {
        clearAuth()
        await navigateTo('/auth/login?reason=session_expired')
        return
      }
      console.error('Erro ao buscar perfil do usuário:', err)
    } finally {
      authState.profileLoading = false
    }
  }

  // Login com email ou CPF
  const login = async (credentials: {
    email?: string
    cpf?: string
    password: string
  }, captchaToken = ''): Promise<{ success: boolean; message?: string }> => {
    loading.value = true
    error.value = null

    // A Velvet usa o campo "email" como login único: aceita e-mail OU CPF.
    const identifier = credentials.email
      || credentials.cpf?.replace(/\D/g, '')
      || ''

    try {
      const res = await $fetch<{ user: User; brandSlug: string }>('/api/session/login', {
        method: 'POST',
        credentials: 'include',
        body: {
          email: identifier,
          password: credentials.password,
          brandSlug: DEFAULT_BRAND.slug,
          baseDomain: DEFAULT_BRAND.baseDomain,
          captchaToken
        }
      })

      clearLegacyStorage()
      authState.user = res.user
      authState.isAuthenticated = true
      authState.sessionChecked = true
      applyBrand(res.brandSlug)

      // Buscar perfil completo do usuário (incluindo saldo)
      await fetchUserProfile()

      try {
        await $fetch('/api/activity/login', {
          method: 'POST',
          body: {
            email: authState.user?.email,
            phone: authState.user?.phone,
            name: authState.user?.name,
            playerId: authState.user?.id,
            brandSlug: authState.brandSlug,
            balance: authState.balance
          }
        })
      } catch {
        // Analytics must never invalidate an authenticated session.
      }

      return { success: true }
    } catch (err: any) {
      const status = err?.statusCode || err?.response?.status
      let message = 'Erro ao fazer login. Tente novamente.'
      if (err?.data?.invalidCredentials || err?.data?.data?.invalidCredentials || status === 401) {
        message = 'E-mail/CPF ou senha incorretos.'
      } else if (status === 429) {
        message = 'Muitas tentativas. Aguarde um momento.'
      } else if (status === 503) {
        message = 'Login indisponível no momento. Tente novamente em alguns minutos.'
      } else if (status >= 500) {
        message = 'O serviço de autenticação está indisponível. Aguarde dois minutos e tente novamente.'
      }
      error.value = message
      return { success: false, message }
    } finally {
      loading.value = false
    }
  }

  // Logout
  const logout = async (destination = '/auth/login') => {
    loading.value = true
    try {
      await $fetch('/api/session', { method: 'DELETE', credentials: 'include' })
    } catch (err) {
      console.error('Erro no logout:', err)
    } finally {
      clearAuth()
      loading.value = false
      await navigateTo(destination)
    }
  }

  // Formatar balance para exibição
  const formattedBalance = computed(() => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(authState.balance)
  })

  return {
    // Estado
    user: computed(() => authState.user),
    isAuthenticated: computed(() => authState.isAuthenticated),
    sessionChecked: computed(() => authState.sessionChecked),
    balance: computed(() => authState.balance),
    profileLoading: computed(() => authState.profileLoading),
    needsKyc: computed(() => authState.needsKyc),
    kycChecked: computed(() => authState.kycChecked),
    // Marca (brand) ativa do usuário logado
    brandSlug: computed(() => authState.brandSlug),
    baseDomain: computed(() => authState.baseDomain),
    brandName: computed(() => getBrand(authState.brandSlug).name),
    affiliateUrl: computed(() => getBrand(authState.brandSlug).affiliateUrl),
    formattedBalance,
    loading: readonly(loading),
    error: readonly(error),

    // Métodos
    login,
    logout,
    refreshSession,
    clearAuth,
    setKycRequired,
    fetchUserProfile
  }
}
