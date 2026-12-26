import { ArrowLeft, MessageCircle } from 'lucide-react'
import { useEffect, useRef, type CSSProperties } from 'react'
import type { AmigoNaTela } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import { Blocos } from '../componentes/BlocosDoPerfil'
import { BordaNivel } from '../componentes/BordaNivel'
import { CorpoDoPerfilDoAmigo, numerosDoAmigo } from '../componentes/CorpoDoPerfilDoAmigo'
import { Arte } from '../componentes/Imagens'
import { ESTADOS, Foto } from '../componentes/ListaAmigos'
import { MenuDoAmigo } from '../componentes/MenuDoAmigo'
import { OpcoesDeProtecao } from '../componentes/Protecao'
import { TituloDoPerfil } from '../componentes/Verificado'
import { BotaoLigar } from '../componentes/Voz'
import { ContextoDoMiniPerfil } from '../miniPerfil'
import { coresDaFaixa, faixaDoNivel, raioInterno } from '../nivel'
import { usePerfilDoAmigo } from '../perfilDoAmigo'
import { useVoltar } from '../useVoltar'
import { Numeros } from './Perfil'

interface Props {
  amigo: AmigoNaTela
  aoConversar: () => void
  aoVoltar: () => void
}

/** A página de um amigo, com o que ele deixa ver. */
export function PerfilDoAmigo({ amigo, aoConversar, aoVoltar }: Props) {
  const busca = usePerfilDoAmigo(amigo.id)
  const { capa, resumo } = busca.perfil ?? { capa: null, resumo: null }
  const faixa = resumo?.nivel && faixaDoNivel(resumo.nivel.numero)
  const temNumeros = resumo !== null && Object.values(numerosDoAmigo(resumo)).some((n) => n !== undefined)
  const voltar = useRef<HTMLButtonElement>(null)
  useVoltar(aoVoltar)
  useEffect(() => voltar.current?.focus(), [])
  return (
    <div className="do-amigo">
      <header className="perfil" style={faixa ? coresDaFaixa(faixa) : undefined}>
        <div className="capa-do-perfil">
          {capa && <Arte jogo={{ id: amigo.id, nome: amigo.nome, ...capa }} />}
          <button ref={voltar} type="button" className="voltar" onClick={aoVoltar}>
            <ArrowLeft aria-hidden size={18} />
            {t('Voltar')}
          </button>
        </div>
        <span className="foto-perfil" style={{ '--folga': faixa && 1 / raioInterno(faixa) } as CSSProperties}>
          {faixa && <BordaNivel faixa={faixa} traco={1.6} />}
          {/* A página já mostra o que o mini perfil mostraria. */}
          <ContextoDoMiniPerfil value={null}>
            <Foto key={amigo.avatar} pessoa={amigo} estado={amigo.estado} />
          </ContextoDoMiniPerfil>
        </span>
        <div className="dados-do-perfil">
          <div className="nome-e-plano">
            <TituloDoPerfil nome={amigo.nome} selo={amigo.verificacao ?? null} />
            <div className="acoes-do-amigo">
              <button type="button" className="secundario" onClick={aoConversar}>
                <MessageCircle aria-hidden size={18} />
                {t('Conversar')}
              </button>
              <BotaoLigar amigo={amigo} />
              <MenuDoAmigo amigo={amigo} aoConversar={aoConversar} noPerfil />
            </div>
          </div>
          <p className="situacao-do-amigo">{ESTADOS[amigo.estado]}</p>
          {amigo.descricao && <p className="descricao">{amigo.descricao}</p>}
        </div>
      </header>
      {resumo && temNumeros && <Numeros {...numerosDoAmigo(resumo)} />}
      <Blocos aberto={amigo.jogo} musica={amigo.musica} />
      <CorpoDoPerfilDoAmigo {...busca} amigo={amigo} secao="fileira" />
      <div className="proteger">
        <OpcoesDeProtecao pessoa={amigo} />
      </div>
    </div>
  )
}
