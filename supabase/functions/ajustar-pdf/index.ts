// AJUSTAR PDF — reduzir páginas (28/12/2026, uso de manutenção).
//
// Serve para DESFAZER um carimbo: um PDF que ganhou página(s) no fim volta ao
// número original de páginas. Só mexe no arquivo indicado, no Storage.
//
// POST { pdf_url, manter_paginas }

import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { PDFDocument } from 'npm:pdf-lib@1.17.1'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const { pdf_url, manter_paginas } = await req.json()
    const limite = Number(manter_paginas) || 0
    if (!pdf_url || limite <= 0)
      return json({ error: 'pdf_url e manter_paginas são obrigatórios' }, 400)

    const r = await fetch(pdf_url)
    if (!r.ok) return json({ error: `PDF não abriu (${r.status})` }, 400)

    const pdfDoc = await PDFDocument.load(new Uint8Array(await r.arrayBuffer()))
    const antes = pdfDoc.getPageCount()
    while (pdfDoc.getPageCount() > limite) pdfDoc.removePage(pdfDoc.getPageCount() - 1)
    const bytes = await pdfDoc.save()

    const marca = '/storage/v1/object/public/'
    const pos = pdf_url.indexOf(marca)
    if (pos < 0) return json({ error: 'pdf_url não é do Storage' }, 400)
    const resto = pdf_url.slice(pos + marca.length).split('?')[0]
    const barra = resto.indexOf('/')
    const bucket = resto.slice(0, barra)
    const caminho = resto.slice(barra + 1)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )
    const { error } = await supabase.storage
      .from(bucket)
      .upload(caminho, bytes, { contentType: 'application/pdf', upsert: true })
    if (error) return json({ error: error.message }, 200)

    return json({ success: true, paginas_antes: antes, paginas_agora: pdfDoc.getPageCount() })
  } catch (err) {
    console.error('ajustar-pdf:', err)
    return json({ error: String(err) }, 200)
  }
})
