-- Devolução de orçamento pela Secretaria Técnica para a fila da Manutenção
-- (Cursino => /os-manutencao, Leste/Sapopemba => /os-manutencao-leste).
-- A devolução é só entre Manutenção e Secretaria Técnica: o chamado NÃO muda de status.

ALTER TABLE public.documentos
  ADD COLUMN IF NOT EXISTS devolvido_manutencao boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS observacao_devolucao text,
  ADD COLUMN IF NOT EXISTS devolvido_em timestamptz,
  ADD COLUMN IF NOT EXISTS devolvido_por uuid;

-- Ação nova no histórico do chamado (mesma lista de 0.0.983 + a devolução)
ALTER TABLE public.historico_chamado
  DROP CONSTRAINT IF EXISTS historico_chamado_acao_check;

ALTER TABLE public.historico_chamado
  ADD CONSTRAINT historico_chamado_acao_check CHECK (acao = ANY (ARRAY[
    'criado'::text,
    'atribuido'::text,
    'respondido'::text,
    'finalizado'::text,
    'deletado'::text,
    'transferido'::text,
    'reaberto'::text,
    'pendente'::text,
    'recusado'::text,
    'recusou_chamado'::text,
    'remocao_manual_arquivos'::text,
    'Justificativa: Não Houve Orçamento'::text,
    'Aprovação Diretor'::text,
    'Reprovação Diretor'::text,
    'Roteamento Documentos'::text,
    'unificado'::text,
    'Devolvido para Manutenção'::text
  ]));
