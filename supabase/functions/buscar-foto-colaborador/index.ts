// FOTO DO COLABORADOR — ponte Pagamentos/Intranet -> HelpDesk (28/12/2026).
//
// Ordem das fontes:
//   1) cópia já guardada no HelpDesk (cache de 7 dias)
//   2) Pagamentos (coleção `fotos_colaboradores` do PocketBase, rota
//      somente-leitura /backend/v1/foto-colaborador)
//   3) Intranet (Supabase `viasudeste_conecta`,
//      `intranet_escala_programacao.foto_motorista`, só leitura)
//
// A foto encontrada é COPIADA para o Storage do HelpDesk, então a tela da
// vistoria nunca depende de login nem de rede entre sistemas.
// Nada é gravado no Pagamentos nem na Intranet.
//
// CORS: o cliente do Supabase manda os cabeçalhos `apikey` e `authorization`,
// então AMBOS precisam estar liberados — com isso errado o navegador bloqueia
// a chamada antes de ela sair (o círculo ficava só com as iniciais).
//
// GET/POST /functions/v1/buscar-foto-colaborador?registro=12345
//   -> { encontrada: bool, foto_url?, origem?: 'cache'|'pagamentos'|'intranet' }

import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, apikey, x-api-key, x-client-info, content-type',
  'Access-Control-Max-Age': '86400',
}

/** Só dígitos: '006853' e '6853' precisam casar com o mesmo registro. */
const normalizar = (v: string) => String(v || '').replace(/\D/g, '')

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const url = new URL(req.url)
    let registro = normalizar(url.searchParams.get('registro') || '')
    if (!registro && req.method === 'POST') {
      const body = await req.json().catch(() => ({}))
      registro = normalizar((body as any)?.registro || '')
    }
    if (!registro) return json({ error: 'Informe o registro' }, 400)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    // Configuração das fontes: tabela restrita ao service role.
    const { data: cfg } = await supabase
      .from('integracao_config')
      .select('chave, valor')
      .in('chave', [
        'fotos_pagamentos_url',
        'fotos_pagamentos_token',
        'fotos_intranet_url',
        'fotos_intranet_apikey',
      ])

    const mapa: Record<string, string> = {}
    for (const linha of cfg || []) mapa[linha.chave] = linha.valor

    // 1) Cópia recente (7 dias): responde sem sair para a rede.
    const { data: cache } = await supabase
      .from('colaborador_fotos')
      .select('registro, foto_url, atualizado_em')
      .eq('registro', registro)
      .maybeSingle()

    if (cache?.foto_url) {
      const idadeMs = Date.now() - new Date(cache.atualizado_em).getTime()
      if (idadeMs < 7 * 24 * 60 * 60 * 1000) {
        return json({ encontrada: true, foto_url: cache.foto_url, origem: 'cache' })
      }
    }

    let bytes: Uint8Array | null = null
    let tipo = 'image/jpeg'
    let origem = ''

    // 2) Pagamentos
    const basePag = Deno.env.get('FOTOS_PAGAMENTOS_URL') || mapa['fotos_pagamentos_url'] || ''
    const tokenPag =
      Deno.env.get('FOTOS_PAGAMENTOS_TOKEN') || mapa['fotos_pagamentos_token'] || ''

    if (basePag && tokenPag) {
      const alvo = `${basePag.replace(/\/$/, '')}/backend/v1/foto-colaborador?registro=${registro}`
      for (let tentativa = 0; tentativa < 2 && !bytes; tentativa++) {
        try {
          const r = await fetch(alvo, { headers: { 'X-Helpdesk-Token': tokenPag } })
          if (r.ok) {
            bytes = new Uint8Array(await r.arrayBuffer())
            tipo = r.headers.get('content-type') || 'image/jpeg'
            origem = 'pagamentos'
          } else if (r.status !== 404) {
            await new Promise((ok) => setTimeout(ok, 800))
          } else {
            break
          }
        } catch (_) {
          await new Promise((ok) => setTimeout(ok, 800))
        }
      }
    }

    // 3) Intranet (quando o Pagamentos não tem)
    const baseIntra = mapa['fotos_intranet_url'] || ''
    const keyIntra = mapa['fotos_intranet_apikey'] || ''

    if (!bytes && baseIntra && keyIntra) {
      try {
        const filtros = [`eq.${registro}`, `eq.${registro.padStart(6, '0')}`]
        for (const f of filtros) {
          const q =
            `${baseIntra}/rest/v1/intranet_escala_programacao` +
            `?select=foto_motorista&registro_motorista=${f}` +
            `&foto_motorista=not.is.null&limit=1`
          const r = await fetch(q, {
            headers: { apikey: keyIntra, Authorization: `Bearer ${keyIntra}` },
          })
          if (!r.ok) continue
          const linhas = await r.json()
          const endereco = Array.isArray(linhas) ? linhas[0]?.foto_motorista : null
          if (!endereco) continue

          const img = await fetch(endereco)
          if (img.ok) {
            bytes = new Uint8Array(await img.arrayBuffer())
            tipo = img.headers.get('content-type') || 'image/jpeg'
            origem = 'intranet'
            break
          }
        }
      } catch (err) {
        console.error('Falha ao buscar na Intranet:', err)
      }
    }

    if (!bytes) {
      if (cache?.foto_url) {
        return json({ encontrada: true, foto_url: cache.foto_url, origem: 'cache' })
      }
      return json({ encontrada: false }, 200)
    }

    // 4) Guarda a cópia no Storage do HelpDesk (bucket público `perfil_fotos`).
    const ext = tipo.includes('png') ? 'png' : 'jpg'
    const caminho = `colaboradores/${registro}.${ext}`

    const { error: upErr } = await supabase.storage
      .from('perfil_fotos')
      .upload(caminho, bytes, { contentType: tipo, upsert: true })

    if (upErr) {
      console.error('Falha ao guardar a cópia da foto:', upErr)
      return json({ encontrada: false, error: 'Falha ao guardar a foto' }, 200)
    }

    const { data: pub } = supabase.storage.from('perfil_fotos').getPublicUrl(caminho)
    const fotoUrl = `${pub.publicUrl}?v=${Date.now()}`

    await supabase
      .from('colaborador_fotos')
      .upsert(
        { registro, foto_url: fotoUrl, atualizado_em: new Date().toISOString() },
        { onConflict: 'registro' },
      )

    return json({ encontrada: true, foto_url: fotoUrl, origem })
  } catch (err) {
    console.error('buscar-foto-colaborador:', err)
    return json({ encontrada: false, error: 'Erro inesperado' }, 200)
  }
})
