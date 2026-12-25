import { ChevronDown, CloudUpload, RefreshCw, Save, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CopiaNaTela, JogoNaTela, Resultado, SaveNaTela, SavesNaTela } from '@app/compartilhado/api'
import { ApagarCopia, DesligarDrive } from '@app/renderer/src/componentes/DialogosDosSaves'
import { Capa } from '@app/renderer/src/componentes/Imagens'
import { Vazio } from '@app/renderer/src/componentes/Vazio'
import { contar, formatarMomento, formatarTamanho } from '@app/renderer/src/formato'
import { useSavesDoComputador } from '@app/renderer/src/useSaves'
import { Cabecalho } from '../Cabecalho'
import type { Motor } from '../motor/motor'

interface Props {
  motor: Motor
  jogos: JogoNaTela[]
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

const O_QUE_FAZ = 'O computador guarda os saves dos jogos no seu Google Drive. Aqui, você vê e apaga as cópias e acompanha o progresso dos jogos de fora da Steam.'

/** Os backups feitos pelos computadores. Guardar e restaurar só acontecem neles. */
export function Saves({ motor, jogos, aoVoltar, aoFalhar }: Props) {
  const saves = useSavesDoComputador()
  const ligado = saves?.drive === 'ligado'
  const falar = (pedido: Promise<Resultado>) => void pedido.then((r) => r.ok || aoFalhar(r.erro))
  // O servidor diz se o Google Drive está disponível junto com as formas de entrar.
  useEffect(() => void motor.buscarProvedores(), [motor])
  useEffect(() => {
    if (ligado) falar(window.kymera.saves.atualizar())
  }, [ligado])
  return (
    <div className="saves-do-celular">
      <Cabecalho titulo="Saves" aoVoltar={aoVoltar} />
      {!saves || saves.drive === 'carregando' ? (
        <p role="status">Falando com o servidor do Kymera…</p>
      ) : ligado ? (
        <Lista saves={saves} jogos={jogos} aoAtualizar={() => falar(window.kymera.saves.atualizar())} />
      ) : (
        <Ligar saves={saves} aoLigar={() => falar(window.kymera.saves.ligar())} />
      )}
    </div>
  )
}

function Ligar({ saves: { drive, erro }, aoLigar }: { saves: SavesNaTela; aoLigar: () => void }) {
  if (drive === 'indisponivel') {
    return <Vazio icone={Save} titulo="Os saves estão fora do ar" texto="O servidor do Kymera não está falando com o Google Drive." />
  }
  const ligando = drive === 'ligando'
  return (
    <Vazio
      icone={CloudUpload}
      titulo={ligando ? 'Continue no Google' : 'Seus saves na nuvem'}
      texto={ligando ? 'Escolha a mesma conta do Google que você usa no computador.' : O_QUE_FAZ}
    >
      {erro && !ligando && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {ligando ? (
        <button type="button" className="secundario" onClick={() => void window.kymera.saves.cancelar()}>
          Cancelar
        </button>
      ) : (
        <button type="button" className="principal" onClick={aoLigar}>
          Ligar o Google Drive
        </button>
      )}
    </Vazio>
  )
}

function Lista({ saves, jogos, aoAtualizar }: { saves: SavesNaTela; jogos: JogoNaTela[]; aoAtualizar: () => void }) {
  const [desligando, setDesligando] = useState(false)
  const { email, livre, atualizando, erro } = saves
  return (
    <>
      <div className="opcao">
        <span>
          <strong>{email ?? 'Google Drive'}</strong>
          <small>{livre === null ? 'Na pasta Saves do Kymera' : `${formatarTamanho(livre)} livres no Google Drive`}</small>
        </span>
        <button type="button" className="icone" aria-label="Atualizar" disabled={atualizando} onClick={aoAtualizar}>
          <RefreshCw aria-hidden size={20} />
        </button>
        <button type="button" className="secundario" onClick={() => setDesligando(true)}>
          Desligar
        </button>
      </div>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {saves.jogos.length > 0 ? (
        <ul className="saves">
          {saves.jogos.map((save) => (
            <Linha key={save.chave} save={save} jogo={jogos.find((j) => j.id === save.chave)} />
          ))}
        </ul>
      ) : atualizando ? (
        <p role="status">Buscando os saves…</p>
      ) : (
        <Vazio icone={Save} titulo="Nenhuma cópia ainda" texto="Abra a aba Saves no Kymera do computador para guardar a primeira." />
      )}
      <p className="nota">Para restaurar um save, abra a aba Saves no computador. O Android não deixa o Kymera mexer nos arquivos dos jogos.</p>
      {desligando && <DesligarDrive aoFechar={() => setDesligando(false)} />}
    </>
  )
}

function Linha({ save, jogo }: { save: SaveNaTela; jogo: JogoNaTela | undefined }) {
  const [apagando, setApagando] = useState<CopiaNaTela | null>(null)
  const { nome, copias } = save
  const [ultima] = copias
  return (
    <li>
      <details>
        <summary>
          {jogo ? (
            <Capa jogo={jogo} />
          ) : (
            <span className="capa" aria-hidden>
              <Save size={18} />
            </span>
          )}
          <span>
            <strong>{nome}</strong>
            <small>
              {formatarMomento(ultima!.quando)} em {ultima!.computador}
            </small>
            <small>{contar(copias.length, 'cópia', 'cópias')}</small>
          </span>
          <ChevronDown aria-hidden size={20} />
        </summary>
        <ul className="copias" aria-label={`Cópias de ${nome}`}>
          {copias.map((copia) => (
            <li key={copia.id}>
              <p>
                <strong>{formatarMomento(copia.quando)}</strong>
                <small>
                  {copia.computador} · {formatarTamanho(copia.tamanho)}
                </small>
              </p>
              <button
                type="button"
                className="icone"
                aria-label={`Apagar a cópia de ${formatarMomento(copia.quando)}`}
                onClick={() => setApagando(copia)}
              >
                <Trash2 aria-hidden size={20} />
              </button>
            </li>
          ))}
        </ul>
      </details>
      {apagando && <ApagarCopia save={save} copia={apagando} aoFechar={() => setApagando(null)} />}
    </li>
  )
}
