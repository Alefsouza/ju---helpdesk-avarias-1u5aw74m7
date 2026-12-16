import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase/client'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Search, Ticket, AlertCircle, ExternalLink, RotateCcw } from 'lucide-react'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

type ConsultaRow = {
  parcelas_pendentes: number
  pendente_primeira: string | null
  pendente_ultima: string | null
  chamado_id: string
  titulo: string | null
  status_chamado: string | null
  status_interno: string | null
  status_aprovacao_alex: string | null
  status_aprovacao_claudinei: string | null
  status_aprovacao: string | null
  aprovacoes_diretoria: any[] | null
  situacao_processo: string | null
  status_juridico: string | null
  carro: string | null
  linha: string | null
  data_ocorrencia: string | null
  criado_em: string | null
  registro_motorista: string | null
  nome_motorista: string | null
  registro_cobrador: string | null
  nome_cobrador: string | null
  pia: string | null
  tipo_chamado: string | null
  parcelas_ativas: number
  valor_parcelas: number | null
  valor_exportado: number | null
  proxima_parcela: string | null
  cobranca_status: string
  tem_vale_anexos: boolean | null
  tem_vale_anexo_interno: boolean | null
  valor_orcamento: number | null
}

const fmtData = (d?: string | null) =>
  d ? new Intl.DateTimeFormat('pt-BR').format(new Date(d.length === 10 ? d + 'T12:00:00' : d)) : '—'

const fmtBRL = (v?: number | null) =>
  v && Number(v) > 0
    ? Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : '—'

// Competência MM/YYYY de uma data (yyyy-mm-dd), sem depender de timezone.
const fmtCompetencia = (d?: string | null) => {
  if (!d) return null
  const m = /^(\d{4})-(\d{2})/.exec(d.length >= 7 ? d : '')
  return m ? `${m[2]}/${m[1]}` : null
}

// Cobrança concluída: TODAS as parcelas ativas já foram exportadas ao DP e não
// sobrou NENHUMA pendente. Mesmo cálculo do resumoParcelas: pendente =
// valor_parcelas − valor_exportado (o RPC já aplica o critério 0.0.990 —
// parcela ativa + aprovado_diretoria=true + data_referencia < 1º dia do mês
// corrente, tz America/Sao_Paulo). Ex.: carro 51580 OS 0332725 (3x ref.
// 09–11/2026) e carro 51223 OS 326453 (1x ref. 10/2026), todas exportadas.
const cobrancaConcluida = (
  c: Pick<ConsultaRow, 'parcelas_ativas' | 'valor_parcelas' | 'valor_exportado'>,
) => {
  const qtd = Number(c.parcelas_ativas) || 0
  const total = Number(c.valor_parcelas) || 0
  const pendente = Math.max(0, Math.round((total - Number(c.valor_exportado) || 0) * 100) / 100)
  return qtd > 0 && total > 0 && pendente <= 0
}

// Resumo das parcelas: "N parcelas de R$ X • Pendente: R$ Y • Falta(m) ..."
// - valor_parcelas vem do RPC como o TOTAL (soma das parcelas ativas/não pagas)
// - valor_exportado/parcelas_pendentes/pendente_primeira/pendente_ultima vêm do RPC
//   (SECURITY DEFINER, ignora RLS): pendentes são as parcelas ativas com
//   data_referencia >= 1º dia do mês corrente (America/Sao_Paulo), isto é, ainda não
//   exportadas para a Edna (arquivo do DP, gerado mês a mês). Calculado no backend
//   para funcionar para qualquer perfil — a consulta client-side de parcelas_vales era
//   filtrada pelo RLS (só DP/Diretoria/Planejamento) e voltava vazia sem erro.
// - Pendente (R$) = valor_parcelas − valor_exportado (mínimo 0).
const resumoParcelas = (
  c: Pick<
    ConsultaRow,
    | 'parcelas_ativas'
    | 'valor_parcelas'
    | 'valor_exportado'
    | 'parcelas_pendentes'
    | 'pendente_primeira'
    | 'pendente_ultima'
  >,
) => {
  const qtd = Number(c.parcelas_ativas) || 0
  const total = Number(c.valor_parcelas) || 0
  const pendente = Math.max(0, Math.round((total - Number(c.valor_exportado) || 0) * 100) / 100)
  if (qtd <= 0 || total <= 0 || pendente <= 0) return 'Nenhuma parcela pendente'

  const partes: string[] = []
  const valorParcela = Math.round((total / qtd) * 100) / 100
  partes.push(`${qtd} parcela${qtd > 1 ? 's' : ''} de ${fmtBRL(valorParcela)}`)
  partes.push(`Pendente: ${fmtBRL(pendente)}`)

  const nPend = Number(c.parcelas_pendentes) || 0
  if (nPend === 1) {
    const comp = fmtCompetencia(c.pendente_primeira)
    if (comp) partes.push(`Falta 1 parcela — ${comp}`)
  } else if (nPend > 1) {
    const de = fmtCompetencia(c.pendente_primeira)
    const ate = fmtCompetencia(c.pendente_ultima)
    if (de && ate && de !== ate) {
      partes.push(`Faltam ${nPend} parcelas — competência ${de} até ${ate}`)
    } else if (de) {
      partes.push(`Faltam ${nPend} parcelas — competência ${de}`)
    }
  } else {
    partes.push('Nenhuma parcela pendente')
  }

  return partes.join(' • ')
}

