import { ChevronDown, CloudUpload, FolderOpen, LogIn, RefreshCw, RotateCcw, Save, Trash2, Undo2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { CopiaNaTela, JogoNaTela, Resultado, SaveNaTela, SavesNaTela } from '../../../compartilhado/api'
import { ApagarCopia, DesligarDrive, EscolherSave, RestaurarCopia } from '../componentes/DialogosDosSaves'
import { Capa } from '../componentes/Imagens'
import { Vazio } from '../componentes/Vazio'
import { contar, formatarMomento, formatarTamanho } from '../formato'
import { copiasDeFora } from '../useSaves'

interface Props {
  saves: SavesNaTela | null
  jogos: JogoNaTela[]
  entrou: boolean
  abrirPerfil: () => void
  aoFalhar: (erro: string) => void
}

const TIPOS: Record<CopiaNaTela['tipo'], string | null> = {
  automatica: null,
  manual: 'Guardada por você',
  antes: 'Feita antes de restaurar'
}

type Falar = (pedido: Promise<Resultado>) => void

export function Saves({ saves, jogos, entrou, abrirPerfil, aoFalhar }: Props) {
  const falar: Falar = (pedido) => void pedido.then((r) => r.ok || aoFalhar(r.erro))
  if (!entrou) {
    return (
      <Vazio icone={Save} titulo="Seus saves, em qualquer computador" texto="Entre na sua conta para guardar os saves.">
        <div className="acoes">
          <button type="button" className="secundario" onClick={abrirPerfil}>
            <LogIn aria-hidden size={18} />
            Ir para o perfil
          </button>
        </div>
      </Vazio>
    )
  }
  if (!saves || saves.drive === 'carregando') return <p role="status">Falando com o servidor do Kymera…</p>
  if (saves.drive !== 'ligado') return <Ligar saves={saves} falar={falar} />
  return <Lista saves={saves} jogos={jogos} falar={falar} />
}

function Ligar({ saves: { drive, erro }, falar }: { saves: SavesNaTela; falar: Falar }) {
  if (drive === 'indisponivel') {
    return (
      <Vazio
        icone={Save}
        titulo="O backup de saves está fora do ar"
        texto="O servidor do Kymera não está falando com o Google Drive. Seus saves continuam no computador."
      />
    )
  }
  const ligando = drive === 'ligando'
  return (
    <Vazio
      icone={CloudUpload}
      titulo={ligando ? 'Continue no navegador' : 'Seus saves, em qualquer computador'}
      texto={
        ligando
          ? 'Escolha a conta do Google e deixe o Kymera guardar arquivos no Drive.'
          : 'O Kymera guarda uma cópia no seu Google Drive quando você fecha um jogo. Ele só enxerga os arquivos que ele mesmo criou.'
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
            Cancelar
          </button>
        ) : (
          <button type="button" className="principal" onClick={() => falar(window.kymera.saves.ligar())}>
            Ligar o Google Drive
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
  const daqui = saves.jogos.filter((s) => s.jogo && s.situacao !== 'sem-save' && !esperando.includes(s))
  const deFora = saves.jogos.filter((s) => !s.jogo)
  const sem = saves.jogos.filter((s) => s.situacao === 'sem-save')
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
        <span role="status">{atualizando ? 'Olhando os saves…' : ''}</span>
        <div className="acoes">
          <button type="button" className="secundario" disabled={atualizando} onClick={() => falar(api.atualizar())}>
            <RefreshCw aria-hidden size={18} />
            Atualizar
          </button>
          {porGuardar.length > 0 && (
            <button type="button" className="principal" onClick={() => falar(api.guardarTudo())}>
              <CloudUpload aria-hidden size={18} />
              {porGuardar.length === 1 ? 'Guardar 1 save' : `Guardar ${porGuardar.length} saves`}
            </button>
          )}
        </div>
      </header>
      <div className="onde-guarda">
        <p>
          <strong>Google Drive{email && ` de ${email}`}</strong>
          <small>
            Na pasta Saves do Kymera, com o seu progresso nos jogos de fora da Steam
            {livre !== null && `. ${formatarTamanho(livre)} livres`}
          </small>
        </p>
        <label className="com-som">
          <input type="checkbox" checked={automatico} onChange={(e) => void api.mudarAutomatico(e.target.checked)} />
          <span>Guardar quando um jogo fechar</span>
        </label>
        <button type="button" className="secundario" onClick={() => setDesligando(true)}>
          Desligar
        </button>
      </div>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {grupo('Escolha qual save usar', esperando)}
      {grupo('Neste computador', daqui)}
      {grupo('Só na nuvem', deFora)}
      {daqui.length + deFora.length + esperando.length === 0 && !atualizando && (
        <Vazio
          icone={Save}
          titulo="Nenhum save por aqui"
          texto="Eles aparecem depois que você joga. Se um jogo guarda o save em um lugar diferente, escolha a pasta dele abaixo."
        />
      )}
      {sem.length > 0 && (
        <details className="sem-save">
          <summary>
            {contar(sem.length, 'jogo sem save encontrado', 'jogos sem save encontrado')}
            <ChevronDown aria-hidden size={18} />
          </summary>
          <ul className="saves">{linhas(sem)}</ul>
        </details>
      )}
      {desligando && <DesligarDrive aoFechar={() => setDesligando(false)} />}
    </>
  )
}

function descrever({ situacao, copias, local, fazendo, jogo }: SaveNaTela): string {
  if (fazendo) return fazendo === 'guardando' ? 'Guardando na nuvem…' : 'Restaurando…'
  const [ultima] = copias
  const mudou = local ? `Mudou ${formatarMomento(local.mudouEm)}` : ''
  switch (situacao) {
    case 'sem-save':
      return 'O Kymera não achou um save deste jogo.'
    case 'sem-copia':
      return `${mudou} · Ainda sem cópia na nuvem`
    case 'em-dia':
      return `Guardado ${formatarMomento(ultima!.quando)}`
    case 'mudou':
      return `${mudou} · Última cópia ${formatarMomento(ultima!.quando)}`
    case 'na-nuvem':
      return `Guardado ${formatarMomento(ultima!.quando)} em ${ultima!.computador}${jogo ? '' : ' · O jogo não está neste computador'}`
    case 'nova':
    case 'escolher': {
      const deFora = copias.find((c) => c.atual && !c.esteComputador)
      if (!deFora) return mudou
      return deFora.serve
        ? `Há um save de ${deFora.computador}, guardado ${formatarMomento(deFora.quando)}`
        : `${mudou} · O save de ${deFora.computador} é da versão do jogo para outro sistema`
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
            <p>Parte do progresso deste jogo fica no registro do Windows, que o Kymera não copia.</p>
          )}
          {pasta && (
            <p className="caminho">
              {pasta}
              <button type="button" className="mais" onClick={() => falar(api.esquecerPasta(chave))}>
                Voltar à pasta de sempre
              </button>
            </p>
          )}
        </div>
        <div className="acoes">
          {podeEscolher && botao('Escolher save', `Escolher save de ${nome}`, <RotateCcw aria-hidden size={18} />, () => setDialogo({ tipo: 'escolher' }), true)}
          {!podeEscolher && save.local && situacao !== 'em-dia' &&
            botao('Guardar', `Guardar ${nome}`, <CloudUpload aria-hidden size={18} />, () => falar(api.guardar(chave)))}
          {situacao === 'na-nuvem' && ultima?.serve &&
            botao('Restaurar', `Restaurar ${nome}`, <Undo2 aria-hidden size={18} />, () => setDialogo({ tipo: 'restaurar', copia: ultima }))}
          {jogo && (situacao === 'sem-save' || erro || (situacao === 'na-nuvem' && !ultima?.serve)) &&
            botao('Escolher pasta', `Escolher pasta de ${nome}`, <FolderOpen aria-hidden size={18} />, () => falar(api.escolherPasta(chave)))}
          {copias.length > 0 && (
            <button
              type="button"
              className="icone"
              aria-label={`Histórico de ${nome}`}
              title="Histórico"
              aria-expanded={aberto}
              onClick={() => setAberto(!aberto)}
            >
              <ChevronDown aria-hidden size={20} />
            </button>
          )}
        </div>
      </div>
      {aberto && copias.length > 0 && (
        <ul className="copias" aria-label={`Cópias de ${nome}`}>
          {copias.map((copia) => (
            <li key={copia.id}>
              <p>
                <strong>{formatarMomento(copia.quando)}</strong>
                <small>
                  {[
                    copia.esteComputador ? 'Este computador' : copia.computador,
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
                  aria-label={`Restaurar a cópia de ${formatarMomento(copia.quando)}`}
                  title="Restaurar"
                  disabled={fazendo !== null}
                  onClick={() => setDialogo({ tipo: 'restaurar', copia })}
                >
                  <Undo2 aria-hidden size={18} />
                </button>
              )}
              <button
                type="button"
                className="icone"
                aria-label={`Apagar a cópia de ${formatarMomento(copia.quando)}`}
                title="Apagar"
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
