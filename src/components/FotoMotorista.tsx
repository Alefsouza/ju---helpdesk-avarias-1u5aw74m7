/**
 * FOTO DO MOTORISTA — círculo com zoom (28/12/2026 — pedido do dono).
 *
 * A foto oficial vive no sistema de Pagamentos (a mesma de Dashboard >
 * Transações de Pagamentos). O HelpDesk guarda uma cópia servida pelo próprio
 * Storage, obtida pela Edge Function `buscar-foto-colaborador`.
 *
 * Este componente é o MESMO nas duas telas (vistoria e anexos internos), para
 * o desenho ser idêntico: círculo, zoom-in ao passar o mouse, e ao clicar abre
 * a foto ampliada.
 *
 * Só apresentação e leitura: não grava nada.
 */
import { useEffect, useState } from 'react'
import { ImageOff, Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { supabase } from '@/lib/supabase/client'

/** Endereço da função que traz a foto (com cópia no Storage do HelpDesk). */
const FUNCAO_FOTO = 'buscar-foto-colaborador'

/** Só dígitos: '006853' e '6853' são o mesmo registro. */
const soDigitos = (v?: string | null) => String(v || '').replace(/\D/g, '')

/** Iniciais para quando o colaborador não tem foto. */
function iniciais(nome?: string | null): string {
  const partes = String(nome || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (partes.length === 0) return '?'
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase()
}

const cache = new Map<string, string | null>()

/**
 * Busca (uma vez por registro) o endereço da foto do colaborador.
 * Devolve `null` quando o colaborador não tem foto.
 */
export function useFotoColaborador(registro?: string | null) {
  const chave = soDigitos(registro)
  const [url, setUrl] = useState<string | null>(() => (chave ? (cache.get(chave) ?? null) : null))
  const [carregando, setCarregando] = useState(false)

  useEffect(() => {
    if (!chave) {
      setUrl(null)
      return
    }
    if (cache.has(chave)) {
      setUrl(cache.get(chave) ?? null)
      return
    }

    let cancelado = false
    setCarregando(true)

    const buscar = async () => {
      try {
        const { data, error } = await supabase.functions.invoke(
          `${FUNCAO_FOTO}?registro=${encodeURIComponent(chave)}`,
          { method: 'GET' },
        )
        if (cancelado) return
        if (error) {
          setUrl(null)
          return
        }
        const encontrada = data?.encontrada === true && typeof data?.foto_url === 'string'
        const endereco = encontrada ? (data.foto_url as string) : null
        cache.set(chave, endereco)
        setUrl(endereco)
      } catch {
        if (!cancelado) setUrl(null)
      } finally {
        if (!cancelado) setCarregando(false)
      }
    }

    buscar()
    return () => {
      cancelado = true
    }
  }, [chave])

  return { url, carregando }
}

/**
 * Círculo com a foto do motorista. Clique abre a foto ampliada.
 * Sem foto, mostra as iniciais — mesmo desenho do sistema de Pagamentos.
 */
export function FotoMotorista({
  registro,
  nome,
  tamanho = 48,
  className,
}: {
  registro?: string | null
  nome?: string | null
  /** Diâmetro em pixels. */
  tamanho?: number
  className?: string
}) {
  const { url, carregando } = useFotoColaborador(registro)
  const [zoom, setZoom] = useState(false)
  const [quebrou, setQuebrou] = useState(false)

  // Foto trocada no Pagamentos chega com endereço novo: se a atual falhar,
  // volta a buscar na próxima montagem em vez de ficar preso no erro.
  useEffect(() => {
    setQuebrou(false)
  }, [url])

  const mostra = url && !quebrou

  return (
    <>
      <button
        type="button"
        onClick={() => mostra && setZoom(true)}
        disabled={!mostra}
        title={mostra ? `Ver a foto de ${nome || 'motorista'}` : nome || 'Sem foto cadastrada'}
        aria-label={mostra ? `Ampliar foto de ${nome || 'motorista'}` : 'Sem foto cadastrada'}
        className={cn(
          'shrink-0 overflow-hidden rounded-full border border-slate-200 bg-slate-100',
          'flex items-center justify-center text-[11px] font-semibold text-slate-500',
          'transition-shadow',
          mostra
            ? 'cursor-zoom-in hover:ring-2 hover:ring-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500'
            : 'cursor-default',
          className,
        )}
        style={{ width: tamanho, height: tamanho }}
      >
        {mostra ? (
          <img
            src={url as string}
            alt={nome || 'Motorista'}
            className="h-full w-full object-cover"
            onError={() => setQuebrou(true)}
          />
        ) : carregando ? (
          <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
        ) : registro ? (
          iniciais(nome)
        ) : (
          <ImageOff className="h-4 w-4 text-slate-300" />
        )}
      </button>

      <Dialog open={zoom} onOpenChange={setZoom}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base">
              {registro ? `${registro} — ` : ''}
              {nome || 'Motorista'}
            </DialogTitle>
          </DialogHeader>
          <div className="flex items-center justify-center rounded-lg bg-slate-50 p-2">
            {mostra && (
              <img
                src={url as string}
                alt={nome || 'Motorista'}
                className="max-h-[70vh] w-auto max-w-full rounded-md object-contain shadow-sm"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
