import { useState, useEffect, useMemo } from 'react'
import { supabase } from '@/lib/supabase/client'
import { useAuth } from '@/hooks/use-auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Search, X, Check, Loader2 } from 'lucide-react'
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
import { toast } from 'sonner'
import { format } from 'date-fns'
import { Link } from 'react-router-dom'
import { buscarChamadosComParcelaExportada } from '@/services/valesExportadosService'

const stripAccents = (str: string): string =>
  str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

const ALEX_VALE_KEYWORDS = ['vale', 'autorizacao', 'escaneado']

// Diretoria já aprovou 2/2 (duas entradas com status de aprovado no array)?
const diretoriaAprovou2de2 = (aprovacoes: any): boolean => {
  let lista: any[] = []
  if (Array.isArray(aprovacoes)) {
    lista = aprovacoes
  } else if (typeof aprovacoes === 'string') {
    try {
      lista = JSON.parse(aprovacoes || '[]')
    } catch {
      return false
    }
  }
  return lista.filter((a: any) => a?.acao === 'aprovado' || !a?.acao).length >= 2
}

const hasAlexValeAttachment = (anexos: any[]): boolean => {
  if (!Array.isArray(anexos)) return false
  return anexos.some((anexo) => {
    const nome = stripAccents(anexo?.nome_arquivo || '')
    return ALEX_VALE_KEYWORDS.some((kw) => nome.includes(kw))
  })
}

