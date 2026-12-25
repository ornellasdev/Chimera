import type { AmigoNaTela } from '../../../compartilhado/api'
import { ContextoDoMiniPerfil } from '../miniPerfil'
import { Dialogo } from './Dialogo'
import { descreverAmigo, Foto } from './ListaAmigos'
import { MusicaDoSpotify } from './MusicaDoSpotify'
import { OpcoesDeProtecao } from './Protecao'
import { SeloExplicado } from './Verificado'

/** O que um amigo deixa ver: foto, nome, situação, música e descrição. */
export function PerfilDoAmigo({ amigo, aoFechar }: { amigo: AmigoNaTela; aoFechar: () => void }) {
  return (
    <Dialogo
      titulo={amigo.nome}
      confirmar="Fechar"
      cancelar={null}
      aoConfirmar={async () => ({ ok: true })}
      aoFechar={aoFechar}
    >
      <div className="perfil-do-amigo">
        {/* O perfil inteiro já mostra o que o mini perfil mostraria. */}
        <ContextoDoMiniPerfil value={null}>
          <Foto key={amigo.avatar} pessoa={amigo} estado={amigo.estado} />
        </ContextoDoMiniPerfil>
        <p>{descreverAmigo(amigo)}</p>
      </div>
      <SeloExplicado selo={amigo.verificacao} />
      {amigo.musica && <MusicaDoSpotify musica={amigo.musica} inteira />}
      <p className={amigo.descricao ? 'descricao' : 'dica'}>{amigo.descricao || 'Ainda sem descrição.'}</p>
      <div className="proteger">
        <OpcoesDeProtecao pessoa={amigo} aoEscolher={aoFechar} />
      </div>
    </Dialogo>
  )
}
