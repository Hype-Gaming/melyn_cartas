import { requireSession } from '../../utils/session'
import { velvetUserFetch, velvetWallet, type VelvetProfile } from '../../utils/velvet'

let loggedKeys = false

/**
 * Perfil + saldo do jogador na Velvet. Devolve um objeto só, no formato que o
 * front já lê (wallet em centavos).
 */
export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'no-store')
  const session = requireSession(event)
  const currency = 'BRL'
  const [profile, balance] = await Promise.all([
    velvetUserFetch<VelvetProfile>(event, session, '/user/profile'),
    velvetUserFetch<Record<string, unknown>>(event, session, '/bonus/balance'),
  ])

  if (!loggedKeys) {
    loggedKeys = true
    // Só os nomes dos campos (sem valores), para conferir o campo do saldo.
    console.info('[velvet] chaves do saldo ' + JSON.stringify({
      profile: Object.keys(profile ?? {}), balance: Object.keys(balance ?? {}),
    }))
  }

  const wallet = velvetWallet(profile ?? {}, balance ?? {}, currency)
  return {
    id: profile?.id ?? session.user.id,
    phone: typeof profile?.phone === 'string' ? profile.phone : '',
    // A Velvet não expõe KYC: o campo vem null e o cliente não bloqueia nada;
    // quem barra de fato é o start-game (403 KYC_REQUIRED).
    kyc_known: false,
    kyc_validated_at: null,
    email: profile?.email ?? session.user.email,
    name: profile?.name ?? session.user.name,
    wallet: {
      credit: wallet.balance ?? 0,
      balance: wallet.balance ?? 0,
      bonus: wallet.bonus ?? 0,
      locked: wallet.locked ?? 0,
      currency,
    },
  }
})