function etapaChamado(c: ConsultaRow): { label: string; cls: string } {
  if (c.status_interno === 'aguardando_claudinei' || c.status_aprovacao_claudinei === 'pendente') {
    return { label: 'Pendente aprovação - Dr. Claudinei', cls: 'bg-amber-100 text-amber-800' }
  }
  // Jurídico tem precedência: status_aprovacao_alex pode ficar 'pendente' velho
  // em chamados que já seguiram para o Jurídico (ex.: arquivado, cobrar terceiro)
  if (c.status_juridico) {
    return { label: `Jurídico: ${c.status_juridico}`, cls: 'bg-sky-100 text-sky-800' }
  }
  if (c.status_interno === 'Jurídico') {
    return { label: 'No Jurídico', cls: 'bg-sky-100 text-sky-800' }
  }
  if (c.status_interno === 'AGUARDANDO_ALEX' || c.status_aprovacao_alex === 'pendente') {
    // Se o chamado NÃO tem vale/autorização de desconto digitalizado (mesma
    // qualificação da fila do Claudinei: documento tipo 'Vale', anexo interno
    // "Vale%" ou em_restricao), ele NUNCA foi para o Alex — ainda falta a
    // assinatura da autorização de desconto.
    // Sem Vale/Autorização anexado em anexos internos não há vale a aprovar.
    if (c.tem_vale_anexos !== true || c.tem_vale_anexo_interno !== true) {
      return {
        label: 'Pendente Assinatura da Autorização de Desconto',
        cls: 'bg-amber-100 text-amber-800',
      }
    }
    return { label: 'Pendente aprovação - Alex', cls: 'bg-amber-100 text-amber-800' }
  }
  if (
    c.status_interno === 'Aprovação Diretoria' ||
    c.status_aprovacao === 'pendente' ||
    c.status_aprovacao === 'aprovacao_parcial'
  ) {
    return { label: 'Pendente aprovação - Diretoria', cls: 'bg-purple-100 text-purple-800' }
  }
  if (c.status_interno === 'Reprovado Diretoria') {
    return { label: 'Reprovado pela Diretoria', cls: 'bg-red-100 text-red-800' }
  }
  if (
    c.status_interno === 'aguardando_financeiro' ||
    c.status_interno === 'aguardando_contabil_e_financeiro'
  ) {
    return { label: 'Aguardando Financeiro/Contábil', cls: 'bg-sky-100 text-sky-800' }
  }
  if (c.status_chamado === 'finalizado') {
    return { label: 'Finalizado', cls: 'bg-green-100 text-green-800' }
  }
  if (c.status_chamado === 'unificado') {
    return { label: 'Unificado', cls: 'bg-slate-200 text-slate-700' }
  }
  if (c.status_chamado === 'em_atendimento' || c.status_chamado === 'em_andamento') {
    return { label: 'Em andamento', cls: 'bg-yellow-100 text-yellow-800' }
  }
  if (c.status_chamado === 'aberto') {
    return { label: 'Aberto', cls: 'bg-blue-100 text-blue-800' }
  }
  return { label: c.status_chamado || '—', cls: 'bg-slate-100 text-slate-700' }
}

