import { ExternalLink, Gamepad2, RefreshCw, Unplug } from 'lucide-react'
import { useState } from 'react'
import type { JogoDoRetro, LugarDoRetro, RetroNaTela } from '../../../compartilhado/api'
import { contar } from '../formato'
import { useRetro } from '../useRetro'
import { IconeConquista } from './Conquistas'
import { Dialogo } from './Dialogo'
import { ListaDeConquistas } from './ListaConquistas'
import { Progresso } from './Progresso'
import { localidade, t } from '../../../compartilhado/idioma'

const POR_VEZ = 8

interface Props {
  aoFalhar: (erro: string) => void
}

async function abrirNoSite(lugar: LugarDoRetro, aoFalhar: Props['aoFalhar']) {
  const resultado = await window.kymera.retro.abrirFora(lugar)
  if (!resultado.ok) aoFalhar(resultado.erro)
}

/** As conquistas de um jogo do site, que pode não estar na biblioteca. */
export function DialogoDoJogo({ jogo, aoFalhar, aoFechar }: Props & { jogo: JogoDoRetro; aoFechar: () => void }) {
  return (
    <Dialogo titulo={jogo.nome} subtitulo={jogo.console} confirmar={null} comX aoFechar={aoFechar}>
      <div className="conquistas-do-retro">
        <ListaDeConquistas chave={`retro ${jogo.id}`} buscar={() => window.kymera.retro.verJogo(jogo.id)} />
      </div>
      <button type="button" className="secundario" onClick={() => void abrirNoSite(jogo.id, aoFalhar)}>
        <ExternalLink aria-hidden size={18} />
        {t('Ver no site')}
      </button>
    </Dialogo>
  )
}

