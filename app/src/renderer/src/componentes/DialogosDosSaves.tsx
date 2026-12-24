import { useState } from 'react'
import type { CopiaNaTela, Resultado, SaveNaTela } from '../../../compartilhado/api'
import { formatarMomento, formatarTamanho } from '../formato'
import { copiasDeFora } from '../useSaves'
import { Dialogo } from './Dialogo'

const AVISO_DA_STEAM = 'Se a Steam perguntar qual save usar, escolha o deste computador.'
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
    if (!escolha) return { ok: false, erro: 'Escolha um dos saves.' }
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
      titulo={conflito ? `Qual save de ${save.nome} você quer usar?` : `Há um save mais novo de ${save.nome}`}
      confirmar={aoJogar ? 'Usar e jogar' : 'Usar este save'}
      ocupado={!escolha}
      aoConfirmar={confirmar}
      aoFechar={aoFechar}
    >
      <p>
        {conflito && 'O jogo andou em mais de um computador. '}
        O save que você não escolher continua guardado no histórico, no seu Google Drive.
      </p>
      <fieldset className="escolha-de-save">
        <legend className="so-leitor">Saves</legend>
        {copias.map((c) => opcao(c.id, c.computador, `Guardado ${formatarMomento(c.quando)} · ${formatarTamanho(c.tamanho)}`))}
        {local &&
          opcao(DAQUI, 'Este computador', `Mudou ${formatarMomento(local.mudouEm)} · ${formatarTamanho(local.tamanho)}`)}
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
      titulo={`Restaurar o save de ${save.nome}?`}
      confirmar="Restaurar"
      aoConfirmar={() => window.kymera.saves.restaurar(save.chave, copia.id)}
      aoFechar={aoFechar}
    >
      <p>
        O jogo volta para como estava {formatarMomento(copia.quando)} em {copia.computador}.
      </p>
      {save.local && <p>O save deste computador é guardado no Google Drive antes, então você pode voltar atrás.</p>}
      {daSteam && <p className="nota">{AVISO_DA_STEAM}</p>}
    </Dialogo>
  )
}

export function ApagarCopia({ save, copia, aoFechar }: PropsDaCopia) {
  return (
    <Dialogo
      titulo="Apagar esta cópia?"
      confirmar="Apagar"
      perigo
      aoConfirmar={() => window.kymera.saves.apagar(copia.id)}
      aoFechar={aoFechar}
    >
      <p>
        O save de {save.nome} guardado {formatarMomento(copia.quando)} em {copia.computador} vai para a lixeira do Google
        Drive, que se esvazia depois de 30 dias.
        {save.copias.length === 1 && ' É a única cópia deste jogo na nuvem.'}
      </p>
    </Dialogo>
  )
}

export function DesligarDrive({ aoFechar }: { aoFechar: () => void }) {
  return (
    <Dialogo
      titulo="Desligar o Google Drive?"
      confirmar="Desligar"
      perigo
      aoConfirmar={async () => {
        await window.kymera.saves.desligar()
        return { ok: true }
      }}
      aoFechar={aoFechar}
    >
      <p>O Kymera para de guardar os saves neste aparelho. As cópias que já estão no Google Drive continuam lá.</p>
    </Dialogo>
  )
}
