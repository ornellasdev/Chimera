import { useState } from 'react'
import type { CopiaNaTela, Resultado, SaveNaTela } from '../../../compartilhado/api'
import { formatarMomento, formatarTamanho } from '../formato'
import { copiasDeFora } from '../useSaves'
import { Dialogo } from './Dialogo'
import { t } from '../../../compartilhado/idioma'

const AVISO_DA_STEAM = t('Se a Steam perguntar qual save usar, escolha o deste computador.')
const DAQUI = 'daqui'

interface PropsDaEscolha {
  save: SaveNaTela
  daSteam: boolean
  /** Abre o jogo depois da escolha. */
  aoJogar?: () => Promise<void>
  aoFechar: () => void
}

/** Pergunta qual save vale quando há um mais novo na nuvem ou quando o jogo andou em dois lugares. */
export function EscolherSave({ save, daSteam, aoJogar, aoFechar }: PropsDaEscolha) {
  // As opções não podem mudar enquanto a pessoa escolhe.
  const [{ copias, local, conflito }] = useState(() => ({
    copias: copiasDeFora(save),
    local: save.local,
    conflito: save.situacao === 'escolher'
  }))
  const [escolha, setEscolha] = useState<string | null>(conflito ? null : (copias[0]?.id ?? null))
  const { saves } = window.kymera

  const confirmar = async (): Promise<Resultado> => {
    if (!escolha) return { ok: false, erro: t('Escolha um dos saves.') }
    const resultado = await (escolha === DAQUI ? saves.manter(save.chave) : saves.restaurar(save.chave, escolha))
    // Quem fica com o save daqui pode jogar mesmo sem internet.
    if (!resultado.ok && !(aoJogar && escolha === DAQUI)) return resultado
    await aoJogar?.()
    return { ok: true }
  }
  const opcao = (id: string, titulo: string, detalhe: string) => (
    <label key={id}>
      <input type="radio" name="save" checked={escolha === id} onChange={() => setEscolha(id)} />
      <span>
        <strong>{titulo}</strong>
        <small>{detalhe}</small>
      </span>
    </label>
  )
  return (
    <Dialogo
      titulo={conflito ? t('Qual save de {nome} você quer usar?', { nome: save.nome }) : t('Há um save mais novo de {nome}', { nome: save.nome })}
      confirmar={aoJogar ? t('Usar e jogar') : t('Usar este save')}
      ocupado={!escolha}
      aoConfirmar={confirmar}
      aoFechar={aoFechar}
    >
      <p>
        {conflito && t('O jogo andou em mais de um computador. ')}
        {t('O save que você não escolher continua guardado no histórico, no seu Google Drive.')}
      </p>
      <fieldset className="escolha-de-save">
        <legend className="so-leitor">Saves</legend>
        {copias.map((c) => opcao(c.id, c.computador, t('Guardado {momento} · {tamanho}', { momento: formatarMomento(c.quando), tamanho: formatarTamanho(c.tamanho) })))}
        {local &&
          opcao(DAQUI, t('Este computador'), t('Mudou {momento} · {tamanho}', { momento: formatarMomento(local.mudouEm), tamanho: formatarTamanho(local.tamanho) }))}
      </fieldset>
      {daSteam && escolha !== DAQUI && <p className="nota">{AVISO_DA_STEAM}</p>}
    </Dialogo>
  )
}

interface PropsDaCopia {
  save: SaveNaTela
  copia: CopiaNaTela
  aoFechar: () => void
}

export function RestaurarCopia({ save, copia, daSteam, aoFechar }: PropsDaCopia & { daSteam: boolean }) {
  return (
    <Dialogo
      titulo={t('Restaurar o save de {nome}?', { nome: save.nome })}
      confirmar={t('Restaurar')}
      aoConfirmar={() => window.kymera.saves.restaurar(save.chave, copia.id)}
      aoFechar={aoFechar}
    >
      <p>
        {t('O jogo volta para como estava {momento} em {computador}.', { momento: formatarMomento(copia.quando), computador: copia.computador })}
      </p>
      {save.local && <p>{t('O save deste computador é guardado no Google Drive antes, então você pode voltar atrás.')}</p>}
      {daSteam && <p className="nota">{AVISO_DA_STEAM}</p>}
    </Dialogo>
  )
}

export function ApagarCopia({ save, copia, aoFechar }: PropsDaCopia) {
  return (
    <Dialogo
      titulo={t('Apagar esta cópia?')}
      confirmar={t('Apagar')}
      perigo
      aoConfirmar={() => window.kymera.saves.apagar(copia.id)}
      aoFechar={aoFechar}
    >
      <p>
        {t('O save de {nome} guardado {momento} em {computador} vai para a lixeira do Google Drive, que se esvazia depois de 30 dias.', { nome: save.nome, momento: formatarMomento(copia.quando), computador: copia.computador })}
        {save.copias.length === 1 && t(' É a única cópia deste jogo na nuvem.')}
      </p>
    </Dialogo>
  )
}

export function DesligarDrive({ aoFechar }: { aoFechar: () => void }) {
  return (
    <Dialogo
      titulo={t('Desligar o Google Drive?')}
      confirmar={t('Desligar')}
      perigo
      aoConfirmar={async () => {
        await window.kymera.saves.desligar()
        return { ok: true }
      }}
      aoFechar={aoFechar}
    >
      <p>{t('O Kymera para de guardar os saves neste aparelho. As cópias que já estão no Google Drive continuam lá.')}</p>
    </Dialogo>
  )
}
