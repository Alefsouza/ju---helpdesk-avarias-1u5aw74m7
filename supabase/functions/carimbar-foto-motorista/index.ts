// FOTO DO MOTORISTA NO PDF DO ESPELHO DE DANOS (28/12/2026 — dono).
//
// Recebe o PDF já gerado pelo `gerar-pdf` e a foto do colaborador, e devolve
// o MESMO PDF com uma página "Foto do Motorista" (foto + nome + registro).
//
// Por que uma função separada: o `gerar-pdf` é usado por vale, IDO e espelho,
// e está funcionando. Aqui nada dele é alterado — se esta etapa falhar, o
// espelho já foi salvo e continua válido.
//
// POST { pdf_url, foto_url, registro?, nome?, dry_run? }
//   -> { success, url } | { success: false, error }
//   Com dry_run: não grava nada, só confirma que conseguiu abrir os dois.

import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { PDFDocument, rgb, StandardFonts } from 'npm:pdf-lib@1.17.1'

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
    const { pdf_url, foto_url, registro, nome, dry_run } = await req.json()
    if (!pdf_url || !foto_url)
      return json({ success: false, error: 'pdf_url e foto_url são obrigatórios' }, 400)

    // 1) baixa o PDF e a foto
    const [pdfRes, fotoRes] = await Promise.all([fetch(pdf_url), fetch(foto_url)])
    if (!pdfRes.ok) return json({ success: false, error: `PDF não abriu (${pdfRes.status})` })
    if (!fotoRes.ok) return json({ success: false, error: `Foto não abriu (${fotoRes.status})` })

    const pdfBytes = new Uint8Array(await pdfRes.arrayBuffer())
    const fotoBytes = new Uint8Array(await fotoRes.arrayBuffer())
    const fotoTipo = fotoRes.headers.get('content-type') || 'image/jpeg'

    // 2) abre o PDF
    const pdfDoc = await PDFDocument.load(pdfBytes)
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

    // 3) foto numa página própria, no fim — não encosta no texto do espelho
    const page = pdfDoc.addPage()
    const { width, height } = page.getSize()
    const marginX = 50

    let y = height - 60
    page.drawText('Foto do Motorista', { x: marginX, y, size: 18, font: bold, color: rgb(0, 0, 0) })
    y -= 24
    page.drawText(`Nome: ${nome || '-'}`, { x: marginX, y, size: 12, font, color: rgb(0, 0, 0) })
    y -= 18
    page.drawText(`Registro: ${registro || '-'}`, {
      x: marginX,
      y,
      size: 12,
      font,
      color: rgb(0, 0, 0),
    })
    y -= 24

    // aceita JPEG e PNG (o Pagamentos manda JPEG; a Intranet pode mandar PNG)
    let img
    if (fotoTipo.includes('png') || foto_url.toLowerCase().includes('.png')) {
      img = await pdfDoc.embedPng(fotoBytes)
    } else {
      try {
        img = await pdfDoc.embedJpg(fotoBytes)
      } catch (_) {
        img = await pdfDoc.embedPng(fotoBytes)
      }
    }

    const dims = img.scaleToFit(width - marginX * 2, height - y - 80)
    page.drawImage(img, {
      x: marginX + (width - marginX * 2 - dims.width) / 2,
      y: y - dims.height,
      width: dims.width,
      height: dims.height,
    })

    const carimbado = await pdfDoc.save()
    if (dry_run) {
      return json({
        success: true,
        dry_run: true,
        paginas: pdfDoc.getPageCount(),
        bytes: carimbado.byteLength,
      })
    }

    // 4) grava por cima do mesmo arquivo (o link do documento não muda)
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const marca = '/storage/v1/object/public/'
    const pos = pdf_url.indexOf(marca)
    if (pos < 0) return json({ success: false, error: 'pdf_url não é do Storage' }, 400)

    const resto = pdf_url.slice(pos + marca.length).split('?')[0]
    const barra = resto.indexOf('/')
    const bucket = resto.slice(0, barra)
    const caminho = resto.slice(barra + 1)

    const { error: upErr } = await supabase.storage
      .from(bucket)
      .upload(caminho, carimbado, { contentType: 'application/pdf', upsert: true })

    if (upErr) return json({ success: false, error: `Falha ao gravar: ${upErr.message}` }, 200)

    return json({ success: true, url: pdf_url, paginas: pdfDoc.getPageCount() })
  } catch (err) {
    console.error('carimbar-foto-motorista:', err)
    return json({ success: false, error: String(err) }, 200)
  }
})
