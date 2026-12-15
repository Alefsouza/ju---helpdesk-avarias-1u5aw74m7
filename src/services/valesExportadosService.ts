import { supabase } from '@/lib/supabase/client'

/**
 * Regra de cobrança concluída (vale já exportado pelo DP):
 * um chamado tem parcela de vale já exportada quando existe parcela ATIVA em
 * parcelas_vales com aprovado_diretoria = TRUE cuja data_referencia seja
 * anterior ao 1º dia do mês corrente (fuso de São Paulo) — mesma definição
 * usada pelo RPC rpc_consulta_colaborador (campo valor_exportado /
 * cobranca_status 'cobrado').
 *
 * Parcela sem aprovação da diretoria (aprovado_diretoria = false/null) NUNCA é
 * cobrada/exportada, mesmo com data_referencia passada — ela fica na tabela
 * aguardando a aprovação 2/2 da diretoria. Chamado nesse estado segue o fluxo
 * normal e pode voltar às filas de aprovação do Claudinei e do Alex.
 *
 * Chamado com parcela já APROVADA e exportada NÃO volta para as filas de
 * aprovação do Claudinei nem do Alex, nem mesmo re-finalizado/reaberto/
 * unificado — a cobrança já foi concluída pelo DP e reaparecer na fila geraria
 * cobrança duplicada.
 */

/** 1º dia do mês corrente no fuso de São Paulo, como string YYYY-MM-DD. */
export function primeiroDiaMesCorrenteSP(): string {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const iso = fmt.format(new Date()) // YYYY-MM-DD
  const [ano, mes] = iso.split('-')
  return `${ano}-${mes}-01`
}

/**
 * Retorna o conjunto de ids de chamado (a partir da lista informada) que têm
 * parcela de vale já exportada/cobrada pelo DP — ou seja, que devem ficar
 * FORA das filas de aprovação do Claudinei e do Alex.
 *
 * Se a consulta falhar (ex.: usuário sem permissão de leitura), devolve null
 * para o chamador decidir não bloquear nada (fail-open) — a regra da fila não
 * deve esconder chamados por um erro de leitura das parcelas.
 */
export async function buscarChamadosComParcelaExportada(
  chamadoIds: string[],
): Promise<Set<string> | null> {
  const ids = (chamadoIds || []).filter(Boolean)
  if (ids.length === 0) return new Set()

  const corte = primeiroDiaMesCorrenteSP()

  const { data, error } = await supabase
    .from('parcelas_vales')
    .select('chamado_id, data_referencia')
    .in('chamado_id', ids)
    .eq('status', 'ativo')
    .eq('aprovado_diretoria', true)
    .lt('data_referencia', corte)

  if (error) {
    console.error('Erro ao verificar parcelas exportadas de vales:', error)
    return null
  }

  const idsExportados = new Set<string>()
  for (const p of data || []) {
    if (p?.chamado_id) idsExportados.add(p.chamado_id as string)
  }
  return idsExportados
}

/** Versão pontual: o chamado tem parcela de vale já exportada/cobrada? */
export async function verificarParcelaExportada(chamadoIds: string[]): Promise<Set<string> | null> {
  return buscarChamadosComParcelaExportada(chamadoIds)
}
