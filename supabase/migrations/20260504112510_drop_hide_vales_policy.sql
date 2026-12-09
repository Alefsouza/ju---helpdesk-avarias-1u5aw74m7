-- Remove a policy 'hide_vales_on_ticket_details' da tabela public.documentos.
--
-- Motivo: a policy escondia documentos do tipo 'Vale' com base no header
-- 'referer' (referer contendo '/dashboard/chamados/'). Em uma SPA o referrer
-- é fixo (a URL carregada), então o comportamento ficava preso à primeira
-- página visitada na sessão: a fila do Claudinei
-- (/dashboard/autorizacao-vales-claudinei) ficava vazia quando o app era
-- carregado a partir de uma URL de chamado.
--
-- O ocultamento de Vales na seção "Anexos e Documentos" do detalhe do chamado
-- já é feito no cliente (ChamadoDetalhes.tsx, desde a v0.0.982), então a
-- policy é redundante e só causava o falso negativo acima.

DROP POLICY IF EXISTS "hide_vales_on_ticket_details" ON public.documentos;
