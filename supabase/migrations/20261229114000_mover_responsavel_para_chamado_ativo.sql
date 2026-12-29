-- Regra: na unificação de chamados, o responsável fica no chamado ATIVO;
-- o registro unificado (arquivo morto) fica SEM responsável.
-- Corrige casos existentes onde o responsável ficou preso no registro unificado.

-- Caso motivador: PIA 002122026/192 (carro 52108) — ativo 75356ef1-1477-49b5-817e-35daef5aa5a6
-- passa a ser da Beatriz Assunção (51d9ba77-1151-4b37-a356-a31b73796623),
-- que hoje está como responsável apenas no unificado ce088131-d0df-45e6-a00d-37e1d3b5323d.
UPDATE public.chamados
SET responsavel_id = '51d9ba77-1151-4b37-a356-a31b73796623'::uuid,
    atualizado_em = now()
WHERE id = '75356ef1-1477-49b5-817e-35daef5aa5a6'::uuid
  AND responsavel_id IS DISTINCT FROM '51d9ba77-1151-4b37-a356-a31b73796623'::uuid;

UPDATE public.chamados
SET responsavel_id = NULL,
    atualizado_em = now()
WHERE id = 'ce088131-d0df-45e6-a00d-37e1d3b5323d'::uuid
  AND status = 'unificado';

-- Demais PIAs: mover o responsável do(s) registro(s) unificado(s) para o chamado
-- ATIVO (status <> 'unificado') do mesmo PIA, e limpar do unificado.
DO $$
DECLARE
  r RECORD;
  v_ativo_id uuid;
  v_resp uuid;
BEGIN
  FOR r IN
    SELECT pia,
           (max(responsavel_id::text))::uuid AS resp_id
    FROM public.chamados
    WHERE pia IN (
      '003112026/086', -- carro 5189
      '002122026/018', -- carro 52078
      '002102026/086', -- carro 52126
      '002102026/002', -- carro 52828
      '002062026/222', -- carro 52002
      '003062026/015'  -- carro 52809
    )
      AND status = 'unificado'
      AND responsavel_id IS NOT NULL
    GROUP BY pia
  LOOP
    -- só age se houver exatamente UM chamado ativo (não unificado) no PIA
    SELECT id INTO v_ativo_id
    FROM public.chamados
    WHERE pia = r.pia
      AND status <> 'unificado';

    IF v_ativo_id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM public.chamados
         WHERE pia = r.pia AND status <> 'unificado' AND id <> v_ativo_id
       ) THEN
      v_resp := r.resp_id;

      IF v_resp IS NOT NULL THEN
        UPDATE public.chamados
        SET responsavel_id = v_resp,
            atualizado_em = now()
        WHERE id = v_ativo_id;
      END IF;

      UPDATE public.chamados
      SET responsavel_id = NULL,
          atualizado_em = now()
      WHERE pia = r.pia
        AND status = 'unificado'
        AND responsavel_id IS NOT NULL;
    END IF;
    -- ambíguo (nenhum ou vários ativos no PIA): NÃO mexe, fica para relatório
  END LOOP;
END $$;
