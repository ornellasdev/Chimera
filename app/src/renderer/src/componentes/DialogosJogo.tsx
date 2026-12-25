import { useState } from 'react'
import type { JogoNaTela } from '../../../compartilhado/api'
import { NOMES_DAS_LOJAS } from '../formato'
import { Dialogo } from './Dialogo'
import { t } from '../../../compartilhado/idioma'

export function CampoNome({ valor, aoMudar }: { valor: string; aoMudar: (nome: string) => void }) {
  return (
    <label className="campo">
      {t('Nome')}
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

export function RenomearJogo({ jogo, aoFechar }: { jogo: JogoNaTela; aoFechar: () => void }) {
  const [nome, setNome] = useState(jogo.nome)
  return (
    <Dialogo
      titulo={t('Renomear jogo')}
      confirmar={t('Salvar')}
      aoConfirmar={() => window.kymera.renomearJogo(jogo.id, nome)}
      aoFechar={aoFechar}
    >
      <CampoNome valor={nome} aoMudar={setNome} />
    </Dialogo>
  )
}

export function RemoverJogo({ jogo, aoFechar }: { jogo: JogoNaTela; aoFechar: () => void }) {
  const loja = NOMES_DAS_LOJAS[jogo.origem]
  const acao = loja ? t('Ocultar') : t('Remover')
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
          ? t('O jogo continua na {loja}. Para mostrar os ocultos de novo, use "Adicionar jogo" e importe da loja outra vez.', { loja })
          : jogo.origem === 'emulador'
            ? t('As horas contadas pelo Kymera serão apagadas. O jogo continua instalado.')
            : t('O jogo continua instalado. Se você o adicionar de novo com o mesmo nome, as horas e as conquistas voltam.')}
      </p>
    </Dialogo>
  )
}
