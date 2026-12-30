import { useState, useEffect } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Download,
  Loader2,
  ArrowLeft,
  AlertCircle,
  FileText,
  FileSignature,
  Search,
  XCircle,
  FileSpreadsheet,
  Snowflake,
} from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { supabase } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { format } from 'date-fns'
import { Link } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { useDocumentAction } from '@/hooks/use-document-action'
import { downloadExcelFile } from '@/lib/excel-export'
import { FotoMotorista } from '@/components/FotoMotorista'

export default function ValesAprovadosDP() {
  const { profile, loading: authLoading } = useAuth()
  const { handleDocumentAction, loadingAction } = useDocumentAction()
  const [parcelas, setParcelas] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [startDate, setStartDate] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
  })
  const [endDate, setEndDate] = useState(() => {
    const now = new Date()
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  })
  const [searchTerm, setSearchTerm] = useState('')
  const [garageFilter, setGarageFilter] = useState('Todas')
  const [cancelTarget, setCancelTarget] = useState<{
    chamadoId: string
    totalParcelas: number
  } | null>(null)
  const [cancelLoading, setCancelLoading] = useState(false)

  useEffect(() => {
    atualizarSituacaoSeVencida()
  }, [])

  /**
   * A situação (ATIVO/AFASTADO) vem da base de funcionários e pode mudar em
   * qualquer dia. Antes de montar a lista, se a última leitura estiver velha,
   * pedimos uma atualização — assim o gelo da tela reflete o dia da cobrança.
   * Falha em silêncio: sem rede, a tela usa a última situação gravada.
   */
  const atualizarSituacaoSeVencida = async () => {
    try {
      const { data } = await (supabase.from('registros') as any)
        .select('status_atualizado_em')
        .not('status_atualizado_em', 'is', null)
        .order('status_atualizado_em', { ascending: false })
        .limit(1)

      const ultima = data?.[0]?.status_atualizado_em
      const horas = ultima ? (Date.now() - new Date(ultima).getTime()) / (1000 * 60 * 60) : Infinity

      // 6 horas: suficiente para pegar a mudança do dia sem pesar na base.
      if (horas < 6) return

      await supabase.functions.invoke('dp-status-funcionarios-sync', {
        method: 'POST',
        body: {},
      })
    } catch {
      /* silencioso: a lista segue com a situação já gravada */
    }
  }

  useEffect(() => {
    let ativo = true
    const carregar = async () => {
      await atualizarSituacaoSeVencida()
      if (ativo) fetchData()
    }
    carregar()
    return () => {
      ativo = false
    }
  }, [startDate, endDate])

  const fetchData = async () => {
    if (!startDate || !endDate) return
    setLoading(true)

    const { data: parcelasData, error } = await supabase
      .from('parcelas_vales')
      .select(`
      id, 
      valor_parcela, 
      data_referencia,
      data_vencimento,
      congelada_em,
      aprovado_em,
      vale_unificado,
      chamado_id, 
      aprovado_diretoria,
      chamados (
        id, 
        titulo,
        usuario_id, 
        nome_motorista, 
        registro_motorista, 
        status_aprovacao,
        aprovacoes_diretoria,
        garagem,
        formularios_espelho_danos!formularios_espelho_danos_chamado_id_fkey ( registro_motorista, nome_motorista ),
        solicitacoes_parcelamento ( registro, nome, quantidade_parcelas ),
        documentos!documentos_chamado_id_fkey ( id, nome_arquivo, arquivo_url, tipo_documento, orcamento_url, criado_em, registro_motorista, nome_motorista, registro_responsavel, nome_responsavel ),
        anexos_chamado_interno!anexos_chamado_interno_chamado_id_fkey ( id, nome_arquivo, arquivo_url, criado_em )
      )
    `)
      .eq('status', 'ativo')
      // O mês da cobrança é o VENCIMENTO: quando o colaborador volta do
      // afastamento, o vencimento das pendentes desliza para frente e a
      // competência original fica guardada em data_referencia.
      .gte('data_vencimento', startDate)
      .lte('data_vencimento', endDate)
      .order('data_vencimento', { ascending: true })

    if (error) {
      toast.error('Erro ao buscar parcelas')
      setLoading(false)
      return
    }

    const DIRETORES_DP_IDS = [
      '880b08e4-778e-4446-b482-e1e35472a520', // leandro.ferraz@viasudeste.com
      '08425c6d-ba5f-4f5b-89f9-c2ecc8c68c93', // sonia.mattoso@viasudeste.com
    ]

    const validParcelas =
      parcelasData?.filter((p: any) => {
        const chamado = p.chamados
        if (!chamado) return false

        // Regra de Negócio: O colaborador só pode ser cobrado após a 2ª aprovação da Diretoria (2/2).
        // Não aceitar parcelas com aprovação isolada (1/2 ou pendente).
        let aprovacoes: any[] = []
        try {
          if (Array.isArray(chamado.aprovacoes_diretoria)) {
            aprovacoes = chamado.aprovacoes_diretoria
          } else if (typeof chamado.aprovacoes_diretoria === 'string') {
            aprovacoes = JSON.parse(chamado.aprovacoes_diretoria)
          }
        } catch {
          /* intentionally ignored */
        }

        if (!Array.isArray(aprovacoes)) return false

        const aprovados = aprovacoes.filter(
          (a: any) => String(a?.acao || 'aprovado').toLowerCase() === 'aprovado',
        )

        const aprovadoresIds = aprovados
          .map((a: any) =>
            String(a?.usuario_id || a?.email || a?.usuario_email || '').toLowerCase(),
          )
          .filter(Boolean)

        // Tem 2 aprovações de diretores se:
        // - Contém os 2 diretores cadastrados (DIRETORES_DP_IDS), OU
        // - Possui pelo menos 2 aprovações registradas com acao === 'aprovado' e status_aprovacao === 'aprovado'
        const temDuasAprovacoes =
          DIRETORES_DP_IDS.every((id) => aprovadoresIds.includes(id)) ||
          (aprovados.length >= 2 && chamado.status_aprovacao === 'aprovado')

        return temDuasAprovacoes
      }) || []

    // Helper para localizar documento tipo Vale / Autorização de Desconto do chamado
    const getDocVale = (c: any) => {
      if (!c || !c.documentos || !Array.isArray(c.documentos) || c.documentos.length === 0)
        return null
      const docs = c.documentos
      // Prioridade: tipo_documento Vale ou autorizacao_desconto
      const docTipo = docs.find((d: any) => {
        const t = (d.tipo_documento || '').toLowerCase()
        return (
          t === 'vale' ||
          t === 'autorizacao_desconto' ||
          t === 'autorização_desconto' ||
          t === 'autorizacao'
        )
      })
      if (docTipo) return docTipo

      // Fallback: nome_arquivo contendo autorizacao ou vale
      const docNome = docs.find((d: any) => {
        const n = (d.nome_arquivo || '').toLowerCase()
        return (
          n.includes('autorizacao') ||
          n.includes('autorização') ||
          n.includes('desconto') ||
          n.includes('vale')
        )
      })
      return docNome || null
    }

    const userIds = [
      ...new Set(validParcelas.map((p: any) => p.chamados?.usuario_id).filter(Boolean)),
    ]

    let usersMap = new Map()
    if (userIds.length > 0) {
      const { data: usersData } = await supabase
        .from('perfil_usuario')
        .select('id, nome_completo, registro, garagem')
        .in('id', userIds)

      usersMap = new Map((usersData || []).map((u) => [u.id, u]))
    }

    // Coleta nomes que precisam de lookup cruzado na tabela registros caso falte registro
    const namesToLookup = new Set<string>()

    // Coleta todos os possíveis registros de colaboradores dos vales aprovados
    const rawRegistrosToFetch = new Set<string>()
    validParcelas.forEach((p: any) => {
      const c = p.chamados
      if (!c) return
      const espelhoData = Array.isArray(c.formularios_espelho_danos)
        ? c.formularios_espelho_danos[0]
        : c.formularios_espelho_danos
      const solicitacaoData = Array.isArray(c.solicitacoes_parcelamento)
        ? c.solicitacoes_parcelamento[0]
        : c.solicitacoes_parcelamento
      const docVale = getDocVale(c)
      const u = c.usuario_id ? usersMap.get(c.usuario_id) : null

      const cand =
        solicitacaoData?.registro ||
        espelhoData?.registro_motorista ||
        docVale?.registro_motorista ||
        docVale?.registro_responsavel ||
        c.registro_motorista ||
        u?.registro

      if (cand && String(cand).trim() && String(cand).trim() !== 'N/A') {
        const val = String(cand).trim()
        rawRegistrosToFetch.add(val)
        // Adiciona também a forma sem zeros à esquerda e padronizada
        const normalized = val.replace(/^0+(?!$)/, '')
        if (normalized) rawRegistrosToFetch.add(normalized)
      } else {
        // Se não tiver registro mas tiver nome vindo do docVale, coleta nome para busca cruzada
        const candNome =
          solicitacaoData?.nome ||
          espelhoData?.nome_motorista ||
          docVale?.nome_motorista ||
          docVale?.nome_responsavel
        if (candNome && String(candNome).trim() && String(candNome).trim() !== 'N/A') {
          namesToLookup.add(String(candNome).trim())
        }
      }
    })

    // Busca cruzada na tabela registros por nome para colaboradores sem registro
    const nomeToRegistroMap = new Map<string, { registro: string; garagem?: string }>()
    if (namesToLookup.size > 0) {
      for (const name of namesToLookup) {
        try {
          const { data: regRows } = await (supabase.from('registros') as any)
            .select('registro, nome, garagem_colaborador')
            .ilike('nome', `%${name}%`)
            .limit(5)
          if (regRows && regRows.length > 0) {
            // Procura exato ou usa o primeiro
            const exact =
              regRows.find((r: any) => r.nome?.toLowerCase() === name.toLowerCase()) || regRows[0]
            if (exact && exact.registro) {
              const regVal = String(exact.registro).trim()
              nomeToRegistroMap.set(name.toLowerCase(), {
                registro: regVal,
                garagem: exact.garagem_colaborador || undefined,
              })
              rawRegistrosToFetch.add(regVal)
              const norm = regVal.replace(/^0+(?!$)/, '')
              if (norm) rawRegistrosToFetch.add(norm)
            }
          }
        } catch {
          /* intentionally ignored */
        }
      }
    }

    const registrosArray = Array.from(rawRegistrosToFetch)
    let registrosColaboradorMap = new Map<string, string>() // key: registro normalizado e original -> garagem_colaborador
    const statusColaboradorMap = new Map<string, string>() // key: registro -> ATIVO | AFASTADO

    if (registrosArray.length > 0) {
      const { data: registrosData } = await (supabase.from('registros') as any)
        .select('registro, garagem_colaborador, status_funcionario')
        .in('registro', registrosArray)

      if (registrosData) {
        for (const reg of registrosData) {
          if (reg.garagem_colaborador && String(reg.garagem_colaborador).trim()) {
            const val = String(reg.garagem_colaborador).trim()
            const keyOriginal = String(reg.registro).trim()
            const keyNorm = keyOriginal.replace(/^0+(?!$)/, '')
            registrosColaboradorMap.set(keyOriginal, val)
            registrosColaboradorMap.set(keyNorm, val)
          }
          if (reg.status_funcionario) {
            const st = String(reg.status_funcionario).trim().toUpperCase()
            const keyOriginal = String(reg.registro).trim()
            const keyNorm = keyOriginal.replace(/^0+(?!$)/, '')
            statusColaboradorMap.set(keyOriginal, st)
            statusColaboradorMap.set(keyNorm, st)
          }
        }
      }
    }

    const chamadoIds = [...new Set(validParcelas.map((p: any) => p.chamado_id).filter(Boolean))]

    let parcelaSequenceMap = new Map<string, Map<string, number>>()
    let parcelaIdSequenceMap = new Map<string, string>() // p.id -> "1/15" ou "1/1" etc.
    let parcelaTotalByParcelaId = new Map<string, number>() // p.id -> total de parcelas ativas do MESMO vale (denominador)
    const CHAMADO_EXCECAO_DUPLO_VALE = 'f60a678a-f533-4135-88df-bd104fd38c1f'

    if (chamadoIds.length > 0) {
      const { data: allParcelas } = await supabase
        .from('parcelas_vales')
        .select('id, chamado_id, data_referencia, valor_parcela, criado_em')
        .eq('status', 'ativo')
        .in('chamado_id', chamadoIds)
        .order('data_referencia', { ascending: true })

      if (allParcelas) {
        const byChamado = new Map<string, any[]>()
        for (const ap of allParcelas) {
          const arr = byChamado.get(ap.chamado_id) || []
          arr.push(ap)
          byChamado.set(ap.chamado_id, arr)
        }
        // Cada vale é gravado em um lote único (todas as parcelas do mesmo vale
        // compartilham o mesmo criado_em). Isso permite calcular o denominador
        // do badge pela contagem de parcelas ATIVAS do MESMO vale, em vez da
        // quantidade_parcelas da Solicitação de Parcelamento — que pertence a
        // outro vale quando o chamado tem mais de um (ex.: OS 325205, carro
        // 51210: 15x de R$ 5.200 + 1x de R$ 109,49 cancelada, mostrava '3/1').
        for (const [cid, items] of byChamado.entries()) {
          // Agrupa por lote de gravação (criado_em) e ordena por referência
          const lotes = new Map<string, any[]>()
          for (const it of items) {
            const key = it.criado_em || 'sem-lote'
            const arr = lotes.get(key) || []
            arr.push(it)
            lotes.set(key, arr)
          }

          const isExcecaoDuploVale =
            cid === CHAMADO_EXCECAO_DUPLO_VALE || cid === 'ee19a40c-0f5c-4bd1-95cc-8c894c93b2d9'

          // Um único lote: sequência 1..N do vale inteiro (comportamento original)
          if (lotes.size <= 1 && !isExcecaoDuploVale) {
            const seqMap = new Map<string, number>()
            items.forEach((it, idx) => seqMap.set(it.data_referencia, idx + 1))
            parcelaSequenceMap.set(cid, seqMap)
            continue
          }

          // Vários lotes no mesmo chamado (mais de um vale): numera cada vale
          // separadamente — o denominador é a contagem de parcelas ativas daquele vale.
          const ordered = Array.from(lotes.values()).sort(
            (a, b) =>
              new Date(a[0].criado_em || 0).getTime() - new Date(b[0].criado_em || 0).getTime(),
          )
          for (const lote of ordered) {
            const seqMap = new Map<string, number>()
            lote.forEach((it, idx) => seqMap.set(it.data_referencia, idx + 1))
            parcelaSequenceMap.set(cid, parcelaSequenceMap.get(cid) || new Map<string, number>())
            const mapDoChamado = parcelaSequenceMap.get(cid)!
            lote.forEach((it) =>
              mapDoChamado.set(it.data_referencia, seqMap.get(it.data_referencia)!),
            )
          }
          // Guarda também o tamanho do lote de cada parcela (para o denominador do badge)
          for (const lote of ordered) {
            for (const it of lote) {
              parcelaTotalByParcelaId.set(it.id, lote.length)
            }
          }
        }
      }
    }

    const formatted = validParcelas.map((p: any) => {
      const chamado = p.chamados
      const user = chamado?.usuario_id ? usersMap.get(chamado.usuario_id) : null

      const espelhoData = Array.isArray(chamado.formularios_espelho_danos)
        ? chamado.formularios_espelho_danos[0]
        : chamado.formularios_espelho_danos

      const solicitacaoData = Array.isArray(chamado.solicitacoes_parcelamento)
        ? chamado.solicitacoes_parcelamento[0]
        : chamado.solicitacoes_parcelamento

      const docVale = getDocVale(chamado)

      // Se docVale tem nome mas não tem registro, tentar encontrar registro via mapa de busca cruzada
      const docValeNome = docVale?.nome_motorista || docVale?.nome_responsavel || null
      const docValeRegFromLookup = docValeNome
        ? nomeToRegistroMap.get(docValeNome.toLowerCase())?.registro || null
        : null

      const registro =
        solicitacaoData?.registro ||
        espelhoData?.registro_motorista ||
        docVale?.registro_motorista ||
        docVale?.registro_responsavel ||
        docValeRegFromLookup ||
        chamado.registro_motorista ||
        user?.registro ||
        'N/A'
      const nome =
        solicitacaoData?.nome ||
        espelhoData?.nome_motorista ||
        docVale?.nome_motorista ||
        docVale?.nome_responsavel ||
        chamado.nome_motorista ||
        user?.nome_completo ||
        'N/A'

      // Fonte primária: garagem_colaborador da tabela registros pelo registro do colaborador
      // Fallback: chamado.garagem || perfil do usuário
      const regKey = registro !== 'N/A' ? String(registro).trim() : ''
      const regNorm = regKey.replace(/^0+(?!$)/, '')
      const garagemColaborador =
        (regKey && registrosColaboradorMap.get(regKey)) ||
        (regNorm && registrosColaboradorMap.get(regNorm)) ||
        null

      const garagem = garagemColaborador || chamado.garagem || user?.garagem || 'N/A'

      let orcamentoUrl = null
      let orcamentoId = null
      let orcamentoNome = null
      if (chamado.documentos && chamado.documentos.length > 0) {
        const orcamentos = chamado.documentos.filter(
          (d: any) => d.tipo_documento === 'orcamento' || d.orcamento_url,
        )
        if (orcamentos.length > 0) {
          orcamentoUrl = orcamentos[0].orcamento_url || orcamentos[0].arquivo_url
          orcamentoId = orcamentos[0].id
          orcamentoNome = orcamentos[0].nome_arquivo
        }
      }

      let autorizacaoUrl = null
      let autorizacaoId = null
      let autorizacaoNome = null

      if (chamado.anexos_chamado_interno && chamado.anexos_chamado_interno.length > 0) {
        const autorizacoes = chamado.anexos_chamado_interno.filter((a: any) => {
          const nomeArq = a.nome_arquivo?.toLowerCase() || ''
          return (
            nomeArq.includes('autorização') ||
            nomeArq.includes('autorizacao') ||
            nomeArq.includes('desconto') ||
            nomeArq.includes('parcelamento') ||
            nomeArq.includes('vale') ||
            nomeArq.includes('escaneado')
          )
        })
        if (autorizacoes.length > 0) {
          autorizacaoUrl = autorizacoes[0].arquivo_url
          autorizacaoId = autorizacoes[0].id
          autorizacaoNome = autorizacoes[0].nome_arquivo
        }
      }

      if (!autorizacaoUrl && chamado.documentos && chamado.documentos.length > 0) {
        const autorizacoesDoc = chamado.documentos.filter((d: any) => {
          const nomeArq = d.nome_arquivo?.toLowerCase() || ''
          return (
            d.tipo_documento === 'autorizacao_desconto' ||
            d.tipo_documento === 'autorizacao' ||
            nomeArq.includes('autorização') ||
            nomeArq.includes('autorizacao') ||
            nomeArq.includes('desconto') ||
            nomeArq.includes('parcelamento')
          )
        })
        if (autorizacoesDoc.length > 0) {
          autorizacaoUrl = autorizacoesDoc[0].arquivo_url
          autorizacaoId = autorizacoesDoc[0].id
          autorizacaoNome = autorizacoesDoc[0].nome_arquivo
        }
      }

      const valorCalculado = Number(p.valor_parcela)

      const seqMap = parcelaSequenceMap.get(p.chamado_id)
      const currentParcela = seqMap ? seqMap.get(p.data_referencia) : null
      // Denominador: contagem de parcelas ativas DO MESMO vale (lote com mesmo
      // criado_em). Só cai para a quantidade_parcelas da Solicitação se o vale
      // não tiver lote identificado (raro, legado) — nunca quando o chamado tem
      // mais de um vale.
      const totalFromSequence = seqMap ? seqMap.size : null
      const totalMesmoVale = parcelaTotalByParcelaId.get(p.id) || null
      const totalFromSolicitacao = solicitacaoData?.quantidade_parcelas || null
      const totalParcelas = totalMesmoVale || totalFromSequence || totalFromSolicitacao || null
      const parcelaInfo =
        parcelaIdSequenceMap.get(p.id) ||
        (currentParcela && totalParcelas ? `${currentParcela}/${totalParcelas}` : '')

      let aprovacoesDiretoria: any[] = []
      try {
        if (Array.isArray(chamado?.aprovacoes_diretoria)) {
          aprovacoesDiretoria = chamado.aprovacoes_diretoria
        } else if (typeof chamado?.aprovacoes_diretoria === 'string') {
          aprovacoesDiretoria = JSON.parse(chamado.aprovacoes_diretoria)
        }
      } catch {
        /* intentionally ignored */
      }

      const ultimaAprovacaoDiretoria = Array.isArray(aprovacoesDiretoria)
        ? aprovacoesDiretoria
            .filter((a: any) => String(a?.acao).toLowerCase() === 'aprovado')
            .slice()
            .sort((a: any, b: any) => {
              const da = a?.data_hora ? new Date(a.data_hora).getTime() : 0
              const db = b?.data_hora ? new Date(b.data_hora).getTime() : 0
              return db - da
            })[0]
        : undefined

      const aprovadoEmDiretoria = ultimaAprovacaoDiretoria?.data_hora || null

      return {
        id: p.id,
        chamado_id: p.chamado_id,
        chamado_titulo: chamado?.titulo || '-',
        valor_parcela: valorCalculado,
        data_referencia: p.data_referencia,
        data_vencimento: p.data_vencimento || p.data_referencia,
        congeladaEm: p.congelada_em || null,
        vale_unificado: (p as any).vale_unificado || false,
        aprovado_em: aprovadoEmDiretoria,
        aprovado_diretoria: p.aprovado_diretoria,
        nome,
        registro,
        garagem,
        parcelaInfo,
        statusFuncionario:
          statusColaboradorMap.get(String(registro).trim()) ||
          statusColaboradorMap.get(String(registro).replace(/^0+(?!$)/, '')) ||
          null,
        orcamentoUrl,
        orcamentoId,
        orcamentoNome,
        autorizacaoUrl,
        autorizacaoId,
        autorizacaoNome,
      }
    })

    // Regra do congelamento (aprovada pelo dono): colaborador AFASTADO na base de
    // funcionários não tem a cobrança do mês. Na volta, as parcelas pendentes
    // deslizam o calendário (feito pelo sync do status), então aqui basta marcar
    // o que está congelado AGORA: afastado + parcela do mês corrente ou futura.
    const mesCorrenteSP = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .format(new Date())
      .slice(0, 7)

    // Congelada = colaborador AFASTADO com a parcela marcada pelo sync (congelada_em)
    // ou, na falta da marca, parcela do mês corrente em diante. Parcela de mês
    // passado nunca é congelada retroativamente (aquilo foi cobrado).
    const comCongelamento = formatted.map((p) => ({
      ...p,
      congelada:
        p.statusFuncionario === 'AFASTADO' &&
        (p.congeladaEm != null ||
          String(p.data_vencimento || p.data_referencia || '').slice(0, 7) >= mesCorrenteSP),
    }))

    const parcelaCountByChamado = new Map<string, number>()
    for (const p of comCongelamento) {
      parcelaCountByChamado.set(p.chamado_id, (parcelaCountByChamado.get(p.chamado_id) || 0) + 1)
    }
    for (const p of comCongelamento) {
      ;(p as any).totalParcelasChamado = parcelaCountByChamado.get(p.chamado_id) || 1
    }

    setParcelas(comCongelamento)
    setLoading(false)
  }
  const filteredParcelas = parcelas.filter((p) => {
    const searchLower = searchTerm.toLowerCase()
    const matchesSearch =
      p.nome.toLowerCase().includes(searchLower) ||
      p.registro.toLowerCase().includes(searchLower) ||
      p.chamado_titulo.toLowerCase().includes(searchLower)

    const matchesGarage =
      garageFilter === 'Todas' ||
      (p.garagem && p.garagem.toLowerCase() === garageFilter.toLowerCase())

    return matchesSearch && matchesGarage
  })

  const handleCancelParcelas = async () => {
    if (!cancelTarget) return
    setCancelLoading(true)

    try {
      const { error: updateError } = await supabase
        .from('parcelas_vales')
        .update({ status: 'cancelado' })
        .eq('chamado_id', cancelTarget.chamadoId)

      if (updateError) {
        throw updateError
      }

      toast.success('Parcelas canceladas com sucesso. O histórico foi preservado.')
      setCancelTarget(null)
      await fetchData()
    } catch (error) {
      console.error('Erro ao cancelar parcelas:', error)
      toast.error('Erro ao cancelar parcelas. Tente novamente.')
    } finally {
      setCancelLoading(false)
    }
  }

  const handleExportReport = () => {
    if (filteredParcelas.length === 0) {
      return toast.info('Nenhuma parcela encontrada para exportação.')
    }

    toast.loading('Gerando relatório Excel...', { id: 'export-xls' })

    try {
      const celula = (p: any) => ({
        values: [
          p.registro !== 'N/A' ? p.registro : '',
          p.nome !== 'N/A' ? p.nome : '',
          p.garagem !== 'N/A' ? p.garagem : '',
          format(new Date(p.data_referencia + 'T00:00:00'), 'MM/yyyy'),
          p.parcelaInfo || '-',
          Number(p.valor_parcela),
        ],
      })

      const cobradas = filteredParcelas.filter((p) => !p.congelada)
      const congeladas = filteredParcelas.filter((p) => p.congelada)

      const rows: { values: (string | number)[] }[] = cobradas.map(celula)

      // Bloco separado das congeladas (não entram na cobrança do mês, mas o DP
      // precisa ver o que ficou de fora e por quê).
      if (congeladas.length > 0) {
        rows.push({ values: ['', '', '', '', '', ''] })
        rows.push({
          values: ['COBRANÇAS CONGELADAS (COLABORADOR AFASTADO)', '', '', '', '', ''],
        })
        rows.push({
          values: ['Registro', 'Nome', 'Garagem', 'Referência', 'Parcela', 'Valor Parcela'],
        })
        rows.push(...congeladas.map(celula))
      }

      const columns = [
        { header: 'Registro', width: 120 },
        { header: 'Nome', width: 220 },
        { header: 'Garagem', width: 120 },
        { header: 'Referência', width: 100 },
        { header: 'Parcela', width: 80 },
        { header: 'Valor Parcela', width: 130, format: 'Currency' },
      ]

      const today = format(new Date(), 'dd-MM-yyyy')
      downloadExcelFile(columns, rows, `Relatorio_Vales_Aprovados_${today}.xls`, 'Vales Aprovados')

      toast.success('Relatório Excel gerado com sucesso!', { id: 'export-xls' })
    } catch (error) {
      console.error('Erro ao gerar relatório Excel:', error)
      toast.error('Erro ao gerar relatório Excel.', { id: 'export-xls' })
    }
  }

  const handleDownload = () => {
    // Congeladas (colaborador afastado) NÃO entram no arquivo de importação.
    const exportableParcelas = filteredParcelas.filter((p) => !p.congelada)
    const qtdCongeladas = filteredParcelas.length - exportableParcelas.length

    if (exportableParcelas.length === 0) {
      return toast.info(
        qtdCongeladas > 0
          ? 'Todas as parcelas do período estão congeladas por afastamento — nada a exportar.'
          : 'Nenhuma parcela encontrada para exportação.',
      )
    }

    if (qtdCongeladas > 0) {
      toast.info(
        `${qtdCongeladas} parcela(s) congelada(s) por afastamento ficaram fora do arquivo.`,
        { id: 'export-txt-congeladas' },
      )
    }

    toast.loading('Gerando arquivo TXT...', { id: 'export-txt' })

    try {
      // Agrupar parcelas por colaborador (registro normalizado) + mês de referência (YYYY-MM).
      // Quando o mesmo colaborador tiver mais de uma parcela no mesmo mês de referência,
      // gera uma única linha com a somatória dos valores.
      type GroupedTxtRow = {
        registroPadded: string
        codigo: string
        totalValor: number
      }

      const groupedMap = new Map<string, GroupedTxtRow>()

      for (const p of exportableParcelas) {
        const rawRegistro = String(p.registro).replace(/\D/g, '') || '0'
        const registroPadded = rawRegistro.padStart(6, '0')

        // Obter ano-mês de referência a partir de data_referencia (ex.: '2026-09-01' -> '2026-09')
        const mesReferencia = String(p.data_referencia || '').slice(0, 7)
        const groupKey = `${registroPadded}_${mesReferencia}`

        const valorNum = Number(p.valor_parcela) || 0

        const existing = groupedMap.get(groupKey)
        if (existing) {
          // Arredondar em centavos para evitar imprecisões de ponto flutuante
          existing.totalValor = Math.round((existing.totalValor + valorNum) * 100) / 100
        } else {
          groupedMap.set(groupKey, {
            registroPadded,
            codigo: '602',
            totalValor: valorNum,
          })
        }
      }

      const txtRows = Array.from(groupedMap.values()).map((row) => {
        const valueStr = row.totalValor.toFixed(2).replace('.', ',')
        const valorPadded = valueStr.padStart(15, '0')

        return `${row.registroPadded}\t${row.codigo}\t${valorPadded}`
      })

      const txtContent = txtRows.join('\n')
      const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8;' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)

      let filename = 'Via Sudeste - Imp.txt'
      if (garageFilter === 'Cursino') {
        filename = 'Via Sudeste Cursino - Imp.txt'
      } else if (garageFilter === 'Sapopemba') {
        filename = 'Via Sudeste Sapopemba - Imp.txt'
      }

      link.download = filename
      link.click()

      toast.success('Arquivo TXT gerado com sucesso!', { id: 'export-txt' })
    } catch (error) {
      toast.error('Erro ao gerar arquivo TXT.', { id: 'export-txt' })
    }
  }

  if (authLoading) {
    return null
  }

  if (profile?.departamento !== 'DP' && profile?.tipo_usuario !== 'dp') {
    return (
      <div className="flex flex-col items-center justify-center h-[80vh] p-8 text-center">
        <AlertCircle className="w-12 h-12 text-slate-400 mb-4" />
        <h2 className="text-2xl font-bold mb-2">Acesso Restrito</h2>
        <p className="text-slate-500">Esta página é exclusiva para o departamento DP.</p>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {profile?.tipo_usuario === 'admin' && (
        <div className="mb-4">
          <Button variant="ghost" asChild className="-ml-4 text-slate-500 hover:text-slate-900">
            <Link to="/dashboard/admin">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Voltar ao Painel Admin
            </Link>
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Vales Aprovados</h1>
          <p className="text-sm text-slate-500 mt-1">
            Acompanhe as parcelas de vales e gere o relatório de descontos.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-4 w-full">
          <div className="flex flex-col gap-1.5 w-full sm:w-56">
            <label className="text-xs font-medium text-slate-600">Busca</label>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 pointer-events-none" />
              <Input
                placeholder="Buscar registro, nome..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 bg-white border-slate-200 h-10"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5 w-full sm:w-40">
            <label className="text-xs font-medium text-slate-600">Garagem</label>
            <Select value={garageFilter} onValueChange={setGarageFilter}>
              <SelectTrigger className="w-full bg-white border-slate-200 h-10">
                <SelectValue placeholder="Garagem" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Todas">Todas as Garagens</SelectItem>
                <SelectItem value="Cursino">Cursino</SelectItem>
                <SelectItem value="Sapopemba">Sapopemba</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5 w-full sm:w-36">
            <label className="text-xs font-medium text-slate-600">Data Inicial</label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full bg-white border-slate-200 h-10"
            />
          </div>

          <div className="flex flex-col gap-1.5 w-full sm:w-36">
            <label className="text-xs font-medium text-slate-600">Data Final</label>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full bg-white border-slate-200 h-10"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2 sm:ml-auto">
            <Button
              onClick={handleDownload}
              className="w-full sm:w-auto bg-[#225f3d] hover:bg-[#1a4a2f] h-10"
            >
              <Download className="w-4 h-4 mr-2" /> Exportar TXT
            </Button>
            <Button
              onClick={handleExportReport}
              variant="outline"
              className="w-full sm:w-auto border-[#225f3d] text-[#225f3d] hover:bg-[#225f3d] hover:text-white h-10"
            >
              <FileSpreadsheet className="w-4 h-4 mr-2" /> Exportar Relatório
            </Button>
          </div>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Chamado</TableHead>
                <TableHead>Registro</TableHead>
                <TableHead>Nome</TableHead>
                <TableHead>Garagem</TableHead>
                <TableHead>Valor Parcela</TableHead>
                <TableHead>Referência</TableHead>
                <TableHead>Parcela</TableHead>
                <TableHead>Aprovado Em</TableHead>
                <TableHead className="pr-6 text-right">Documentos</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={10} className="text-center py-8">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto text-slate-400" />
                  </TableCell>
                </TableRow>
              ) : filteredParcelas.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} className="text-center py-8 text-slate-500">
                    Nenhum registro encontrado.
                  </TableCell>
                </TableRow>
              ) : (
                filteredParcelas.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="pl-6">
                      <div className="flex flex-col">
                        <span className="font-medium inline-flex items-center gap-1">
                          {p.chamado_titulo}
                          {p.vale_unificado && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span
                                  tabIndex={0}
                                  className="inline-flex items-center shrink-0 cursor-help"
                                >
                                  <AlertCircle className="h-4 w-4 text-amber-600" />
                                </span>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p className="max-w-xs">
                                  Esse é um vale unificado, por favor verificar vale anterior do
                                  mesmo colaborador.
                                </p>
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>{p.registro}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <FotoMotorista
                          registro={p.registro !== 'N/A' ? p.registro : null}
                          nome={p.nome !== 'N/A' ? p.nome : null}
                          tamanho={36}
                        />
                        <span className={p.congelada ? 'font-medium text-blue-700' : undefined}>
                          {p.nome}
                        </span>
                        {p.congelada && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                tabIndex={0}
                                className="inline-flex items-center shrink-0 cursor-help text-blue-600"
                                aria-label="Cobrança Congelada"
                              >
                                <Snowflake className="h-4 w-4" />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p className="max-w-[220px]">
                                Cobrança Congelada — colaborador afastado. Esta parcela não sai no
                                arquivo de importação.
                              </p>
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {p.garagem !== 'N/A' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-800">
                          {p.garagem}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-sm">-</span>
                      )}
                    </TableCell>
                    <TableCell>R$ {Number(p.valor_parcela).toFixed(2)}</TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span>
                          {format(new Date(p.data_referencia + 'T00:00:00'), 'dd/MM/yyyy')}
                        </span>
                        {p.data_vencimento && p.data_vencimento !== p.data_referencia && (
                          <span className="text-[11px] text-blue-600">
                            cobra em {format(new Date(p.data_vencimento + 'T00:00:00'), 'MM/yyyy')}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {p.parcelaInfo ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-700">
                          {p.parcelaInfo}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-sm">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {p.aprovado_em ? format(new Date(p.aprovado_em), 'dd/MM/yyyy HH:mm') : '-'}
                    </TableCell>
                    <TableCell className="pr-6">
                      <div className="flex justify-end gap-2">
                        {p.orcamentoUrl ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-slate-500 hover:text-slate-700 p-0"
                                onClick={() =>
                                  handleDocumentAction(
                                    p.orcamentoId || p.id,
                                    p.orcamentoUrl,
                                    p.orcamentoNome || 'orcamento.pdf',
                                    'view',
                                  )
                                }
                                disabled={loadingAction === `${p.orcamentoId || p.id}-view`}
                              >
                                {loadingAction === `${p.orcamentoId || p.id}-view` ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <FileText className="h-4 w-4" />
                                )}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>Ver Orçamento</p>
                            </TooltipContent>
                          </Tooltip>
                        ) : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="h-8 w-8 flex items-center justify-center text-slate-300 cursor-not-allowed">
                                <FileText className="h-4 w-4" />
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>Orçamento não anexado</p>
                            </TooltipContent>
                          </Tooltip>
                        )}

                        {p.autorizacaoUrl ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-slate-500 hover:text-slate-700 p-0"
                                onClick={() =>
                                  handleDocumentAction(
                                    p.autorizacaoId || p.id,
                                    p.autorizacaoUrl,
                                    p.autorizacaoNome || 'autorizacao.pdf',
                                    'view',
                                  )
                                }
                                disabled={loadingAction === `${p.autorizacaoId || p.id}-view`}
                              >
                                {loadingAction === `${p.autorizacaoId || p.id}-view` ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <FileSignature className="h-4 w-4" />
                                )}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>Ver Autorização de Desconto</p>
                            </TooltipContent>
                          </Tooltip>
                        ) : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="h-8 w-8 flex items-center justify-center text-slate-300 cursor-not-allowed">
                                <FileSignature className="h-4 w-4" />
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>Autorização não anexada</p>
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="pr-6 text-right">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50 p-0"
                            onClick={() =>
                              setCancelTarget({
                                chamadoId: p.chamado_id,
                                totalParcelas: (p as any).totalParcelasChamado || 1,
                              })
                            }
                          >
                            <XCircle className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>Cancelar parcelas deste chamado</p>
                        </TooltipContent>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <AlertDialog
        open={!!cancelTarget}
        onOpenChange={(open) => {
          if (!cancelLoading) setCancelTarget(open ? cancelTarget : null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar Cancelamento</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelTarget
                ? `Deseja cancelar o pagamento? Esta ação cancelará todas as ${cancelTarget.totalParcelas} parcelas vinculadas a este chamado e não pode ser desfeita.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelLoading}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                handleCancelParcelas()
              }}
              disabled={cancelLoading}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {cancelLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Cancelando...
                </>
              ) : (
                'Confirmar Cancelamento'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
