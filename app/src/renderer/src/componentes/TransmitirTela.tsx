import { AppWindow, Monitor } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FonteDeTela, Resultado } from '../../../compartilhado/api'
import { useVoz } from '../voz/contexto'
import { pedidoDeCaptura, type Qualidade } from '../voz/qualidade'
import { Dialogo } from './Dialogo'
import { EscolherQualidade } from './EscolherQualidade'
import { t } from '../../../compartilhado/idioma'

const SEM_AJUSTES = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 }

/** A imagem da fonte escolhida, com o som do computador. Nula se a pessoa desistir na janela do sistema. */
async function capturar(fonte: string | null, som: boolean, qualidade: Qualidade): Promise<{ tela: MediaStream; faltouSom: boolean } | null> {
  const { tela } = window.kymera
  const { sistema } = await window.kymera.infoApp()
  await tela.escolher(fonte, som)
  let imagem: MediaStream
  try {
    imagem = await navigator.mediaDevices.getDisplayMedia({
      video: pedidoDeCaptura(qualidade),
      // Sem `restrictOwnAudio`, quem está na chamada ouviria a própria voz de volta.
      audio: som && sistema === 'windows' && ({ ...SEM_AJUSTES, restrictOwnAudio: true } as MediaTrackConstraints)
    })
  } catch (erro) {
    if (erro instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(erro.name)) return null
    // Um Windows antigo, ou sem aparelho de som, ainda pode transmitir a imagem.
    if (!som || sistema !== 'windows') throw erro
    console.warn('Tela com som:', erro)
    const captura = await capturar(fonte, false, qualidade)
    return captura && { ...captura, faltouSom: true }
  }
  if (som && sistema === 'linux') {
    const nome = await tela.ligarSom()
    const aparelho = nome && (await procurarSom(nome))
    if (aparelho) {
      const doSistema = await navigator.mediaDevices.getUserMedia({ audio: { ...SEM_AJUSTES, deviceId: { exact: aparelho } } })
      for (const trilha of doSistema.getAudioTracks()) imagem.addTrack(trilha)
    }
  }
  return { tela: imagem, faltouSom: som && imagem.getAudioTracks().length === 0 }
}

/** A fonte de som acabou de ser criada, e o navegador leva um instante para vê-la. */
async function procurarSom(nome: string): Promise<string | undefined> {
  for (let i = 0; i < 15; i++) {
    const achado = (await navigator.mediaDevices.enumerateDevices()).find((a) => a.kind === 'audioinput' && a.label.includes(nome))
    if (achado) return achado.deviceId
    await new Promise((pronto) => setTimeout(pronto, 200))
  }
  return undefined
}

/** Escolhe a tela ou a janela e começa a transmitir. */
export function TransmitirTela({ aoFechar, aoFalhar }: { aoFechar: () => void; aoFalhar: (erro: string) => void }) {
  const { chamada, estado, escolhas } = useVoz()
  const { qualidade } = estado
  /** Indefinida enquanto carrega, e nula quando o sistema pergunta. */
  const [fontes, setFontes] = useState<FonteDeTela[] | null>()
  const [som, setSom] = useState(true)
  const [fonte, setFonte] = useState<string | null>(null)
  useEffect(() => {
    window.kymera.tela.fontes().then(
      (achadas) => {
        setFontes(achadas)
        setFonte(achadas?.[0]?.id ?? null)
      },
      (erro) => {
        console.error('Telas:', erro)
        setFontes([])
      }
    )
  }, [])

  const transmitir = async (): Promise<Resultado> => {
    try {
      const captura = await capturar(fonte, som, qualidade)
      if (captura) {
        void chamada.transmitir(captura.tela, { aoParar: () => void window.kymera.tela.desligarSom() })
        if (captura.faltouSom) aoFalhar(t('A tela está sendo transmitida, mas sem o som do computador.'))
      }
      return { ok: true }
    } catch (erro) {
      console.error('Transmitir:', erro)
      void window.kymera.tela.desligarSom()
      return { ok: false, erro: t('Não foi possível capturar a tela. Tente de novo.') }
    }
  }

  return (
    <Dialogo
      titulo={t('Transmitir a tela')}
      confirmar={fontes === null ? t('Escolher a tela') : t('Transmitir')}
      ocupado={fontes === undefined || fontes?.length === 0}
      aoConfirmar={transmitir}
      aoFechar={aoFechar}
    >
      {fontes === undefined && <p role="status">{t('Procurando as telas…')}</p>}
      {fontes === null && <p>{t('O seu sistema vai perguntar qual tela ou janela transmitir.')}</p>}
      {fontes?.length === 0 && <p>{t('Nenhuma tela foi encontrada.')}</p>}
      {fontes && fontes.length > 0 && (
        <fieldset className="fontes">
          <legend className="so-leitor">{t('O que transmitir')}</legend>
          {fontes.map((f) => (
            <label key={f.id}>
              <input type="radio" name="fonte" checked={f.id === fonte} onChange={() => setFonte(f.id)} />
              {f.imagem ? <img src={f.imagem} alt="" /> : <span className="sem-imagem" />}
              <span>
                {f.tipo === 'tela' ? <Monitor aria-hidden size={16} /> : <AppWindow aria-hidden size={16} />}
                {f.nome}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <EscolherQualidade
        de={t('da sua tela')}
        valor={qualidade}
        alturas={escolhas.alturas}
        semLimite={escolhas.semLimite}
        aoMudar={(q) => void chamada.mudarQualidade(q)}
      />
      <p className="dica">{t('Mais qualidade gasta mais internet. Dá para mudar durante a transmissão.')}</p>
      <label className="com-som">
        <input type="checkbox" checked={som} onChange={(e) => setSom(e.target.checked)} />
        <span>
          {t('Com o som do computador')}
          <small>{t('As vozes da chamada ficam de fora.')}</small>
        </span>
      </label>
    </Dialogo>
  )
}
