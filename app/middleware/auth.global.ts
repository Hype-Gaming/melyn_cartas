export default defineNuxtRouteMiddleware(async (to) => {
  // O painel admin tem auth própria (e-mail + senha, sem Cactus) — não passa por aqui.
  if (to.path.startsWith('/admin')) return

  const { isAuthenticated, sessionChecked, refreshSession } = useAuth()

  // A sessão fica num cookie do servidor: na primeira navegação, pergunta a ele
  // antes de decidir, senão quem já está logado cairia no login ao recarregar.
  if (!sessionChecked.value) await refreshSession()

  const publicRoutes = ['/', '/ranking', '/auth/login', '/auth/register', '/auth/forgot-password']

  if (publicRoutes.includes(to.path)) {
    if (isAuthenticated.value && to.path === '/auth/login') {
      return navigateTo('/')
    }
    return
  }

  if (!isAuthenticated.value) {
    return navigateTo({ path: '/auth/login', query: { redirect: to.fullPath } })
  }
})
