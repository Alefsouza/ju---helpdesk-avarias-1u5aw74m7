// E-mail automático: chamado FINALIZADO contendo 2 (dois) ou mais Vales ativos.
// Destino: alef.silva@viasudeste.com — para analisar se ambos os vales devem ser
// cobrados ou se algum deles deve ser cancelado.
//
// Padrão do projeto "Arquivo Via Sudeste" (57157): edge function
// enviar-email-chamado + nodemailer por SMTP office365:587 (secret EMAIL_CTB).
// Disparo NÃO-bloqueante (fire-and-forget): se o e-mail falhar, a finalização
// do chamado continua normalmente — erro só logado no console.
import { supabase } from '@/lib/supabase/client'
import { tipoDocumentoAnexo } from '@/services/emailService'

const DESTINATARIO_VALES = ['alef.silva@viasudeste.com']

interface ValeLinha {
  numero: number
  tipo: string
  parcelamento: string
  valorTotal: string
  referencias: string
}

export interface EmailValesFinalizadoPayload {
  chamadoId: string
  chamado: any
  finalizadoPorNome: string
}

function esc(s: any): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escAttr(s: any): string {
  return esc(s).replace(/"/g, '&quot;')
}

function formatarMoeda(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** '2026-10-01' → '10/2026' */
function formatarReferencia(dataRef: string): string {
  const iso = String(dataRef || '')
  const [ano, mes] = iso.split('-')
  if (!ano || !mes) return iso
  return `${mes}/${ano}`
}

function formatarDataHora(iso: string): string {
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return String(iso)
    return d.toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return String(iso)
  }
}

/**
 * Vales ativos identificados pelas parcelas em parcelas_vales: cada lote de
 * gravação (todas as parcelas com o mesmo criado_em) é UM vale — mesma lógica
 * do badge de parcelas (0.0.992). Lote só com parcelas ativas: parcela
 * cancelada não conta como vale.
 */
async function buscarValesPorLoteParcelas(chamadoId: string): Promise<ValeLinha[]> {
  const { data, error } = await supabase
    .from('parcelas_vales')
    .select('valor_parcela, data_referencia, criado_em')
    .eq('chamado_id', chamadoId)
    .eq('status', 'ativo')
    .order('data_referencia', { ascending: true })

  if (error) {
    // Sem permissão de leitura (ex.: finalização por perfil sem acesso à
    // tabela) ou erro pontual: segue com as outras fontes — nunca bloqueia.
    console.error('E-mail 2 vales: falha ao ler parcelas_vales:', error)
    return []
  }

  const lotes = new Map<string, any[]>()
  for (const p of data || []) {
    const key = String(p.criado_em || 'sem-lote')
    const arr = lotes.get(key) || []
    arr.push(p)
    lotes.set(key, arr)
  }

  const ordered = Array.from(lotes.values()).sort(
    (a, b) => new Date(a[0].criado_em || 0).getTime() - new Date(b[0].criado_em || 0).getTime(),
  )

  return ordered.map((lote, idx) => {
    const total = lote.reduce((acc: number, p: any) => acc + Number(p.valor_parcela || 0), 0)
    const refs = lote
      .map((p: any) => String(p.data_referencia || ''))
      .filter(Boolean)
      .sort()
    const primeira = refs[0] ? formatarReferencia(refs[0]) : '—'
    const ultima = refs.length > 1 ? formatarReferencia(refs[refs.length - 1]) : null
    return {
      numero: idx + 1,
      tipo: 'Autorização de Desconto',
      parcelamento: `${lote.length}x`,
      valorTotal: formatarMoeda(total),
      referencias: ultima ? `${primeira} → ${ultima}` : primeira,
    }
  })
}

/**
 * Vales identificados pelos anexos internos digitalizados (nome do arquivo com
 * Vale / Autorização de Desconto). Cada anexo vale = um documento de vale.
 */
async function buscarValesPorAnexosInternos(chamadoId: string): Promise<ValeLinha[]> {
  const { data, error } = await supabase
    .from('anexos_chamado_interno')
    .select('nome_arquivo, criado_em')
    .eq('chamado_id', chamadoId)
    .order('criado_em', { ascending: true })

  if (error) {
    console.error('E-mail 2 vales: falha ao ler anexos internos:', error)
    return []
  }

  const linhas: ValeLinha[] = []
  for (const a of data || []) {
    const tipo = tipoDocumentoAnexo(a.nome_arquivo || '')
    if (!tipo) continue
    linhas.push({
      numero: linhas.length + 1,
      tipo,
      parcelamento: '—',
      valorTotal: '—',
      referencias: '—',
    })
  }
  return linhas
}

function montarHtml(
  chamado: any,
  veiculo: string,
  finalizadoPor: string,
  finalizadoEmIso: string,
  vales: ValeLinha[],
  linkChamado: string,
): string {
  const qtdVales = vales.length
  const linhasChamado: Array<[string, string]> = [
    ['PIA', esc(chamado?.pia || '—')],
    ['Veículo', esc(veiculo)],
    ['OS', esc(chamado?.numero_os || '—')],
    ['Garagem', esc(chamado?.garagem || '—')],
    ['Finalizado por', esc(finalizadoPor)],
    ['Data/hora da finalização', esc(formatarDataHora(finalizadoEmIso))],
  ]

  const linhasVales = vales
    .map(
      (v) => `
        <tr>
          <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:13px;color:#111827;text-align:center;">${v.numero}</td>
          <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:13px;color:#111827;">${esc(v.tipo)}</td>
          <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:13px;color:#111827;text-align:center;">${esc(v.parcelamento)}</td>
          <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:13px;color:#111827;text-align:right;">${esc(v.valorTotal)}</td>
          <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:13px;color:#111827;text-align:center;">${esc(v.referencias)}</td>
        </tr>`,
    )
    .join('')

  return `
  <div style="margin:0;padding:0;background:#f3f4f6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:16px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="620" cellpadding="0" cellspacing="0" style="max-width:620px;width:100%;background:#ffffff;border-radius:8px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;">
          <tr>
            <td style="background:#b45309;padding:20px 24px;">
              <div style="font-size:18px;font-weight:bold;color:#ffffff;">⚠️ Chamado finalizado com ${qtdVales} Vales</div>
              <div style="font-size:13px;color:#fef3c7;margin-top:4px;">Helpdesk Avarias Via Sudeste</div>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 24px;">
              <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.6;">
                Um chamado foi finalizado contendo <strong>${qtdVales} (dois ou mais) vales</strong> — analise se ambos devem ser cobrados ou se um deles deve ser cancelado.
              </p>

              <div style="font-size:12px;font-weight:bold;color:#6b7280;letter-spacing:1px;text-transform:uppercase;margin:18px 0 8px 0;">Dados do chamado</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
                ${linhasChamado
                  .map(
                    ([rotulo, valor]) => `
                <tr>
                  <td width="40%" style="padding:7px 10px;border:1px solid #e5e7eb;background:#f9fafb;font-size:12px;font-weight:bold;color:#6b7280;text-transform:uppercase;letter-spacing:0.5px;">${rotulo}</td>
                  <td style="padding:7px 10px;border:1px solid #e5e7eb;font-size:13px;color:#111827;">${valor || '—'}</td>
                </tr>`,
                  )
                  .join('')}
              </table>

              <div style="font-size:12px;font-weight:bold;color:#6b7280;letter-spacing:1px;text-transform:uppercase;margin:18px 0 8px 0;">Vales encontrados</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
                <tr>
                  <th style="padding:8px 10px;border:1px solid #e5e7eb;background:#f9fafb;font-size:12px;color:#374151;text-align:center;">#</th>
                  <th style="padding:8px 10px;border:1px solid #e5e7eb;background:#f9fafb;font-size:12px;color:#374151;text-align:left;">Documento</th>
                  <th style="padding:8px 10px;border:1px solid #e5e7eb;background:#f9fafb;font-size:12px;color:#374151;text-align:center;">Parcelamento</th>
                  <th style="padding:8px 10px;border:1px solid #e5e7eb;background:#f9fafb;font-size:12px;color:#374151;text-align:right;">Valor total</th>
                  <th style="padding:8px 10px;border:1px solid #e5e7eb;background:#f9fafb;font-size:12px;color:#374151;text-align:center;">Referências</th>
                </tr>
                ${linhasVales}
              </table>

              <div style="margin:20px 0 8px 0;font-size:13px;font-weight:bold;color:#065F46;">✅ Ação solicitada</div>
              <ul style="margin:0 0 14px 0;padding-left:20px;font-size:13px;color:#374151;line-height:1.7;">
                <li>Abrir o chamado <a href="${escAttr(linkChamado)}" style="color:#065F46;font-weight:bold;">${esc(chamado?.titulo || 'PIA ' + (chamado?.pia || ''))}</a></li>
                <li>Confirmar se os vales são legítimos</li>
                <li>Se um deles for indevido, cancelar as parcelas do vale correspondente</li>
              </ul>
            </td>
          </tr>
          <tr>
            <td style="background:#f9fafb;padding:14px 24px;border-top:1px solid #e5e7eb;">
              <div style="font-size:11px;color:#9ca3af;line-height:1.5;">— Mensagem automática do sistema Helpdesk Avarias</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
  </div>`
}

function montarTexto(
  chamado: any,
  veiculo: string,
  finalizadoPor: string,
  finalizadoEmIso: string,
  vales: ValeLinha[],
  linkChamado: string,
): string {
  const linhasVales = vales
    .map(
      (v) =>
        `  #${v.numero} — ${v.tipo} | Parcelamento: ${v.parcelamento} | Valor total: ${v.valorTotal} | Referências: ${v.referencias}`,
    )
    .join('\n')

  return [
    `⚠️ Chamado finalizado com ${vales.length} Vales`,
    '',
    `Um chamado foi finalizado contendo ${vales.length} (dois ou mais) vales — analise se ambos devem ser cobrados ou se um deles deve ser cancelado.`,
    '',
    'Dados do chamado:',
    `  PIA: ${chamado?.pia || '—'}`,
    `  Veículo: ${veiculo}`,
    `  OS: ${chamado?.numero_os || '—'}`,
    `  Garagem: ${chamado?.garagem || '—'}`,
    `  Finalizado por: ${finalizadoPor}`,
    `  Data/hora da finalização: ${formatarDataHora(finalizadoEmIso)}`,
    '',
    'Vales encontrados:',
    linhasVales,
    '',
    '✅ Ação solicitada:',
    `  - Abrir o chamado: ${linkChamado}`,
    '  - Confirmar se os vales são legítimos',
    '  - Se um deles for indevido, cancelar as parcelas do vale correspondente',
    '',
    '— Mensagem automática do sistema Helpdesk Avarias',
  ].join('\n')
}

/**
 * Dispara o e-mail de chamado finalizado com 2+ vales (fire-and-forget).
 * Fonte dos vales: lotes de parcelas ativas em parcelas_vales (agrupados por
 * criado_em — mesmo critério do badge da 0.0.992) e, quando as parcelas ainda
 * não existem, os anexos internos de Vale/Autorização de Desconto. Com apenas
 * 1 vale NÃO envia. Erro é só logado — nunca quebra a finalização.
 */
export async function dispararEmailChamadoComVales(
  payload: EmailValesFinalizadoPayload,
): Promise<void> {
  try {
    const { chamadoId, chamado, finalizadoPorNome } = payload
    if (!chamadoId) return

    const valesPorParcelas = await buscarValesPorLoteParcelas(chamadoId)
    const valesPorAnexos = await buscarValesPorAnexosInternos(chamadoId)

    // Usa a fonte que identificou mais vales (parcelas têm o detalhe de
    // parcelamento/valor/referências; anexos cobrem o caso em que as parcelas
    // ainda não foram geradas — geradas só na aprovação 2/2 da diretoria).
    const vales =
      valesPorParcelas.length >= valesPorAnexos.length ? valesPorParcelas : valesPorAnexos
    if (vales.length < 2) return

    // Placa do veículo na frota (prefixo do chamado)
    let veiculo = String(chamado?.carro || '').trim() || '—'
    const prefixo = String(chamado?.carro || '').trim()
    if (prefixo) {
      const { data: frota } = await (supabase.from('frota_veiculos') as any)
        .select('placa')
        .eq('prefixo', prefixo)
        .maybeSingle()
      if (frota?.placa) veiculo = `${prefixo} — ${frota.placa}`
    }

    const finalizadoEmIso = new Date().toISOString()
    const finalizadoPor = finalizadoPorNome || '—'
    const linkChamado = `https://sinistro.viasudeste.com/dashboard/chamados/${chamadoId}`
    const piaTexto = chamado?.pia ? String(chamado.pia) : ''
    const assunto = `⚠️ Chamado finalizado com ${vales.length} Vales — analisar cobrança${
      piaTexto ? ` | PIA ${piaTexto}` : ''
    }`

    const html = montarHtml(chamado, veiculo, finalizadoPor, finalizadoEmIso, vales, linkChamado)
    const text = montarTexto(chamado, veiculo, finalizadoPor, finalizadoEmIso, vales, linkChamado)

    const { data: sessionData } = await supabase.auth.getSession()
    const token = sessionData.session?.access_token
    if (!token) {
      console.warn('E-mail de 2 vales não enviado: usuário sem sessão')
      return
    }

    const { error } = await supabase.functions.invoke('enviar-email-chamado', {
      body: {
        tipo: 'vales_finalizado',
        chamadoId,
        pia: piaTexto,
        assunto,
        html,
        text,
        destinatario: DESTINATARIO_VALES,
      },
      headers: { Authorization: `Bearer ${token}` },
    })
    if (error) throw error
  } catch (e) {
    console.error('Falha no e-mail de chamado finalizado com 2 vales:', e)
  }
}
