/**
 * Multi-garagem: usuários atendem chamados de mais de uma garagem.
 * Hoje, apenas o Erinaldo atende as duas (Cursino e Sapopemba).
 * O filtro por garagem no UI (dropdown Todas/Cursino/Sapopemba) aparece
 * SOMENTE para usuários com multi-garagem — os demais continuam vendo
 * apenas a garagem do próprio perfil, sem o dropdown.
 */

export const GARAGENS_SISTEMA = ['Cursino', 'Sapopemba'] as const

export const EMAILS_MULTI_GARAGEM: Record<string, readonly string[]> = {
  'erinaldo.oliveira@viasudeste.com': GARAGENS_SISTEMA,
}

export type FiltroGaragem = 'Todas' | (typeof GARAGENS_SISTEMA)[number]

export function getGaragensDoUsuario(email: string | null | undefined): readonly string[] {
  if (!email) return []
  const key = email.trim().toLowerCase()
  return EMAILS_MULTI_GARAGEM[key] || []
}

export function isUsuarioMultiGaragem(email: string | null | undefined): boolean {
  return getGaragensDoUsuario(email).length > 1
}