/** Conquistas dos jogos de emulador, iguais no computador e no celular. */
export function RetroAchievements({ aoFalhar }: Props) {
  const retro = useRetro()
  const [aberto, setAberto] = useState<'ligar' | 'desligar' | JogoDoRetro | null>(null)
  const [quantos, setQuantos] = useState(POR_VEZ)
  if (!retro) return null
  const { conta, jogos, atualizando } = retro
  const fechar = () => setAberto(null)
  const abrirFora = (lugar: LugarDoRetro) => abrirNoSite(lugar, aoFalhar)
  const atualizar = async () => {
    const resultado = await window.kymera.retro.atualizar()
    if (!resultado.ok) aoFalhar(resultado.erro)
  }

  return (
    <section className="secao larga retro" aria-label="RetroAchievements">
      <header>
        <h2>RetroAchievements</h2>
        {conta && (
          <div className="acoes">
            <button type="button" className="icone" aria-label={t('Atualizar o RetroAchievements')} disabled={atualizando} onClick={atualizar}>
              <RefreshCw aria-hidden size={20} className={atualizando ? 'roda' : undefined} />
            </button>
            <button type="button" className="icone" aria-label={t('Desligar o RetroAchievements')} onClick={() => setAberto('desligar')}>
              <Unplug aria-hidden size={20} />
            </button>
          </div>
        )}
      </header>
      {!conta ? (
        <div className="ligar-retro">
          <Gamepad2 aria-hidden size={32} strokeWidth={1.5} />
          <p>
            {t('Jogar os clássicos da sua coleção ajuda as próximas gerações a conhecer a história dos videogames. Ligue a sua conta para acompanhar as suas conquistas neles. Quem as desbloqueia é o emulador, com a mesma conta ligada nele. O Kymera não fornece emuladores nem jogos.')}
          </p>
          <button type="button" className="principal" onClick={() => setAberto('ligar')}>
            {t('Ligar conta')}
          </button>
        </div>
      ) : (
        <>
          <p className="conta-retro">
            {conta.foto && <img src={conta.foto} alt="" />}
            <strong>{conta.nome}</strong>
            <span>
              {t('{quantos} no hardcore', { quantos: contar(conta.pontos, t('ponto'), t('pontos')) })}
              {conta.pontosCasuais > 0 && t(' · {pontosCasuais} no casual', { pontosCasuais: conta.pontosCasuais.toLocaleString(localidade()) })}
            </span>
          </p>
          <Agora retro={retro} abrirFora={abrirFora} />
          {retro.erro && (
            <p className="erro" role="alert">
              {retro.erro}
            </p>
          )}
          {jogos.length === 0 && !retro.erro && (
            <p className="nota" role="status">
              {atualizando
                ? t('Buscando os seus jogos…')
                : t('Nenhuma conquista ainda. Entre com esta conta nas configurações do emulador e comece a jogar.')}
            </p>
          )}
          <ul className="jogos-retro">
            {jogos.slice(0, quantos).map((jogo) => (
              <li key={jogo.id}>
                <button type="button" onClick={() => setAberto(jogo)}>
                  <IconeConquista icone={jogo.icone} />
                  <span>
                    <strong>{jogo.nome}</strong>
                    <small>{jogo.console}</small>
                    <Progresso {...jogo} />
                  </span>
                  <span className="contagem">
                    {jogo.feitas}/{jogo.total}
                    <span className="so-leitor"> {t('conquistas')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {jogos.length > quantos && (
            <button type="button" className="secundario mostrar" onClick={() => setQuantos(quantos + POR_VEZ * 3)}>
              {t('Mostrar mais jogos')}
            </button>
          )}
        </>
      )}

      {aberto === 'ligar' && <Ligar abrirFora={abrirFora} aoFechar={fechar} />}
      {aberto === 'desligar' && (
        <Dialogo
          titulo={t('Desligar o RetroAchievements?')}
          confirmar={t('Desligar|conta')}
          perigo
          aoConfirmar={async () => {
            await window.kymera.retro.desligar()
            return { ok: true }
          }}
          aoFechar={fechar}
        >
          <p>{t('A chave sai deste aparelho, e as conquistas somem do Kymera. No site, tudo continua como está.')}</p>
        </Dialogo>
      )}
      {aberto && typeof aberto === 'object' && (
        <DialogoDoJogo jogo={aberto} aoFalhar={aoFalhar} aoFechar={fechar} />
      )}
    </section>
  )
}

/** O emulador aberto neste computador. No celular, nunca aparece. */
function Agora({ retro: { emulador, jogando }, abrirFora }: { retro: RetroNaTela; abrirFora: (lugar: LugarDoRetro) => void }) {
  if (!emulador) return null
  return (
    <p className="agora-retro" role="status">
      <Gamepad2 aria-hidden size={20} />
      {!emulador.temConquistas ? (
        <span>
          {t('{nome} está aberto, mas não funciona com o RetroAchievements.', { nome: emulador.nome })}{' '}
          <button type="button" className="mais" onClick={() => abrirFora('emuladores')}>
            {t('Ver os que funcionam')}
          </button>
        </span>
      ) : jogando ? (
        <span>
          {t('Jogando')} <strong>{jogando.nome}</strong> {t('({console}) no {nome}', { console: jogando.console, nome: emulador.nome })}
        </span>
      ) : (
        <span>{t('{nome} está aberto. O jogo aparece aqui em alguns minutos, se a sua conta estiver ligada nele.', { nome: emulador.nome })}</span>
      )}
    </p>
  )
}

function Ligar({ abrirFora, aoFechar }: { abrirFora: (lugar: LugarDoRetro) => void; aoFechar: () => void }) {
  const [nome, setNome] = useState('')
  const [chave, setChave] = useState('')
  return (
    <Dialogo
      titulo={t('Ligar o RetroAchievements')}
      confirmar={t('Ligar')}
      aoConfirmar={() => window.kymera.retro.ligar(nome, chave)}
      aoFechar={aoFechar}
    >
      <label className="campo">
        {t('Seu nome no RetroAchievements')}
        <input value={nome} required autoFocus autoComplete="off" onChange={(e) => setNome(e.target.value)} />
      </label>
      <label className="campo">
        Web API Key
        <input type="password" value={chave} required autoComplete="off" onChange={(e) => setChave(e.target.value)} />
      </label>
      <button type="button" className="secundario" onClick={() => abrirFora('chave')}>
        <ExternalLink aria-hidden size={18} />
        {t('Pegar a chave no site')}
      </button>
      <p className="nota">
        {t('No site, entre na sua conta e copie a "Web API Key", na parte "Keys". O Kymera nunca pede a sua senha. A chave só lê as suas conquistas e fica guardada só neste aparelho.')}
      </p>
    </Dialogo>
  )
}
