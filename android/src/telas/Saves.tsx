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
import { t } from '@app/compartilhado/idioma'

interface Props {
  motor: Motor
  jogos: JogoNaTela[]
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

const O_QUE_FAZ = t('O computador guarda os saves dos jogos no seu Google Drive. Aqui, você vê e apaga as cópias e acompanha o progresso dos jogos de fora da Steam.')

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
        <p role="status">{t('Falando com o servidor do Kymera…')}</p>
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
    return <Vazio icone={Save} titulo={t('Os saves estão fora do ar')} texto={t('O servidor do Kymera não está falando com o Google Drive.')} />
  }
  const ligando = drive === 'ligando'
  return (
    <Vazio
      icone={CloudUpload}
      titulo={ligando ? t('Continue no Google') : t('Seus saves na nuvem')}
      texto={ligando ? t('Escolha a mesma conta do Google que você usa no computador.') : O_QUE_FAZ}
    >
      {erro && !ligando && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {ligando ? (
        <button type="button" className="secundario" onClick={() => void window.kymera.saves.cancelar()}>
          {t('Cancelar')}
        </button>
      ) : (
        <button type="button" className="principal" onClick={aoLigar}>
          {t('Ligar o Google Drive')}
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
          <small>{livre === null ? t('Na pasta Saves do Kymera') : t('{tamanho} livres no Google Drive', { tamanho: formatarTamanho(livre) })}</small>
        </span>
        <button type="button" className="icone" aria-label={t('Atualizar')} disabled={atualizando} onClick={aoAtualizar}>
          <RefreshCw aria-hidden size={20} />
        </button>
        <button type="button" className="secundario" onClick={() => setDesligando(true)}>
          {t('Desligar')}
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
        <p role="status">{t('Buscando os saves…')}</p>
      ) : (
        <Vazio icone={Save} titulo={t('Nenhuma cópia ainda')} texto={t('Abra a aba Saves no Kymera do computador para guardar a primeira.')} />
      )}
      <p className="nota">{t('Para restaurar um save, abra a aba Saves no computador. O Android não deixa o Kymera mexer nos arquivos dos jogos.')}</p>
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
              {t('{momento} em {computador}', { momento: formatarMomento(ultima!.quando), computador: ultima!.computador })}
            </small>
            <small>{contar(copias.length, t('cópia'), t('cópias'))}</small>
          </span>
          <ChevronDown aria-hidden size={20} />
        </summary>
        <ul className="copias" aria-label={t('Cópias de {nome}', { nome })}>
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
                aria-label={t('Apagar a cópia de {momento}', { momento: formatarMomento(copia.quando) })}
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
