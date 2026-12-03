import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

// Ranking de colisões para o sistema de Treinamento de Conscientização.
// Só agregados e dados de motorista (registro, nome, eventos, garagem).
// Autenticação: header x-treinamento-token (secret próprio, sem service role exposta).
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, x-treinamento-token, content-type',
}

const TOKEN =
  Deno.env.get('TREINAMENTO_TOKEN') || 'Pux7YbYiuboLedfim9_3-UgN83oAJKnFXosM23QnC6Ql_JYR'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

const isoOk = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'GET') return json({ error: 'metodo nao permitido' }, 405)

  if ((req.headers.get('x-treinamento-token') || '') !== TOKEN) {
    return json({ error: 'token invalido' }, 401)
  }

  try {
    const url = new URL(req.url)
    const fim = url.searchParams.get('fim') || new Date().toISOString().slice(0, 10)
    let inicio = url.searchParams.get('inicio') || ''
    if (!inicio) {
      const d = new Date(fim + 'T00:00:00Z')
      d.setUTCFullYear(d.getUTCFullYear() - 1)
      inicio = d.toISOString().slice(0, 10)
    }
    if (!isoOk(inicio) || !isoOk(fim))
      return json({ error: 'inicio e fim devem ser YYYY-MM-DD' }, 400)
    if (inicio > fim) return json({ error: 'inicio posterior a fim' }, 400)

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') || '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
      { auth: { persistSession: false } },
    )

    const [ranking, porMes] = await Promise.all([
      admin.rpc('treinamento_colisoes_ranking', { p_inicio: inicio, p_fim: fim }),
      admin.rpc('treinamento_colisoes_por_mes', { p_inicio: inicio, p_fim: fim }),
    ])

    if (ranking.error) throw new Error('ranking: ' + ranking.error.message)
    if (porMes.error) throw new Error('por_mes: ' + porMes.error.message)

    const base = (ranking.data || {}) as Record<string, unknown>
    return json({
      periodo: base.periodo || { inicio, fim },
      totais: base.totais || {},
      motoristas: base.motoristas || [],
      por_mes: porMes.data || [],
      gerado_em: new Date().toISOString(),
    })
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 502)
  }
})
