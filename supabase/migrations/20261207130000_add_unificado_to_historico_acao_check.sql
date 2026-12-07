-- Estende a constraint historico_chamado_acao_check para aceitar também a ação 'unificado',
-- gravada pela edge function unificar-chamados (que hoje falha com non-2xx ao inserir o
-- histórico do chamado de origem).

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
    'unificado'::text
  ]));