export function ValesAprovacaoAlex() {
  const { user, profile } = useAuth()
  const [chamados, setChamados] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [isApproveOpen, setIsApproveOpen] = useState(false)
  const [selectedChamado, setSelectedChamado] = useState<any>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isRejectOpen, setIsRejectOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [searchTerm, setSearchTerm] = useState('')

  const fetchChamados = async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('chamados')
      .select(
        `id, titulo, criado_em, atualizado_em, responsavel_id, usuario_id, status_aprovacao_alex, status_aprovacao_claudinei, status_interno, status, aprovacoes_diretoria, registro_motorista, nome_motorista, data_ocorrencia, formularios_espelho_danos!formularios_espelho_danos_chamado_id_fkey ( registro_motorista, nome_motorista, data ), anexos_chamado_interno!anexos_chamado_interno_chamado_id_fkey ( id, nome_arquivo )`,
      )
      .eq('status', 'finalizado')
      .eq('status_aprovacao_alex', 'pendente')
      .order('atualizado_em', { ascending: false })

    if (error) {
      toast.error('Erro ao buscar chamados')
      setLoading(false)
      return
    }

    const filtered = (data || []).filter(
      (c: any) =>
        c.status_aprovacao_claudinei !== 'aprovado' &&
        hasAlexValeAttachment(c.anexos_chamado_interno),
    )

    // Regra de cobrança concluída: chamado com parcela de vale já exportada
    // pelo DP (data_referencia anterior ao mês corrente) NÃO volta para esta
    // fila, nem mesmo re-finalizado/reaberto/unificado. Aproveitamos para
    // limpar o 'pendente' residual desses chamados (idempotente).
    const idsExportados = await buscarChamadosComParcelaExportada(filtered.map((c: any) => c.id))

    if (idsExportados === null) {
      // Falha de leitura das parcelas: não bloqueia a fila por um erro nosso.
      setChamados(filtered)
      setLoading(false)
      return
    }

    const limpezaStatus = filtered
      .filter((c: any) => idsExportados.has(c.id) && c.status_aprovacao_alex === 'pendente')
      .map((c: any) => c.id)

    if (limpezaStatus.length > 0) {
      supabase
        .from('chamados')
        .update({ status_aprovacao_alex: 'aprovado' })
        .in('id', limpezaStatus)
        .then(() => {})
    }

    setChamados(filtered.filter((c: any) => !idsExportados.has(c.id)))
    setLoading(false)
  }

  useEffect(() => {
    fetchChamados()
  }, [])

  const handleApproveClick = (chamado: any) => {
    setSelectedChamado(chamado)
    setIsApproveOpen(true)
  }

  const handleApproveSubmit = async () => {
    if (!selectedChamado) return
    setIsSubmitting(true)

    try {
      // Se a diretoria já aprovou 2/2, NÃO rebaixar status_aprovacao para
      // 'aprovacao_parcial' — manter 'aprovado' (aprovação já concluída não
      // pode ser desfeita por refinalização/reabertura).
      const diretoriaJaAprovou = diretoriaAprovou2de2(selectedChamado.aprovacoes_diretoria)

      const { error } = await supabase
        .from('chamados')
        .update({
          status_aprovacao_alex: 'aprovado',
          status_aprovacao: diretoriaJaAprovou ? 'aprovado' : 'aprovacao_parcial',
          status_interno: null,
          atualizado_em: new Date().toISOString(),
        })
        .eq('id', selectedChamado.id)

      if (error) throw error

      const firstName = profile?.nome_completo?.split(' ')[0] || 'Usuário'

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
      toast.error('Informe a observação da rejeição')
      return
    }

    setIsSubmitting(true)

    try {
      const rejectFirstName = profile?.nome_completo?.split(' ')[0] || 'Usuário'

      const { data: historico } = await supabase
        .from('historico_chamado')
        .select('usuario_id, acao, criado_em')
        .eq('chamado_id', selectedChamado.id)
        .order('criado_em', { ascending: false })

      const lastCollaborator = historico?.find(
        (h) => h.usuario_id !== user!.id && h.acao !== 'finalizado',
      )

      const restoreResponsavelId =
        lastCollaborator?.usuario_id || selectedChamado.responsavel_id || selectedChamado.usuario_id

      const { error } = await supabase
        .from('chamados')
        .update({
          status: 'em_andamento',
          status_aprovacao_alex: 'rejeitado',
          responsavel_id: restoreResponsavelId,
          atualizado_em: new Date().toISOString(),
        })
        .eq('id', selectedChamado.id)

      if (error) throw error

      await supabase.from('mensagens_internas_chamado').insert({
        chamado_id: selectedChamado.id,
        usuario_id: user!.id,
        mensagem: `[Chamado Desaprovado por ${rejectFirstName}] ${rejectReason.trim()}`,
      })

      await supabase.from('historico_chamado').insert({
        chamado_id: selectedChamado.id,
        usuario_id: user!.id,
        acao: 'reaberto',
        detalhes: `Chamado desaprovado por ${rejectFirstName}. Motivo: ${rejectReason.trim()}`,
      })

      await supabase.from('notificacoes').insert({
        usuario_id: restoreResponsavelId,
        titulo: 'Chamado Reaberto',
        mensagem: `O chamado "${selectedChamado.titulo}" foi reaberto por ${rejectFirstName}. Motivo: ${rejectReason.trim()}`,
        link: `/dashboard/chamados/${selectedChamado.id}`,
      })

      toast.success('Chamado rejeitado e reaberto com sucesso!')
      setIsRejectOpen(false)
      fetchChamados()
    } catch (error: any) {
      toast.error('Erro ao rejeitar chamado: ' + error.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const getDriverData = (chamado: any) => {
    const espelhoData = Array.isArray(chamado.formularios_espelho_danos)
      ? chamado.formularios_espelho_danos[0]
      : chamado.formularios_espelho_danos

    if (!espelhoData) {
      return { registro: '-', nome: '-' }
    }

    return {
      registro: espelhoData.registro_motorista || '-',
      nome: espelhoData.nome_motorista || '-',
    }
  }

  const filteredChamados = useMemo(() => {
    if (!searchTerm.trim()) return chamados
    const term = searchTerm.trim().toLowerCase()
    return chamados.filter((chamado) => {
      const driver = getDriverData(chamado)
      const titulo = (chamado.titulo || '').toLowerCase()
      const registro = (driver.registro || '').toLowerCase()
      const nome = (driver.nome || '').toLowerCase()
      return titulo.includes(term) || registro.includes(term) || nome.includes(term)
    })
  }, [chamados, searchTerm])

  const getOccurrenceDate = (chamado: any) => {
    if (chamado.data_ocorrencia) {
      return format(new Date(chamado.data_ocorrencia + 'T12:00:00'), 'dd/MM/yyyy')
    }

    const espelhoData = Array.isArray(chamado.formularios_espelho_danos)
      ? chamado.formularios_espelho_danos[0]
      : chamado.formularios_espelho_danos

    if (espelhoData?.data) {
      return format(new Date(espelhoData.data + 'T12:00:00'), 'dd/MM/yyyy')
    }

    return '-'
  }

  return (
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
          <div className="p-4 border-b">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Buscar por chamado, registro ou motorista..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 pr-9"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label="Limpar busca"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}
        {!loading && chamados.length > 0 && filteredChamados.length === 0 && (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <Search className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <p className="text-lg font-medium text-muted-foreground">
              Nenhum chamado encontrado para "{searchTerm}"
            </p>
            <Button variant="outline" size="sm" className="mt-4" onClick={() => setSearchTerm('')}>
              Limpar busca
            </Button>
          </div>
        )}
        {!loading && chamados.length > 0 && filteredChamados.length > 0 && (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Chamado</TableHead>
                  <TableHead>Registro do Motorista</TableHead>
                  <TableHead>Nome do Motorista</TableHead>
                  <TableHead>Data da Ocorrência</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredChamados.map((chamado) => {
                  const driver = getDriverData(chamado)
                  return (
                    <TableRow key={chamado.id}>
                      <TableCell>
                        <Link
                          to={`/dashboard/chamados/${chamado.id}`}
                          className="font-medium text-primary hover:underline transition-colors"
                        >
                          {chamado.titulo || chamado.id}
                        </Link>
                      </TableCell>
                      <TableCell>{driver.registro}</TableCell>
                      <TableCell>{driver.nome}</TableCell>
                      <TableCell>{getOccurrenceDate(chamado)}</TableCell>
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
                              <p>Desaprovar</p>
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
            <DialogTitle>Desaprovar Chamado</DialogTitle>
            <DialogDescription>
              Informe o motivo da rejeição. O chamado será reaberto e o colaborador será notificado.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="rejectReasonAlex">Observação *</Label>
              <Textarea
                id="rejectReasonAlex"
                placeholder="Descreva o motivo da rejeição..."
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
              Confirmar Rejeição
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
