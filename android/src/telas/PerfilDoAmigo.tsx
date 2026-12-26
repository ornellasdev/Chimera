import { ArrowLeft, MessageCircle } from 'lucide-react'
import { useEffect, type CSSProperties } from 'react'
import { t } from '@app/compartilhado/idioma'
import { Blocos } from '@app/renderer/src/componentes/BlocosDoPerfil'
import { BordaNivel } from '@app/renderer/src/componentes/BordaNivel'
import { CorpoDoPerfilDoAmigo, numerosDoAmigo } from '@app/renderer/src/componentes/CorpoDoPerfilDoAmigo'
import { Arte } from '@app/renderer/src/componentes/Imagens'
import { ESTADOS } from '@app/renderer/src/componentes/ListaAmigos'
import { MenuDoAmigo } from '@app/renderer/src/componentes/MenuDoAmigo'
import { OpcoesDeProtecao } from '@app/renderer/src/componentes/Protecao'
import { TituloDoPerfil } from '@app/renderer/src/componentes/Verificado'
import { BotaoLigar } from '@app/renderer/src/componentes/Voz'
import { coresDaFaixa, faixaDoNivel, raioInterno } from '@app/renderer/src/nivel'
import { usePerfilDoAmigo } from '@app/renderer/src/perfilDoAmigo'
import { useAmigos } from '@app/renderer/src/useAmigos'
import { Foto, Numeros } from './Perfil'

interface Props {
  id: string
  aoConversar: () => void
  aoVoltar: () => void
}

/** A página de um amigo, com o que ele deixa ver. */
export function PerfilDoAmigo({ id, aoConversar, aoVoltar }: Props) {
  const amigos = useAmigos()
  const amigo = amigos?.amigos.find((a) => a.id === id)
  // Quem deixou de ser amigo, ou foi bloqueado, fecha a própria página.
  const sumiu = amigos?.situacao === 'pronta' && !amigo
  useEffect(() => {
    if (sumiu) aoVoltar()
  }, [sumiu, aoVoltar])
  const busca = usePerfilDoAmigo(id)
  if (!amigo) return null
  const { capa, resumo } = busca.perfil ?? { capa: null, resumo: null }
  const faixa = resumo?.nivel && faixaDoNivel(resumo.nivel.numero)
  const temNumeros = resumo !== null && Object.values(numerosDoAmigo(resumo)).some((n) => n !== undefined)
  return (
    <div className="perfil do-amigo">
      <header>
        {capa && <Arte jogo={{ id, nome: amigo.nome, ...capa }} />}
        <div className="botoes">
          <button type="button" className="icone" aria-label={t('Voltar')} onClick={aoVoltar}>
            <ArrowLeft aria-hidden size={24} />
          </button>
          <BotaoLigar amigo={amigo} />
          <MenuDoAmigo amigo={amigo} aoConversar={aoConversar} noPerfil />
        </div>
        <span
          className="foto-perfil"
          style={faixa ? ({ ...coresDaFaixa(faixa), '--folga': 1 / raioInterno(faixa) } as CSSProperties) : undefined}
        >
          {faixa && <BordaNivel faixa={faixa} traco={1.6} />}
          <Foto key={amigo.avatar} nome={amigo.nome} endereco={amigo.avatar} />
          <span className={`estado ${amigo.estado}`} aria-hidden />
        </span>
        <div className="nome-e-plano">
          <TituloDoPerfil nome={amigo.nome} selo={amigo.verificacao ?? null} />
        </div>
        <p className="situacao-do-amigo">{ESTADOS[amigo.estado]}</p>
        {amigo.descricao && <p className="descricao">{amigo.descricao}</p>}
        <button type="button" className="secundario" onClick={aoConversar}>
          <MessageCircle aria-hidden size={20} />
          {t('Conversar')}
        </button>
      </header>
      <Blocos aberto={amigo.jogo} musica={amigo.musica} />
      {resumo && temNumeros && <Numeros {...numerosDoAmigo(resumo)} />}
      <CorpoDoPerfilDoAmigo {...busca} amigo={amigo} secao="secao" />
      <div className="proteger">
        <OpcoesDeProtecao pessoa={amigo} />
      </div>
    </div>
  )
}
