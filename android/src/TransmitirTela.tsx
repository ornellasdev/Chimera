import { useEffect, useRef } from 'react'
import { useVoz } from '@app/renderer/src/voz/contexto'
import { capturarTela, daParaTransmitir } from './tela'
import { t } from '@app/compartilhado/idioma'

/** No celular, quem pergunta o que transmitir é o próprio Android. */
export function TransmitirTela({ aoFechar, aoFalhar }: { aoFechar: () => void; aoFalhar: (erro: string) => void }) {
  const { chamada, estado } = useVoz()
  const { qualidade } = estado
  const pediu = useRef(false)
  useEffect(() => {
    if (pediu.current) return
    pediu.current = true
    const transmitir = async () => {
      if (!daParaTransmitir()) return aoFalhar(t('Atualize o "Android System WebView" na Play Store para transmitir a tela.'))
      const captura = await capturarTela(qualidade)
      if (!captura) return
      try {
        await chamada.transmitir(captura.tela, { aoParar: captura.parar, aoMudarCaptura: captura.mudar })
      } catch (erro) {
        captura.parar()
        throw erro
      }
    }
    transmitir()
      .catch((erro) => {
        console.error('Transmitir:', erro)
        aoFalhar(t('Não foi possível capturar a tela. Tente de novo.'))
      })
      .finally(aoFechar)
  }, [chamada, qualidade, aoFechar, aoFalhar])
  return null
}
