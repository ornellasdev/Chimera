import { ChevronDown, CloudUpload, FolderOpen, LogIn, RefreshCw, RotateCcw, Save, Trash2, Undo2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { CopiaNaTela, JogoNaTela, Resultado, SaveNaTela, SavesNaTela } from '../../../compartilhado/api'
import { ApagarCopia, DesligarDrive, EscolherSave, RestaurarCopia } from '../componentes/DialogosDosSaves'
import { Capa } from '../componentes/Imagens'
import { Vazio } from '../componentes/Vazio'
import { contar, formatarMomento, formatarTamanho } from '../formato'
import { copiasDeFora } from '../useSaves'
import { t } from '../../../compartilhado/idioma'

interface Props {
  saves: SavesNaTela | null
  jogos: JogoNaTela[]
  entrou: boolean
  abrirPerfil: () => void
  aoFalhar: (erro: string) => void
}

const TIPOS: Record<CopiaNaTela['tipo'], string | null> = {
  automatica: null,
  manual: t('Guardada por você'),
  antes: t('Feita antes de restaurar')
}

type Falar = (pedido: Promise<Resultado>) => void

export function Saves({ saves, jogos, entrou, abrirPerfil, aoFalhar }: Props) {
  const falar: Falar = (pedido) => void pedido.then((r) => r.ok || aoFalhar(r.erro))
  if (!entrou) {
    return (
      <Vazio icone={Save} titulo={t('Seus saves, em qualquer computador')} texto={t('Entre na sua conta para guardar os saves.')}>
        <div className="acoes">
          <button type="button" className="secundario" onClick={abrirPerfil}>
            <LogIn aria-hidden size={18} />
            {t('Ir para o perfil')}
          </button>
        </div>
      </Vazio>
    )
  }
  if (!saves || saves.drive === 'carregando') return <p role="status">{t('Falando com o servidor do Kymera…')}</p>
  if (saves.drive !== 'ligado') return <Ligar saves={saves} falar={falar} />
  return <Lista saves={saves} jogos={jogos} falar={falar} />
}

function Ligar({ saves: { drive, erro }, falar }: { saves: SavesNaTela; falar: Falar }) {
  if (drive === 'indisponivel') {
    return (
      <Vazio
        icone={Save}
        titulo={t('O backup de saves está fora do ar')}
        texto={t('O servidor do Kymera não está falando com o Google Drive. Seus saves continuam no computador.')}
      />
    )
  }
  const ligando = drive === 'ligando'
  return (
    <Vazio
      icone={CloudUpload}
      titulo={ligando ? t('Continue no navegador') : t('Seus saves, em qualquer computador')}
      texto={
        ligando
          ? t('Escolha a conta do Google e deixe o Kymera guardar arquivos no Drive.')
          : t('O Kymera guarda uma cópia no seu Google Drive quando você fecha um jogo. Ele só enxerga os arquivos que ele mesmo criou.')
      }
    >
      {erro && !ligando && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <div className="acoes">
        {ligando ? (
          <button type="button" className="secundario" onClick={() => void window.kymera.saves.cancelar()}>
            {t('Cancelar')}
          </button>
        ) : (
          <button type="button" className="principal" onClick={() => falar(window.kymera.saves.ligar())}>
            {t('Ligar o Google Drive')}
          </button>
        )}
      </div>
    </Vazio>
  )
}

function Lista({ saves, jogos, falar }: { saves: SavesNaTela; jogos: JogoNaTela[]; falar: Falar }) {
  const [desligando, setDesligando] = useState(false)
  const { erro, atualizando, automatico, livre, email } = saves
  const api = window.kymera.saves
  const esperando = saves.jogos.filter((s) => copiasDeFora(s).length > 0)
  const temDuvida = (s: SaveNaTela) => !!s.sugestoes?.length && !esperando.includes(s)
  const daqui = saves.jogos.filter((s) => s.jogo && s.situacao !== 'sem-save' && !esperando.includes(s) && !temDuvida(s))
  const deFora = saves.jogos.filter((s) => !s.jogo)
  const faltaPasta = saves.jogos.filter((s) => (s.faltaPasta && s.situacao === 'sem-save') || temDuvida(s))
  const sem = saves.jogos.filter((s) => s.situacao === 'sem-save' && !faltaPasta.includes(s))
  const porGuardar = daqui.filter((s) => s.situacao === 'sem-copia' || s.situacao === 'mudou')
  const linhas = (lista: SaveNaTela[]) =>
    lista.map((save) => <Linha key={save.chave} save={save} jogo={jogos.find((j) => j.id === save.jogo)} falar={falar} />)
  const grupo = (nome: string, lista: SaveNaTela[]) =>
    lista.length > 0 && (
      <section className="secao larga" aria-label={nome}>
        <h2>{nome}</h2>
        <ul className="saves">{linhas(lista)}</ul>
      </section>
    )

  return (
    <>
      <header className="cabecalho">
        <h1>Saves</h1>
        <span role="status">{atualizando ? t('Olhando os saves…') : ''}</span>
        <div className="acoes">
          <button type="button" className="secundario" disabled={atualizando} onClick={() => falar(api.atualizar())}>
            <RefreshCw aria-hidden size={18} />
            {t('Atualizar')}
          </button>
          {porGuardar.length > 0 && (
            <button type="button" className="principal" onClick={() => falar(api.guardarTudo())}>
              <CloudUpload aria-hidden size={18} />
              {porGuardar.length === 1 ? t('Guardar 1 save') : t('Guardar {quantos} saves', { quantos: porGuardar.length })}
            </button>
          )}
        </div>
      </header>
      <div className="onde-guarda">
        <p>
          <strong>Google Drive{email && t(' de {email}', { email })}</strong>
          <small>
            {t('Na pasta Saves do Kymera, com o seu progresso nos jogos de fora da Steam')}
            {livre !== null && t('. {tamanho} livres', { tamanho: formatarTamanho(livre) })}
          </small>
        </p>
        <label className="com-som">
          <input type="checkbox" checked={automatico} onChange={(e) => void api.mudarAutomatico(e.target.checked)} />
          <span>{t('Guardar quando um jogo fechar')}</span>
        </label>
        <button type="button" className="secundario" onClick={() => setDesligando(true)}>
          {t('Desligar')}
        </button>
      </div>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {grupo(t('Escolha qual save usar'), esperando)}
      {grupo(t('Diga onde o save fica'), faltaPasta)}
      {grupo(t('Neste computador'), daqui)}
      {grupo(t('Só na nuvem'), deFora)}
      {daqui.length + deFora.length + esperando.length + faltaPasta.length === 0 && !atualizando && (
        <Vazio
          icone={Save}
          titulo={t('Nenhum save por aqui')}
          texto={t('Eles aparecem depois que você joga. Se um jogo guarda o save em um lugar diferente, escolha a pasta dele abaixo.')}
        />
      )}
      {sem.length > 0 && (
        <details className="sem-save">
          <summary>
            {contar(sem.length, t('jogo sem save encontrado'), t('jogos sem save encontrado'))}
            <ChevronDown aria-hidden size={18} />
          </summary>
          <ul className="saves">{linhas(sem)}</ul>
        </details>
      )}
      {desligando && <DesligarDrive aoFechar={() => setDesligando(false)} />}
    </>
  )
}

function descrever({ situacao, copias, local, fazendo, jogo, faltaPasta, sugestoes }: SaveNaTela): string {
  if (fazendo) return fazendo === 'guardando' ? t('Guardando na nuvem…') : t('Restaurando…')
  if (sugestoes?.length) return t('O jogo gravou nestas pastas durante a partida. Qual é a do save?')
  const [ultima] = copias
  const mudou = local ? t('Mudou {momento}', { momento: formatarMomento(local.mudouEm) }) : ''
  switch (situacao) {
    case 'sem-save':
      return faltaPasta
        ? t('Você já jogou, mas o Kymera não achou o save. Escolha a pasta dele para guardar na nuvem.')
        : t('O Kymera não achou um save deste jogo.')
    case 'sem-copia':
      return t('{mudou} · Ainda sem cópia na nuvem', { mudou })
    case 'em-dia':
      return t('Guardado {momento}', { momento: formatarMomento(ultima!.quando) })
    case 'mudou':
      return t('{mudou} · Última cópia {momento}', { mudou, momento: formatarMomento(ultima!.quando) })
    case 'na-nuvem':
      return t('Guardado {momento} em {computador}{valor}', { momento: formatarMomento(ultima!.quando), computador: ultima!.computador, valor: jogo ? '' : t(' · O jogo não está neste computador') })
    case 'nova':
    case 'escolher': {
      const deFora = copias.find((c) => c.atual && !c.esteComputador)
      if (!deFora) return mudou
      return deFora.serve
        ? t('Há um save de {computador}, guardado {momento}', { computador: deFora.computador, momento: formatarMomento(deFora.quando) })
        : t('{mudou} · O save de {computador} é da versão do jogo para outro sistema', { mudou, computador: deFora.computador })
    }
  }
}

function Linha({ save, jogo, falar }: { save: SaveNaTela; jogo: JogoNaTela | undefined; falar: Falar }) {
  const [aberto, setAberto] = useState(false)
  const [dialogo, setDialogo] = useState<{ tipo: 'escolher' } | { tipo: 'restaurar' | 'apagar'; copia: CopiaNaTela } | null>(null)
  const { chave, nome, situacao, copias, fazendo, erro, noRegistro, pasta } = save
  const api = window.kymera.saves
  const daSteam = jogo?.origem === 'steam'
  const podeEscolher = copiasDeFora(save).length > 0
  const [ultima] = copias
  const fechar = () => setDialogo(null)
  const botao = (texto: string, rotulo: string, icone: ReactNode, aoClicar: () => void, principal = false) => (
    <button
      type="button"
      className={principal ? 'principal' : 'secundario'}
      aria-label={rotulo}
      disabled={fazendo !== null}
      onClick={aoClicar}
    >
      {icone}
      {texto}
    </button>
  )
  return (
    <li>
      <div className="save">
        {jogo ? (
          <Capa jogo={jogo} />
        ) : (
          <span className="capa" aria-hidden>
            <Save size={18} />
          </span>
        )}
        <div>
          <h3>{nome}</h3>
          <p role={fazendo ? 'status' : undefined}>{descrever(save)}</p>
          {erro && (
            <p className="erro" role="alert">
              {erro}
            </p>
          )}
          {noRegistro && situacao !== 'sem-save' && (
            <p>{t('Parte do progresso deste jogo fica no registro do Windows, que o Kymera não copia.')}</p>
          )}
          {save.sugestoes?.map((sugerida) => (
            <p key={sugerida} className="caminho">
              {sugerida}
              <button
                type="button"
                className="mais"
                aria-label={t('Usar {pasta}', { pasta: sugerida })}
                onClick={() => falar(api.usarSugestao(chave, sugerida))}
              >
                {t('Usar esta')}
              </button>
            </p>
          ))}
          {!!save.sugestoes?.length && (
            <p className="caminho">
              <button type="button" className="mais" style={{ marginLeft: 0 }} onClick={() => falar(api.recusarSugestoes(chave))}>
                {t('Nenhuma destas')}
              </button>
            </p>
          )}
          {pasta && (
            <p className="caminho">
              {pasta}
              <button type="button" className="mais" onClick={() => falar(api.esquecerPasta(chave))}>
                {t('Voltar à pasta de sempre')}
              </button>
            </p>
          )}
        </div>
        <div className="acoes">
          {podeEscolher && botao(t('Escolher save'), t('Escolher save de {nome}', { nome }), <RotateCcw aria-hidden size={18} />, () => setDialogo({ tipo: 'escolher' }), true)}
          {!podeEscolher && save.local && situacao !== 'em-dia' &&
            botao(t('Guardar'), t('Guardar {nome}', { nome }), <CloudUpload aria-hidden size={18} />, () => falar(api.guardar(chave)))}
          {situacao === 'na-nuvem' && ultima?.serve &&
            botao(t('Restaurar'), t('Restaurar {nome}', { nome }), <Undo2 aria-hidden size={18} />, () => setDialogo({ tipo: 'restaurar', copia: ultima }))}
          {jogo && (situacao === 'sem-save' || save.sugestoes?.length || erro || (situacao === 'na-nuvem' && !ultima?.serve)) &&
            botao(t('Escolher pasta'), t('Escolher pasta de {nome}', { nome }), <FolderOpen aria-hidden size={18} />, () => falar(api.escolherPasta(chave)))}
          {copias.length > 0 && (
            <button
              type="button"
              className="icone"
              aria-label={t('Histórico de {nome}', { nome })}
              title={t('Histórico')}
              aria-expanded={aberto}
              onClick={() => setAberto(!aberto)}
            >
              <ChevronDown aria-hidden size={20} />
            </button>
          )}
        </div>
      </div>
      {aberto && copias.length > 0 && (
        <ul className="copias" aria-label={t('Cópias de {nome}', { nome })}>
          {copias.map((copia) => (
            <li key={copia.id}>
              <p>
                <strong>{formatarMomento(copia.quando)}</strong>
                <small>
                  {[
                    copia.esteComputador ? t('Este computador') : copia.computador,
                    formatarTamanho(copia.tamanho),
                    TIPOS[copia.tipo]
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </p>
              {jogo && copia.serve && (
                <button
                  type="button"
                  className="icone"
                  aria-label={t('Restaurar a cópia de {momento}', { momento: formatarMomento(copia.quando) })}
                  title={t('Restaurar')}
                  disabled={fazendo !== null}
                  onClick={() => setDialogo({ tipo: 'restaurar', copia })}
                >
                  <Undo2 aria-hidden size={18} />
                </button>
              )}
              <button
                type="button"
                className="icone"
                aria-label={t('Apagar a cópia de {momento}', { momento: formatarMomento(copia.quando) })}
                title={t('Apagar')}
                disabled={fazendo !== null}
                onClick={() => setDialogo({ tipo: 'apagar', copia })}
              >
                <Trash2 aria-hidden size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {dialogo?.tipo === 'escolher' && <EscolherSave save={save} daSteam={daSteam} aoFechar={fechar} />}
      {dialogo?.tipo === 'restaurar' && <RestaurarCopia save={save} copia={dialogo.copia} daSteam={daSteam} aoFechar={fechar} />}
      {dialogo?.tipo === 'apagar' && <ApagarCopia save={save} copia={dialogo.copia} aoFechar={fechar} />}
    </li>
  )
}
