// FOTO DO COLABORADOR — ponte Pagamentos/Intranet -> HelpDesk (28/12/2026).
//
// Ordem das fontes:
//   1) cópia já guardada no HelpDesk (cache de 7 dias)
//   2) Pagamentos (coleção `fotos_colaboradores` do PocketBase, rota
//      somente-leitura /backend/v1/foto-colaborador)
//   3) Intranet (Supabase `viasudeste_conecta`,
//      `intranet_escala_programacao.foto_motorista`, só leitura)
//   4) Intranet — índice do bucket `fotos-funcionarios` (30/12/2026)
//      A tabela acima tem só 319 registros com foto, mas o bucket tem 4.284
//      arquivos, nomeados `<12 dígitos>_<timestamp>.<ext>` e terminando no
//      registro do funcionário (ex.: 010001004521_1793215510797.jpg).
//      Muitos colaboradores com foto ficavam só com as iniciais porque a
//      consulta à tabela não os encontrava.
//
// O registro tem duas formas: SEM zeros ('7726', usada pelo Pagamentos) e com
// 6 dígitos ('007726', usada nos nomes de arquivo). As duas são tentadas.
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
//   -> { encontrada: bool, foto_url?, origem?: 'cache'|'pagamentos'|'intranet'|'bucket' }

import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-api-key, x-client-info, content-type',
  'Access-Control-Max-Age': '86400',
}

/** Só dígitos: '006853' e '6853' precisam casar com o mesmo registro. */
const normalizar = (v: string) => String(v || '').replace(/\D/g, '')

/** Registro na forma usada nos nomes de arquivo: 6 dígitos. */
const registro6 = (v: string) => normalizar(v).padStart(6, '0').slice(-6)

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

/** Bucket da Intranet com as fotos oficiais dos funcionários. */
const BUCKET_FOTOS = 'fotos-funcionarios'

/**
 * Índice `registro (6 dígitos) -> caminho do arquivo mais novo`.
 * Montado uma vez e reaproveitado por 10 minutos: são ~4.300 nomes, custa
 * 5 requisições de listagem e evita repetir isso a cada foto pedida.
 */
type IndiceBucket = { mapa: Map<string, string>; montadoEm: number }
let indice: IndiceBucket | null = null
const VALIDADE_INDICE_MS = 10 * 60 * 1000

/** `<12 dígitos>_<timestamp>.<ext>` -> { registro: últimos 6, momento } */
function lerNomeDoArquivo(nome: string): { registro: string; momento: number } | null {
  const m = /^(\d{12})_(\d+)\.(jpe?g|png|webp)$/i.exec(nome)
  if (!m) return null
  return { registro: m[1].slice(-6), momento: Number(m[2]) || 0 }
}

async function montarIndice(baseIntra: string, keyIntra: string): Promise<Map<string, string>> {
  const mapa = new Map<string, string>()
  const PAGINA = 1000

  for (let offset = 0; offset < 20000; offset += PAGINA) {
    const rel = await fetch(`${baseIntra}/storage/v1/object/list/${BUCKET_FOTOS}`, {
      method: 'POST',
      headers: {
        apikey: keyIntra,
        Authorization: `Bearer ${keyIntra}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefix: '', limit: PAGINA, offset }),
    })
    if (!rel.ok) break

    const itens = await rel.json()
    if (!Array.isArray(itens) || itens.length === 0) break

    for (const item of itens) {
      const nome = String(item?.name || '')
      const info = lerNomeDoArquivo(nome)
      if (!info) continue

      const caminho = `${baseIntra}/storage/v1/object/public/${BUCKET_FOTOS}/${nome}`
      const atual = mapa.get(info.registro)

      // Fica com o arquivo mais novo (o nome carrega o momento da captura).
      if (!atual) {
        mapa.set(info.registro, caminho)
      } else {
        const momAtual = Number(/_(\d+)\./i.exec(atual.split('/').pop() || '')?.[1] || 0)
        if (info.momento > momAtual) mapa.set(info.registro, caminho)
      }
    }

    if (itens.length < PAGINA) break
  }

  return mapa
}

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

    const chaveFoto = registro6(registro)
    // '7726' e '007726' apontam para a mesma pessoa, mas cada fonte usa uma forma.
    const formasRegistro = [...new Set([String(Number(chaveFoto)), chaveFoto])]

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
    //    A tabela tem registros gravados antes desta correção com 4 dígitos
    //    ('4769' x '004769'), então procura nas duas formas e fica com a
    //    leitura mais recente. Nada é apagado.
    const chavesCache = [...new Set([chaveFoto, ...formasRegistro])]
    const { data: caches } = await supabase
      .from('colaborador_fotos')
      .select('registro, foto_url, atualizado_em')
      .in('registro', chavesCache)
      .order('atualizado_em', { ascending: false })
      .limit(1)

    const cache = caches?.[0] || null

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
    const tokenPag = Deno.env.get('FOTOS_PAGAMENTOS_TOKEN') || mapa['fotos_pagamentos_token'] || ''

    if (basePag && tokenPag) {
      // O Pagamentos procura pelo registro SEM zeros à esquerda ('7726'); os
      // nomes de arquivo da Intranet usam 6 dígitos. Tentar as duas formas
      // evita o 404 desnecessário.
      for (const alvoReg of formasRegistro) {
        if (bytes) break
        const alvo = `${basePag.replace(/\/$/, '')}/backend/v1/foto-colaborador?registro=${alvoReg}`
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
    }

    const baseIntra = (mapa['fotos_intranet_url'] || '').replace(/\/$/, '')
    const keyIntra = mapa['fotos_intranet_apikey'] || ''

    // 3) Intranet — tabela da escala (quando ela tem a foto)
    if (!bytes && baseIntra && keyIntra) {
      try {
        const filtros = formasRegistro.map((f) => `eq.${f}`)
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

    // 4) Intranet — índice do bucket de fotos (a tabela acima é incompleta)
    if (!bytes && baseIntra && keyIntra) {
      try {
        const vencido = !indice || Date.now() - indice.montadoEm > VALIDADE_INDICE_MS
        if (vencido) {
          const mapaNovo = await montarIndice(baseIntra, keyIntra)
          // Só troca se veio índice de verdade (evita zerar por falha momentânea)
          if (mapaNovo.size > 0) indice = { mapa: mapaNovo, montadoEm: Date.now() }
        }

        const endereco = indice?.mapa.get(chaveFoto)
        if (endereco) {
          const img = await fetch(endereco)
          if (img.ok) {
            bytes = new Uint8Array(await img.arrayBuffer())
            tipo = img.headers.get('content-type') || 'image/jpeg'
            origem = 'bucket'
          }
        }
      } catch (err) {
        console.error('Falha ao consultar o bucket de fotos:', err)
      }
    }

    if (!bytes) {
      if (cache?.foto_url) {
        return json({ encontrada: true, foto_url: cache.foto_url, origem: 'cache' })
      }
      return json({ encontrada: false }, 200)
    }

    // 5) Guarda a cópia no Storage do HelpDesk (bucket público `perfil_fotos`).
    const ext = tipo.includes('png') ? 'png' : 'jpg'
    const caminho = `colaboradores/${chaveFoto}.${ext}`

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
        { registro: chaveFoto, foto_url: fotoUrl, atualizado_em: new Date().toISOString() },
        { onConflict: 'registro' },
      )

    return json({ encontrada: true, foto_url: fotoUrl, origem })
  } catch (err) {
    console.error('buscar-foto-colaborador:', err)
    return json({ encontrada: false, error: 'Erro inesperado' }, 200)
  }
})
