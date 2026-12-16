// Fonte única das marcas suportadas no login.
// O jogador entra com a conta da Velvet; o slug 'esportiva' e a coleção
// 'users_eb' são só chaves de dados antigas e não mudam.
// Usado tanto no client (composables) quanto no server (validação admin).

export interface BrandConfig {
  slug: string
  // Nome da casa exibido ao jogador ("Acesse sua conta na …")
  name: string
  baseDomain: string
  // Sem uso desde a Velvet (o servidor fala com a casa); mantido vazio.
  apiBaseUrl: string
  userCollection: string
  // Link de cadastro/afiliado da casa (usado no KYC e em "Criar conta")
  affiliateUrl: string
  // Onde o jogador faz o saque (na própria casa)
  withdrawUrl?: string
}

export const BRANDS: BrandConfig[] = [
  {
    slug: 'esportiva',
    name: 'Velvet',
    baseDomain: 'bet.br',
    apiBaseUrl: '',
    userCollection: 'users_eb',
    affiliateUrl: 'https://esportiva.bet.br/?src=uvsmqnryjtwjvnlaakjynnnrf&utm_source=381780',
    withdrawUrl: 'https://velvetspin.fun/'
  }
]

export const DEFAULT_BRAND: BrandConfig = BRANDS[0]!

export const getBrand = (slug?: string | null): BrandConfig =>
  BRANDS.find((b) => b.slug === slug) || DEFAULT_BRAND
