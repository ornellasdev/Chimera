import { useEffect, useRef } from 'react'
import { useVoz, type JanelinhaDoSistema } from '@app/renderer/src/voz/contexto'
import { celular } from './motor/celular'
import { t } from '@app/compartilhado/idioma'

/** No celular, é o Kymera inteiro que encolhe para uma janela pequena, por cima dos outros aplicativos. */
export const janelinhaDoAndroid: JanelinhaDoSistema = {
  abrir: (tamanho) => celular.abrirJanelinha(tamanho),
  aoFechar(avisar) {
    const ouvinte = celular.addListener('janelinhaFechou', avisar)
    return () => void ouvinte.then((o) => o.remove())
  }
}

/** Enquanto a janela pequena está aberta, só a transmissão aparece. */
export function Janelinha() {
  const { janelinha, estado } = useVoz()
  const video = useRef<HTMLVideoElement>(null)
  const imagem = janelinha === null ? null : (estado.telas.get(janelinha) ?? null)
  useEffect(() => {
    if (video.current) video.current.srcObject = imagem
  }, [imagem])
  if (janelinha === null) return null
  return (
    <div className="janelinha">
      {imagem ? <video ref={video} autoPlay playsInline muted aria-label={t('Transmissão')} /> : <p role="status">{t('A transmissão acabou.')}</p>}
    </div>
  )
}