export default function ConsultaColaborador() {
  const [busca, setBusca] = useState('')
  const [debounced, setDebounced] = useState('')
  const [rows, setRows] = useState<ConsultaRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searched, setSearched] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(busca.trim()), 400)
    return () => clearTimeout(t)
  }, [busca])

  const buscar = async (termo: string) => {
    setLoading(true)
    setError(null)
    try {
      const { data, error: rpcError } = await supabase.rpc('rpc_consulta_colaborador', {
        p_busca: termo,
      })
      if (rpcError) throw rpcError
      const lista = ((data as any[]) || []) as ConsultaRow[]
      setRows(lista)
      setSearched(true)
    } catch (err: any) {
      console.error(err)
      setError('Erro ao consultar. Tente novamente.')
      setRows([])
      setSearched(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (debounced.length < 2) {
      setRows([])
      setSearched(false)
      return
    }
    buscar(debounced)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced])

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Consulta de Avarias</h1>
          <p className="text-muted-foreground">
            Pesquise pelo nome ou registro do colaborador para ver a situação dos chamados.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => {
            setBusca('')
            setRows([])
            setSearched(false)
          }}
        >
          <RotateCcw className="mr-2 h-4 w-4" />
          Limpar
        </Button>
      </div>

      {/* Busca */}
      <Card>
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Nome ou registro do colaborador (ex.: 12345 ou João da Silva)..."
              className="pl-9 bg-background"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Digite pelo menos 2 caracteres. A busca é automática.
          </p>
        </CardContent>
      </Card>

      {loading && (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 p-4 rounded-lg border border-red-200 bg-red-50 text-red-800">
          <AlertCircle className="h-5 w-5" />
          {error}
        </div>
      )}

      {!loading && !error && searched && rows.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <Ticket className="h-12 w-12 text-muted-foreground/40 mb-3" />
          <p className="text-muted-foreground">Nenhum chamado encontrado para "{debounced}".</p>
        </div>
      )}

      {!loading && rows.length > 0 && (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Chamado</TableHead>
                  <TableHead>Colaborador</TableHead>
                  <TableHead>Onde está</TableHead>
                  <TableHead>Cobrança</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((c) => {
                  const etapa = etapaChamado(c)
                  return (
                    <TableRow key={c.chamado_id}>
                      <TableCell>
                        <div className="font-medium">{c.titulo || 'Sem título'}</div>
                        <div className="text-xs text-muted-foreground">
                          {c.carro ? `Carro ${c.carro}` : ''}
                          {c.carro && c.linha ? ' • ' : ''}
                          {c.linha ? `Linha ${c.linha}` : ''}
                          {c.data_ocorrencia ? ` • Ocorrência ${fmtData(c.data_ocorrencia)}` : ''}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Aberto em {fmtData(c.criado_em)}
                          {c.status_chamado === 'finalizado' ? ' • Finalizado' : ''}
                        </div>
                      </TableCell>
                      <TableCell>
                        {c.nome_motorista || c.registro_motorista ? (
                          <div>
                            <div className="text-sm">{c.nome_motorista || '—'}</div>
                            <div className="text-xs text-muted-foreground">
                              Motorista {c.registro_motorista || ''}
                            </div>
                          </div>
                        ) : null}
                        {c.nome_cobrador || c.registro_cobrador ? (
                          <div className="mt-1">
                            <div className="text-sm">{c.nome_cobrador || '—'}</div>
                            <div className="text-xs text-muted-foreground">
                              Cobrador {c.registro_cobrador || ''}
                            </div>
                          </div>
                        ) : null}
                        {!c.nome_motorista &&
                          !c.nome_cobrador &&
                          !c.registro_motorista &&
                          !c.registro_cobrador && (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <Badge className={`${etapa.cls} border-transparent`}>{etapa.label}</Badge>
                          {c.situacao_processo && (
                            <div>
                              <Badge variant="outline" className="text-xs text-slate-600">
                                {c.situacao_processo}
                              </Badge>
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        {c.tem_vale_anexo_interno !== true ? (
                          // Sem Vale anexado em anexos internos não há cobrança: mostra só
                          // o valor do orçamento anexado (ex.: PIA 002102026/091, carro 51201).
                          <div className="text-xs text-muted-foreground">
                            Não existe vale • Valor do orçamento: {fmtBRL(c.valor_orcamento)}
                          </div>
                        ) : c.cobranca_status === 'cobrado' ? (
                          cobrancaConcluida(c) ? (
                            // Todas as parcelas ativas já exportadas ao DP e nenhuma
                            // pendente: badge verde escuro, sem resumo.
                            <Badge className="bg-green-800 text-white border-transparent">
                              Cobrança concluída
                            </Badge>
                          ) : (
                            <div className="space-y-1">
                              <Badge className="bg-green-100 text-green-800 border-transparent">
                                Cobrança em andamento
                              </Badge>
                              <div className="text-xs text-muted-foreground">
                                {resumoParcelas(c)}
                              </div>
                            </div>
                          )
                        ) : Number(c.parcelas_ativas) > 0 && Number(c.valor_parcelas) > 0 ? (
                          // Sem parcela exportada ao DP ainda, mas com parcelas ativas:
                          // mostra o valor que o colaborador terá que pagar (ex.: PIA
                          // 002092026/099 — 3x R$ 267,11, competências 12/2026 → 02/2027).
                          <div className="space-y-1">
                            <Badge className="bg-amber-100 text-amber-800 border-transparent">
                              Aguardando 1ª cobrança
                            </Badge>
                            <div className="text-xs text-muted-foreground">{resumoParcelas(c)}</div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button asChild variant="ghost" size="sm">
                          <Link to={`/dashboard/chamados/${c.chamado_id}`}>
                            <ExternalLink className="mr-1 h-4 w-4" />
                            Detalhes
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
