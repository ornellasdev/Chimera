import { ImagePlus } from 'lucide-react'
import { useRef, useState } from 'react'
import {
  LETRAS_NA_DESCRICAO,
  type ContaNaTela,
  type JogoNaTela,
  type MudancasDoPerfil
} from '../../../compartilhado/api'
import { normalizar } from '../formato'
import { abrirImagem, centralizar, gerarFoto, type Recorte } from '../foto'
import { Avatar } from './Avatar'
import { Dialogo } from './Dialogo'
import { Capa } from './Imagens'
import { RecortarFoto, Zoom } from './RecortarFoto'
import { t } from '../../../compartilhado/idioma'

interface Props {
  conta: ContaNaTela & { nome: string }
  /** Do mais jogado ao menos jogado. */
  jogos: JogoNaTela[]
  /** Jogo da arte que aparece agora. Pode ser um escolhido antes de a conta guardar isso. */
  fundo: string | null
  aoSalvar: () => void
  aoFechar: () => void
}

export function EditarPerfil({ conta, jogos, fundo: fundoAtual, aoSalvar, aoFechar }: Props) {
  const [nome, setNome] = useState(conta.nome)
  const [descricao, setDescricao] = useState(conta.descricao)
  const [fundo, setFundo] = useState(fundoAtual)
  const [nova, setNova] = useState<{ imagem: HTMLCanvasElement; recorte: Recorte } | null>(null)
  const [tirar, setTirar] = useState(false)
  const [erroDaFoto, setErroDaFoto] = useState<string | null>(null)
  const arquivo = useRef<HTMLInputElement>(null)
  const temSteam = conta.logins.some((l) => l.provedor === 'steam')

  const escolherFoto = async (escolhido: File | undefined) => {
    if (!escolhido) return
    setErroDaFoto(null)
    try {
      const imagem = await abrirImagem(escolhido)
      setNova({ imagem, recorte: centralizar(imagem) })
    } catch {
      setErroDaFoto(t('Não deu para abrir essa imagem. Escolha uma em JPG, PNG ou WebP.'))
    }
  }

  const salvar = async () => {
    const mudancas: MudancasDoPerfil = {
      // Sem mudança, o nome continua acompanhando o da Steam.
      ...(nome.trim() !== conta.nome && { nome }),
      ...(descricao.trim() !== conta.descricao && { descricao }),
      ...(fundo !== conta.fundo && { fundo }),
      ...(nova ? { foto: gerarFoto(nova.imagem, nova.recorte) } : tirar && { foto: null })
    }
    if (Object.keys(mudancas).length === 0) return { ok: true as const }
    const resultado = await window.kymera.editarPerfil(mudancas)
    if (resultado.ok) aoSalvar()
    return resultado
  }

  return (
    <Dialogo titulo={t('Editar perfil')} confirmar={t('Salvar')} aoConfirmar={salvar} aoFechar={aoFechar}>
      <div className="editar-foto">
        {nova ? (
          <RecortarFoto {...nova} aoMudar={(recorte) => setNova({ ...nova, recorte })} />
        ) : (
          <Avatar conta={tirar ? { ...conta, avatar: null } : conta} />
        )}
        <div>
          <button type="button" className="secundario" onClick={() => arquivo.current?.click()}>
            <ImagePlus aria-hidden size={18} />
            {t('Escolher foto')}
          </button>
          {nova ? (
            <button type="button" className="mais" onClick={() => setNova(null)}>
              {t('Descartar foto nova')}
            </button>
          ) : (
            conta.fotoEscolhida && (
              <button type="button" className="mais" onClick={() => setTirar(!tirar)}>
                {tirar ? t('Manter a foto') : temSteam ? t('Voltar à foto da Steam') : t('Tirar foto')}
              </button>
            )
          )}
          <input
            ref={arquivo}
            type="file"
            hidden
            aria-label={t('Arquivo da foto')}
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              void escolherFoto(e.target.files?.[0])
              // Permite escolher o mesmo arquivo de novo.
              e.target.value = ''
            }}
          />
        </div>
      </div>
      {nova && (
        <>
          <p className="dica">{t('Arraste a foto para escolher a parte que aparece.')}</p>
          <Zoom {...nova} aoMudar={(recorte) => setNova({ ...nova, recorte })} />
        </>
      )}
      {tirar && !nova && temSteam && <p className="dica">{t('A foto da Steam volta quando você salvar.')}</p>}
      {erroDaFoto && (
        <p className="erro" role="alert">
          {erroDaFoto}
        </p>
      )}
      <label className="campo">
        {t('Nome')}
        <input value={nome} required maxLength={32} onChange={(e) => setNome(e.target.value)} />
      </label>
      {conta.verificacao && nome.trim() !== conta.nome && (
        <p className="dica">{t('O selo de verificação para de aparecer com outro nome, até a Kymera confirmar o novo.')}</p>
      )}
      <div className="campo">
        <label htmlFor="descricao-do-perfil">{t('Descrição')}</label>
        <textarea
          id="descricao-do-perfil"
          rows={3}
          value={descricao}
          maxLength={LETRAS_NA_DESCRICAO}
          placeholder={t('Conte o que você gosta de jogar')}
          aria-describedby="descricao-quem-ve"
          onChange={(e) => setDescricao(e.target.value)}
        />
        <p id="descricao-quem-ve" className="dica">
          {t('Só os seus amigos veem a descrição.')}
          <span>
            {descricao.length}/{LETRAS_NA_DESCRICAO}
          </span>
        </p>
      </div>
      {jogos.length > 0 && <EscolherFundo jogos={jogos} fundo={fundo} aoEscolher={setFundo} />}
    </Dialogo>
  )
}

interface PropsFundo {
  jogos: JogoNaTela[]
  fundo: string | null
  aoEscolher: (id: string | null) => void
}

function EscolherFundo({ jogos, fundo, aoEscolher }: PropsFundo) {
  const [busca, setBusca] = useState('')
  const termo = normalizar(busca.trim())
  const visiveis = jogos.filter((j) => j.arte && normalizar(j.nome).includes(termo)).slice(0, 24)
  return (
    <>
      <label className="campo">
        {t('Jogo da capa do perfil')}
        <input
          type="search"
          placeholder={t('Buscar nos seus jogos')}
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </label>
      <div className="escolha" role="group" aria-label={t('Jogos')}>
        {visiveis.map((jogo) => (
          <button
            key={jogo.id}
            type="button"
            aria-label={jogo.nome}
            title={jogo.nome}
            aria-pressed={fundo === jogo.id}
            onClick={() => aoEscolher(jogo.id)}
          >
            <Capa jogo={jogo} />
          </button>
        ))}
        {visiveis.length === 0 && <p>{t('Nenhum jogo encontrado.')}</p>}
      </div>
      <button type="button" className="mais" disabled={fundo === null} onClick={() => aoEscolher(null)}>
        {t('Usar sempre o mais jogado')}
      </button>
    </>
  )
}
