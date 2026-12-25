import { ExternalLink, FileArchive, FolderOpen, Puzzle, Search, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type {
  ApiDosMods,
  JogoNaTela,
  LugarFora,
  ModEscolhido,
  ModIncluido,
  ModNaTela,
  PaginaNaTela,
  Resultado
} from '../../../../compartilhado/api'
import { contar, formatarTamanho } from '../../formato'
import { Dialogo } from '../Dialogo'
import { localidade, t } from '../../../../compartilhado/idioma'

const MODS_POR_PAGINA = 24
const ESPERA_DA_BUSCA_MS = 400

interface Props {
  jogo: JogoNaTela | null
  pagina: PaginaNaTela | null
  abrirFora: (lugar: LugarFora) => void
  aoFalhar: (erro: string) => void
}

export function Mods({ jogo, pagina, abrirFora, aoFalhar }: Props) {
  const { mods } = window.kymera
  return (
    <>
      {mods ? (
        jogo && <NoComputador api={mods} jogo={jogo} aoFalhar={aoFalhar} />
      ) : (
        <p className="nota">
          {t('Para colocar um mod no jogo, use o Kymera no computador. Aqui dá para ver os que existem.')}
        </p>
      )}
      {pagina && <Oficina appId={pagina.appId} abrirFora={abrirFora} />}
      <section className="secao larga">
        <h2>{t('Outros lugares')}</h2>
        <p className="nota">
          {t('O Nexus Mods tem mods de muitos jogos.')}{' '}
          {mods ? t('Baixe por lá e use “Incluir um .zip” aqui.') : t('Baixe por lá quando estiver no computador.')}
        </p>
        <button type="button" className="secundario mostrar" onClick={() => abrirFora({ tipo: 'nexus' })}>
          {t('Abrir o Nexus Mods')}
          <ExternalLink aria-hidden size={16} />
        </button>
      </section>
    </>
  )
}

function NoComputador({ api, jogo, aoFalhar }: { api: ApiDosMods; jogo: JogoNaTela; aoFalhar: (erro: string) => void }) {
  const [estado, setEstado] = useState<{ instalado: boolean; mods: ModIncluido[] } | null>(null)
  const [escolhido, setEscolhido] = useState<ModEscolhido | null>(null)
  const [removendo, setRemovendo] = useState<ModIncluido | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const ler = useCallback(() => api.ver(jogo.id).then(setEstado), [api, jogo.id])
  useEffect(() => void ler(), [ler, jogo.instalado])

  const escolher = async (tipo: 'zip' | 'pasta') => {
    const resultado = await api.escolher(jogo.id, tipo)
    if (resultado.ok) setEscolhido(resultado.mod)
    else aoFalhar(resultado.erro)
  }
  const mudar = async (pedido: Promise<Resultado>) => {
    setOcupado(true)
    const resultado = await pedido
    await ler()
    setOcupado(false)
    return resultado
  }
  if (!estado) return null
  const { instalado, mods } = estado
  return (
    <section className="secao larga">
      <header>
        <h2>{t('No seu computador')}</h2>
        {instalado && (
          <div className="acoes">
            <button type="button" className="secundario" onClick={() => void escolher('pasta')}>
              <FolderOpen aria-hidden size={18} />
              {t('Incluir uma pasta')}
            </button>
            <button type="button" className="principal" onClick={() => void escolher('zip')}>
              <FileArchive aria-hidden size={18} />
              {t('Incluir um .zip')}
            </button>
          </div>
        )}
      </header>
      {!instalado && mods.length === 0 ? (
        <p className="nota">
          {jogo.origem === 'emulador'
            ? t('Este jogo abre com outro programa. Inclua os mods por ele.')
            : t('Instale o jogo neste computador para incluir mods.')}
        </p>
      ) : mods.length === 0 ? (
        <p className="nota">
          {t('Escolha um mod que você baixou. O Kymera copia os arquivos para a pasta do jogo e guarda os originais, para você desligar o mod quando quiser.')}
        </p>
      ) : (
        <ul className="mods-incluidos">
          {mods.map((mod) => (
            <li key={mod.id}>
              <Puzzle aria-hidden size={22} />
              <p>
                <strong>{mod.nome}</strong>
                <span>
                  {t('{quantos} · desde {data}', { quantos: contar(mod.arquivos, t('arquivo'), t('arquivos')), data: new Date(mod.quando).toLocaleDateString(localidade()) })}
                </span>
              </p>
              <input
                type="checkbox"
                role="switch"
                aria-label={t('Usar {nome}', { nome: mod.nome })}
                checked={mod.ligado}
                disabled={ocupado || !instalado}
                onChange={(e) =>
                  void mudar(api.ligar(jogo.id, mod.id, e.target.checked)).then((r) => r.ok || aoFalhar(r.erro))
                }
              />
              <button
                type="button"
                className="icone"
                aria-label={t('Remover {nome}', { nome: mod.nome })}
                title={t('Remover')}
                disabled={ocupado}
                onClick={() => setRemovendo(mod)}
              >
                <Trash2 aria-hidden size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {escolhido && (
        <IncluirMod
          key={escolhido.nome}
          api={api}
          mod={escolhido}
          aoTrocar={setEscolhido}
          aoIncluir={(nome) => mudar(api.incluir(nome))}
          aoFechar={() => setEscolhido(null)}
        />
      )}
      {removendo && (
        <Dialogo
          titulo={t('Remover {nome}?', { nome: removendo.nome })}
          confirmar={t('Remover')}
          perigo
          aoConfirmar={() => mudar(api.remover(jogo.id, removendo.id))}
          aoFechar={() => setRemovendo(null)}
        >
          <p>{t('Os arquivos do mod saem do jogo, e os originais voltam para o lugar.')}</p>
        </Dialogo>
      )}
    </section>
  )
}

interface PropsDeIncluir {
  api: ApiDosMods
  mod: ModEscolhido
  aoTrocar: (mod: ModEscolhido) => void
  aoIncluir: (nome: string) => Promise<Resultado>
  aoFechar: () => void
}

function IncluirMod({ api, mod, aoTrocar, aoIncluir, aoFechar }: PropsDeIncluir) {
  const [nome, setNome] = useState(mod.nome)
  const [erro, setErro] = useState<string | null>(null)
  const trocar = async () => {
    const resultado = await api.escolherDestino()
    setErro(resultado.ok ? null : resultado.erro)
    if (resultado.ok && resultado.mod) aoTrocar(resultado.mod)
  }
  return (
    <Dialogo titulo={t('Incluir mod')} confirmar={t('Incluir no jogo')} aoConfirmar={() => aoIncluir(nome)} aoFechar={aoFechar}>
      <label className="campo">
        {t('Nome')}
        <input value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} />
      </label>
      <div className="destino-do-mod">
        <p>
          {t('{quantos} ({tamanho}) em:', { quantos: contar(mod.arquivos, t('arquivo'), t('arquivos')), tamanho: formatarTamanho(mod.tamanho) })}
        </p>
        <p className="caminho">{mod.destino}</p>
        <button type="button" className="secundario" onClick={() => void trocar()}>
          <FolderOpen aria-hidden size={18} />
          {t('Trocar de pasta')}
        </button>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <ul className="caminho">
          {mod.exemplos.map((e) => (
            <li key={e}>{e}</li>
          ))}
          {mod.arquivos > mod.exemplos.length && <li>{t('e mais {quantos}', { quantos: contar(mod.arquivos - mod.exemplos.length, t('arquivo'), t('arquivos')) })}</li>}
        </ul>
      </div>
      <p>
        {mod.troca > 0
          ? t('Troca {quantos} do jogo. Os originais ficam guardados.', { quantos: contar(mod.troca, t('arquivo'), t('arquivos')) })
          : t('Não troca nenhum arquivo do jogo.')}
      </p>
      <p className="dica">
        {t('Só use mods de quem você confia, porque eles podem ter vírus. Em jogos online, um mod pode causar banimento.')}
      </p>
    </Dialogo>
  )
}

function Oficina({ appId, abrirFora }: { appId: string; abrirFora: (lugar: LugarFora) => void }) {
  const [busca, setBusca] = useState('')
  const [pagina, setPagina] = useState(1)
  const [lista, setLista] = useState<{ total: number; mods: ModNaTela[] } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    let atual = true
    const prazo = setTimeout(
      () =>
        void window.kymera.pagina.mods(appId, busca.trim(), pagina).then((resposta) => {
          if (!atual) return
          setErro(resposta.ok ? null : resposta.erro)
          if (!resposta.ok) return
          setLista((antes) => ({
            total: resposta.total,
            mods: pagina > 1 && antes ? [...antes.mods, ...resposta.mods] : resposta.mods
          }))
        }),
      busca && pagina === 1 ? ESPERA_DA_BUSCA_MS : 0
    )
    return () => {
      atual = false
      clearTimeout(prazo)
    }
  }, [appId, busca, pagina, tentativa])

  const vazia = lista?.total === 0 && busca.trim() === ''
  return (
    <section className="secao larga">
      <header>
        <h2>{t('Oficina da Steam')}</h2>
        {!vazia && lista && (
          <button type="button" className="mais" onClick={() => abrirFora({ tipo: 'oficina', appId })}>
            {t('Abrir na Steam')}
            <ExternalLink aria-hidden size={16} />
          </button>
        )}
      </header>
      {erro ? (
        <div className="nota" role="alert">
          <p>{erro}</p>
          <button type="button" className="secundario mostrar" onClick={() => setTentativa((t) => t + 1)}>
            {t('Tentar de novo')}
          </button>
        </div>
      ) : !lista ? (
        <p className="nota" role="status">
          {t('Buscando os mods…')}
        </p>
      ) : vazia ? (
        <p className="nota">{t('Este jogo não tem mods na Oficina da Steam.')}</p>
      ) : (
        <>
          <p className="nota">{t('Para usar um destes, abra a página dele e clique em “Inscrever-se”. A Steam baixa e atualiza sozinha.')}</p>
          <label className="busca">
            <Search aria-hidden size={18} />
            <input
              type="search"
              placeholder={t('Buscar mods')}
              aria-label={t('Buscar mods')}
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value)
                setPagina(1)
              }}
            />
          </label>
          <ul className="grade-de-mods">
            {lista.mods.map((mod) => (
              <li key={mod.id}>
                <button type="button" title={mod.nome} onClick={() => abrirFora({ tipo: 'mod', id: mod.id })}>
                  <span className="quadro-de-midia">
                    {mod.imagem ? <img src={mod.imagem} alt="" loading="lazy" /> : <Puzzle aria-hidden size={32} />}
                  </span>
                  <strong>{mod.nome}</strong>
                  <span>{contar(mod.inscritos, t('inscrito'), t('inscritos'))}</span>
                </button>
              </li>
            ))}
          </ul>
          {lista.total === 0 && <p className="nota">{t('Nenhum mod encontrado.')}</p>}
          {lista.mods.length > 0 && pagina * MODS_POR_PAGINA < lista.total && (
            <button type="button" className="secundario mostrar" onClick={() => setPagina(pagina + 1)}>
              {t('Mostrar mais')}
            </button>
          )}
        </>
      )}
    </section>
  )
}
