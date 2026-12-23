import { useState } from 'react'
import type { ExecutavelEscolhido, JogoNaTela } from '../../../compartilhado/api'
import { NOMES_DAS_LOJAS } from '../formato'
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
      aoConfirmar={() => window.kymera.adicionarJogo(nome, caminho)}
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
      aoConfirmar={() => window.kymera.renomearJogo(jogo.id, nome)}
      aoFechar={aoFechar}
    >
      <CampoNome valor={nome} aoMudar={setNome} />
    </Dialogo>
  )
}

export function RemoverJogo({ jogo, aoFechar }: { jogo: JogoNaTela; aoFechar: () => void }) {
  const loja = NOMES_DAS_LOJAS[jogo.origem]
  const acao = loja ? 'Ocultar' : 'Remover'
  return (
    <Dialogo
      titulo={`${acao} ${jogo.nome}?`}
      confirmar={acao}
      perigo={!loja}
      aoConfirmar={() => window.kymera.removerJogo(jogo.id)}
      aoFechar={aoFechar}
    >
      <p>
        {loja
          ? `O jogo continua na ${loja}. Para mostrar os ocultos de novo, importe os jogos outra vez.`
          : 'As horas contadas pelo Kymera serão apagadas. O jogo continua instalado.'}
      </p>
    </Dialogo>
  )
}
