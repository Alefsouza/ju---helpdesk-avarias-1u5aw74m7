import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase/client'
import { useAuth } from '@/hooks/use-auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Check, X, Loader2, AlertCircle, FileText, FileSignature, ShieldAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { Link } from 'react-router-dom'
import { DocumentViewerModal } from '@/components/DocumentViewerModal'
import { buscarChamadosComParcelaExportada } from '@/services/valesExportadosService'

export default function AutorizacaoValesClaudinei() {
  const { user, profile } = useAuth()
  const [chamados, setChamados] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [isApproveOpen, setIsApproveOpen] = useState(false)
  const [selectedChamado, setSelectedChamado] = useState<any>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isRejectOpen, setIsRejectOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [selectedDoc, setSelectedDoc] = useState<{ url: string; title: string } | null>(null)
  const [lastViewedChamadoId, setLastViewedChamadoId] = useState<string | null>(null)

  const handleOpenDoc = (url: string, title: string, chamadoId?: string) => {
    setSelectedDoc({ url, title })
    if (chamadoId) {
      setLastViewedChamadoId(chamadoId)
    }
  }

  const isAuthorized =
    user?.email === 'claudinei.mariano@viasudeste.com' ||
    user?.email === 'bianca.zanatta@viasudeste.com'

  const fetchChamados = async () => {
    setLoading(true)

    // Critério aditivo: um chamado pendente deve aparecer se:
    // 1. Possui documento do tipo 'Vale' em public.documentos, OU
    // 2. Possui anexo interno cujo nome de arquivo comece com "Vale" em public.anexos_chamado_interno, OU
    // 3. Está em restrição (em_restricao = true) vindo do Jurídico.
    // Lógica invertida (a URL .in() com ~664 ids estourava o limite do servidor):
    // buscamos primeiro os chamados pendentes (são poucos) e filtramos no cliente.
    const { data, error } = await supabase
      .from('chamados')
      .select(
        `id, titulo, descricao, pia, carro, criado_em, atualizado_em, status_aprovacao_claudinei,
        em_restricao, restricao_motivo, restricao_observacao,
        anexos_chamado_interno!anexos_chamado_interno_chamado_id_fkey ( id, nome_arquivo, arquivo_url, criado_em )`,
      )
      .eq('status_aprovacao_claudinei', 'pendente')
      .order('atualizado_em', { ascending: false })

    if (error) {
      toast.error('Erro ao buscar chamados')
      setLoading(false)
      return
    }

    const pendentes = data || []

    if (pendentes.length === 0) {
      setChamados([])
      setLoading(false)
      return
    }

    const pendentesIds = pendentes.map((c: any) => c.id).filter(Boolean)

    const { data: docsVale, error: docsError } = await supabase
      .from('documentos')
      .select('chamado_id')
      .eq('tipo_documento', 'Vale')
      .in('chamado_id', pendentesIds)

    if (docsError) {
      toast.error('Erro ao buscar documentos de autorização de vale')
      setLoading(false)
      return
    }

    const idsComDocVale = new Set(
      (docsVale || [])
        .map((d: any) => d.chamado_id)
        .filter((id: string | null): id is string => Boolean(id)),
    )

    const filtrados = pendentes.filter((chamado: any) => {
      // 1. Documento do tipo 'Vale'
      if (idsComDocVale.has(chamado.id)) return true
      // 3. Em restrição vindo do Jurídico
      if (chamado.em_restricao) return true
      // 2. Anexo interno cujo nome começa com "Vale"
      return (chamado.anexos_chamado_interno || []).some((anexo: any) =>
        (anexo.nome_arquivo || '').toLowerCase().startsWith('vale'),
      )
    })

    // Regra de cobrança concluída: chamado com parcela de vale já exportada
    // pelo DP (data_referencia anterior ao mês corrente) NÃO volta para esta
    // fila, nem mesmo re-finalizado/reaberto/unificado. Aproveitamos para
    // limpar o 'pendente' residual desses chamados (idempotente).
    const idsExportados = await buscarChamadosComParcelaExportada(filtrados.map((c: any) => c.id))

    if (idsExportados === null) {
      // Falha de leitura das parcelas: não bloqueia a fila por um erro nosso.
      setChamados(filtrados)
      setLoading(false)
      return
    }

    const limpezaStatus = filtrados
      .filter((c: any) => idsExportados.has(c.id) && c.status_aprovacao_claudinei === 'pendente')
      .map((c: any) => c.id)

    if (limpezaStatus.length > 0) {
      supabase
        .from('chamados')
        .update({ status_aprovacao_claudinei: 'aprovado' })
        .in('id', limpezaStatus)
        .then(() => {})
    }

    const visiveis = filtrados.filter((c: any) => !idsExportados.has(c.id))

    setChamados(visiveis)
    setLoading(false)
  }

  useEffect(() => {
    if (isAuthorized) {
      fetchChamados()
    } else {
      setLoading(false)
    }
  }, [isAuthorized])

  const handleApproveClick = (chamado: any) => {
    setSelectedChamado(chamado)
    setIsApproveOpen(true)
  }

  const handleApproveSubmit = async () => {
    if (!selectedChamado) return
    setIsSubmitting(true)

    try {
      const firstName = profile?.nome_completo?.split(' ')[0] || 'Usuário'

      const { error } = await supabase
        .from('chamados')
        .update({
          status_aprovacao_claudinei: 'aprovado',
          status_aprovacao: 'pendente',
          aprovacoes_diretoria: [],
          status: 'finalizado',
          status_interno: 'Aprovação Diretoria',
          atualizado_em: new Date().toISOString(),
        })
        .eq('id', selectedChamado.id)

      if (error) throw error

      await supabase.from('historico_chamado').insert({
        chamado_id: selectedChamado.id,
        usuario_id: user!.id,
        acao: 'respondido',
        detalhes: `Chamado aprovado por ${firstName} e encaminhado para aprovação da diretoria.`,
      })

      toast.success('Chamado aprovado e enviado para a diretoria!')
      setIsApproveOpen(false)
      fetchChamados()
    } catch (error: any) {
      toast.error('Erro ao aprovar chamado: ' + error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRejectClick = (chamado: any) => {
    setSelectedChamado(chamado)
    setRejectReason('')
    setIsRejectOpen(true)
  }

  const handleRejectSubmit = async () => {
    if (!selectedChamado || !rejectReason.trim()) {
      toast.error('Informe a observação da recusa')
      return
    }

    setIsSubmitting(true)

    try {
      const { error } = await supabase.rpc('recusar_chamado_claudinei', {
        p_chamado_id: selectedChamado.id,
        p_usuario_id: user!.id,
        p_motivo: rejectReason.trim(),
      })

      if (error) throw error

      toast.success('Chamado recusado e retornado para o Jurídico!')
      setIsRejectOpen(false)
      fetchChamados()
    } catch (error: any) {
      toast.error('Erro ao recusar chamado: ' + error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!isAuthorized) {
    return (
      <div className="flex flex-col items-center justify-center h-[50vh] text-center p-4">
        <AlertCircle className="w-12 h-12 text-muted-foreground mb-4" />
        <h2 className="text-xl font-medium">Acesso Restrito</h2>
        <p className="text-muted-foreground mt-1">
          Esta página é exclusiva para autorização de vales.
        </p>
      </div>
    )
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Autorização de Vales</h1>
        <p className="text-muted-foreground">
          Aprove ou recuse chamados do Jurídico antes de enviá-los para a diretoria.
        </p>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex justify-center items-center p-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : chamados.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center">
              <Check className="h-12 w-12 text-muted-foreground/50 mb-4" />
              <p className="text-lg font-medium text-muted-foreground">
                Nenhum chamado pendente de aprovação
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Chamado</TableHead>
                    <TableHead>PIA</TableHead>
                    <TableHead>Carro</TableHead>
                    <TableHead>Descrição</TableHead>
                    <TableHead>Anexos Internos</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {chamados.map((chamado) => {
                    const isLastViewed = lastViewedChamadoId === chamado.id
                    return (
                      <TableRow
                        key={chamado.id}
                        className={`transition-colors ${
                          isLastViewed
                            ? 'border-l-2 border-l-emerald-500 bg-emerald-500/[0.05] dark:border-l-emerald-400 dark:bg-emerald-500/[0.08]'
                            : ''
                        }`}
                      >
                        <TableCell>
                          <div className="flex flex-col gap-1 items-start">
                            <Link
                              to={`/dashboard/chamados/${chamado.id}`}
                              className="font-medium text-primary hover:underline transition-colors"
                            >
                              {chamado.titulo || chamado.id}
                            </Link>
                            {chamado.em_restricao && (
                              <div className="flex flex-col gap-0.5">
                                <Badge
                                  variant="outline"
                                  className="px-2 py-0.5 text-[10px] font-bold tracking-wider bg-amber-100 text-amber-900 border-amber-300 w-fit flex items-center gap-1"
                                >
                                  <ShieldAlert className="h-3 w-3 text-amber-700" />
                                  RESTRIÇÃO: {chamado.restricao_motivo || 'Em Restrição'}
                                </Badge>
                                {chamado.restricao_observacao && (
                                  <span
                                    className="text-[11px] text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 max-w-xs truncate"
                                    title={chamado.restricao_observacao}
                                  >
                                    Obs: {chamado.restricao_observacao}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-sm text-slate-700">
                          {chamado.pia || '-'}
                        </TableCell>
                        <TableCell>{chamado.carro || '-'}</TableCell>
                        <TableCell className="max-w-xs">
                          <p
                            className="text-sm text-muted-foreground truncate"
                            title={chamado.descricao}
                          >
                            {chamado.descricao || '-'}
                          </p>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            {(chamado.anexos_chamado_interno || []).map((anexo: any) => (
                              <button
                                key={anexo.id}
                                type="button"
                                onClick={() =>
                                  handleOpenDoc(
                                    anexo.arquivo_url,
                                    anexo.nome_arquivo || 'Documento',
                                    chamado.id,
                                  )
                                }
                                className="flex items-center gap-1 text-xs text-primary hover:underline text-left cursor-pointer"
                              >
                                <FileText className="h-3 w-3 shrink-0" />
                                <span className="truncate max-w-[150px]">{anexo.nome_arquivo}</span>
                              </button>
                            ))}
                            {(!chamado.anexos_chamado_interno ||
                              chamado.anexos_chamado_interno.length === 0) && (
                              <span className="text-xs text-muted-foreground">Nenhum anexo</span>
                            )}
                          </div>
                        </TableCell>{' '}
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="icon"
                                  className="text-green-600 border-green-200 hover:bg-green-50 hover:text-green-700"
                                  onClick={() => handleApproveClick(chamado)}
                                >
                                  <Check className="h-4 w-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>Aprovar</p>
                              </TooltipContent>
                            </Tooltip>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="icon"
                                  className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                                  onClick={() => handleRejectClick(chamado)}
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>Recusar</p>
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isApproveOpen} onOpenChange={setIsApproveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Aprovação</DialogTitle>
            <DialogDescription>
              Deseja aprovar este chamado? Ele será encaminhado para a diretoria.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setIsApproveOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleApproveSubmit} disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isRejectOpen} onOpenChange={setIsRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recusar Chamado</DialogTitle>
            <DialogDescription>
              Informe o motivo da recusa. O chamado será retornado para o Jurídico.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="rejectReasonClaudinei">Observação *</Label>
              <Textarea
                id="rejectReasonClaudinei"
                placeholder="Descreva o motivo da recusa..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsRejectOpen(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleRejectSubmit} disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar Recusa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DocumentViewerModal
        open={!!selectedDoc}
        onOpenChange={(open) => {
          if (!open) setSelectedDoc(null)
        }}
        url={selectedDoc?.url}
        title={selectedDoc?.title}
      />
    </div>
  )
}
