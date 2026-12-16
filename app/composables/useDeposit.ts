// Composable de Depósito - Mr Cartas
// Integração com a Velvet para depósitos PIX (o servidor do app fala com a casa;
// a sessão vai no cookie, sem token no navegador).

// Tipos
export interface DepositResponse {
  success: boolean
  transaction_id: string
  payment_link: string
  qr_code: string
  br_code: string
  value: number
  amount: number
  amount_cents: number
  user_id: string | number
}

export interface DepositState {
  isModalOpen: boolean
  step: 'amount' | 'payment' | 'processing' | 'success'
  amount: number
  depositData: DepositResponse | null
  loading: boolean
  error: string | null
}

// Estado global reativo
const depositState = reactive<DepositState>({
  isModalOpen: false,
  step: 'amount',
  amount: 0,
  depositData: null,
  loading: false,
  error: null
})

// O modal e os botões das páginas usam instâncias distintas do composable.
let generation = 0
let stopPolling: (() => void) | undefined

function resetTracking() {
  generation++
  stopPolling?.()
  depositState.loading = false
}

export const useDeposit = () => {
  const { user, isAuthenticated, fetchUserProfile, brandSlug } = useAuth()

  // Abrir modal
  const openModal = () => {
    resetTracking()
    depositState.isModalOpen = true
    depositState.step = 'amount'
    depositState.amount = 0
    depositState.depositData = null
    depositState.error = null
  }

  // Fechar modal
  const closeModal = () => {
    resetTracking()
    depositState.isModalOpen = false
    depositState.step = 'amount'
    depositState.amount = 0
    depositState.depositData = null
    depositState.error = null
  }

  // Consulta o status do PIX a cada 5 s, por até 10 minutos.
  const trackPayment = (id: string) => {
    const controller = new AbortController()
    const { signal } = controller
    const deadline = Date.now() + 600_000
    let checking = false

    const stop = () => {
      clearInterval(timer)
      clearTimeout(limit)
      controller.abort()
      stopPolling = undefined
    }

    const check = async () => {
      if (checking || signal.aborted || Date.now() >= deadline) return
      checking = true
      try {
        const { status } = await $fetch<{ status: 'pending' | 'completed' | 'failed' }>(
          `/api/routes/deposit/${encodeURIComponent(id)}/status`,
          { credentials: 'include', signal, retry: 0 },
        )
        if (signal.aborted) return
        if (status === 'completed') {
          stop()
          depositState.step = 'success'
          await fetchUserProfile()
        } else if (status === 'failed') {
          stop()
          depositState.depositData = null
          depositState.step = 'amount'
          depositState.error = 'O PIX expirou ou foi recusado. Gere um novo.'
        }
      } catch (err: any) {
        // Falhas temporárias serão consultadas novamente no próximo intervalo.
        if (!signal.aborted && (err?.statusCode === 401 || err?.response?.status === 401)) stop()
      } finally {
        checking = false
      }
    }

    const timer = setInterval(check, 5000)
    const limit = setTimeout(stop, 600_000)
    stopPolling = stop
  }

  // Criar depósito
  const createDeposit = async (amount: number): Promise<{ success: boolean; message?: string }> => {
    if (!isAuthenticated.value) {
      return { success: false, message: 'Usuário não autenticado' }
    }

    if (amount < 1) {
      return { success: false, message: 'Valor mínimo de depósito é R$ 1,00' }
    }

    if (depositState.loading) return { success: false }
    resetTracking()
    const request = generation
    depositState.loading = true
    depositState.error = null

    try {
      const response = await $fetch<DepositResponse>('/api/routes/deposit', {
        method: 'POST',
        credentials: 'include',
        body: {
          // A Velvet exige decimal com no máximo 2 casas.
          amount: amount.toFixed(2)
        }
      })

      if (request !== generation) return { success: false }
      if (response.success) {
        depositState.depositData = response
        depositState.amount = amount
        depositState.step = 'payment'
        trackPayment(response.transaction_id)

        // Mesmo padrão do Clube da BB: registra o PIX gerado no Mongo para o painel.
        // A falha analítica não invalida um PIX que a casa já criou com sucesso.
        void $fetch('/api/track/deposit', {
          method: 'POST',
          body: {
            email: user.value?.email,
            userId: user.value?.id,
            brandSlug: brandSlug.value,
            amount,
            transactionId: response.transaction_id
          }
        }).catch((err) => {
          console.warn('Falha ao registrar PIX no painel:', err)
        })

        return { success: true }
      } else {
        return { success: false, message: 'Erro ao gerar depósito' }
      }
    } catch (err: any) {
      if (request !== generation) return { success: false }

      let message = 'Erro ao processar depósito. Tente novamente.'
      const status = err?.statusCode || err?.response?.status

      if (status === 401) {
        message = 'Sua sessão expirou. Entre novamente para gerar o PIX.'
      } else if (err?.data?.message) {
        message = err.data.message
      } else if (err?.data?.statusMessage) {
        message = err.data.statusMessage
      } else if (err?.data?.detail?.message) {
        message = err.data.detail.message
      }

      depositState.error = message
      return { success: false, message }
    } finally {
      if (request === generation) depositState.loading = false
    }
  }

  // Copiar código PIX
  const copyPixCode = async (): Promise<boolean> => {
    if (!depositState.depositData?.br_code) return false

    try {
      await navigator.clipboard.writeText(depositState.depositData.br_code)
      return true
    } catch (err) {
      console.error('Erro ao copiar:', err)
      return false
    }
  }

  // Confirmar pagamento (atualiza saldo); a consulta automática continua.
  const confirmPayment = async () => {
    if (depositState.step !== 'payment') return
    depositState.step = 'processing'
    // Atualiza o perfil para pegar o novo saldo
    await fetchUserProfile()
  }

  // Formatar valor para exibição
  const formatAmount = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(value)
  }

  return {
    // Estado
    isModalOpen: computed(() => depositState.isModalOpen),
    step: computed(() => depositState.step),
    amount: computed(() => depositState.amount),
    depositData: computed(() => depositState.depositData),
    loading: computed(() => depositState.loading),
    error: computed(() => depositState.error),

    // Métodos
    openModal,
    closeModal,
    createDeposit,
    copyPixCode,
    confirmPayment,
    formatAmount
  }
}
