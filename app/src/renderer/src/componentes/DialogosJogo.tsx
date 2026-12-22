import { useState } from 'react'
import type { ExecutavelEscolhido, JogoNaTela } from '../../../compartilhado/api'
import { Dialogo } from './Dialogo'

function CampoNome({ valor, aoMudar }: { valor: string; aoMudar: (nome: string) => void }) {
  return (
    <label className="campo">
      Nome
      <input
        value={valor}
        maxLength={120}
        required
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => aoMudar(e.target.value)}
      />
    </label>
  )
}

export function AdicionarJogo(props: { escolhido: ExecutavelEscolhido; aoFechar: () => void }) {
  const [nome, setNome] = useState(props.escolhido.nomeSugerido)
  const { caminho } = props.escolhido
  return (
    <Dialogo
      titulo="Adicionar jogo"
      confirmar="Adicionar"
      aoConfirmar={() => window.chimera.adicionarJogo(nome, caminho)}
      aoFechar={props.aoFechar}
    >
      <CampoNome valor={nome} aoMudar={setNome} />
      <p className="caminho">{caminho}</p>
    </Dialogo>
  )
}

export function RenomearJogo({ jogo, aoFechar }: { jogo: JogoNaTela; aoFechar: () => void }) {
  const [nome, setNome] = useState(jogo.nome)
  return (
    <Dialogo
      titulo="Renomear jogo"
      confirmar="Salvar"
      aoConfirmar={() => window.chimera.renomearJogo(jogo.id, nome)}
      aoFechar={aoFechar}
    >
      <CampoNome valor={nome} aoMudar={setNome} />
    </Dialogo>
  )
}

export function RemoverJogo({ jogo, aoFechar }: { jogo: JogoNaTela; aoFechar: () => void }) {
  const daSteam = jogo.origem === 'steam'
  const acao = daSteam ? 'Ocultar' : 'Remover'
  return (
    <Dialogo
      titulo={`${acao} ${jogo.nome}?`}
      confirmar={acao}
      perigo={!daSteam}
      aoConfirmar={() => window.chimera.removerJogo(jogo.id)}
      aoFechar={aoFechar}
    >
      <p>
        {daSteam
          ? 'O jogo continua na Steam. Para mostrar os ocultos de novo, importe da Steam outra vez.'
          : 'As horas contadas pelo Chimera serão apagadas. O jogo continua instalado.'}
      </p>
    </Dialogo>
  )
}
