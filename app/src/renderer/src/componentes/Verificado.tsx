import { useState, type ComponentProps, type ReactNode } from 'react'
import type { CaraDoServidor, PessoaNaTela, SeloDeServidor, Verificacao } from '../../../compartilhado/api'
import { useGatilho } from '../miniPerfil'
import { t } from '../../../compartilhado/idioma'

/** O que o selo confirma: uma pessoa, uma empresa, a equipe ou um servidor. */
export type Selo = Verificacao | SeloDeServidor

export const NOMES_DOS_SELOS: Record<Selo, string> = {
  criador: t('Criador de conteúdo verificado'),
  personalidade: t('Personalidade verificada'),
  parceiro: t('Empresa verificada'),
  staff: 'Kymera Staff',
  identidade: t('Identidade verificada'),
  comunidade: t('Comunidade verificada'),
  oficial: t('Servidor oficial')
}

const CORES: Record<Selo, 'azul' | 'dourado' | 'vermelho' | 'preto-e-branco'> = {
  criador: 'azul',
  personalidade: 'azul',
  parceiro: 'dourado',
  staff: 'vermelho',
  identidade: 'preto-e-branco',
  comunidade: 'azul',
  oficial: 'dourado'
}

/** Um selo que esta versão ainda não conhece não aparece. */
const conhecido = (selo: Selo | null | undefined): Selo | null => (selo && Object.hasOwn(NOMES_DOS_SELOS, selo) ? selo : null)

/** Um círculo de oito ondas com a marca no meio. `solto` quando o nome do selo já está escrito ao lado. */
export function Verificado({ selo, solto, size = 16 }: { selo: Selo; solto?: boolean; size?: number }) {
  const nome = NOMES_DOS_SELOS[selo]
  const icone = (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" className={`verificado ${CORES[selo]}`}>
      <path d="M12.00 1.00C13.65 1.00 14.38 2.43 15.73 2.99C17.08 3.55 18.61 3.06 19.78 4.22C20.94 5.39 20.45 6.92 21.01 8.27C21.57 9.62 23.00 10.35 23.00 12.00C23.00 13.65 21.57 14.38 21.01 15.73C20.45 17.08 20.94 18.61 19.78 19.78C18.61 20.94 17.08 20.45 15.73 21.01C14.38 21.57 13.65 23.00 12.00 23.00C10.35 23.00 9.62 21.57 8.27 21.01C6.92 20.45 5.39 20.94 4.22 19.78C3.06 18.61 3.55 17.08 2.99 15.73C2.43 14.38 1.00 13.65 1.00 12.00C1.00 10.35 2.43 9.62 2.99 8.27C3.55 6.92 3.06 5.39 4.22 4.22C5.39 3.06 6.92 3.55 8.27 2.99C9.62 2.43 10.35 1.00 12.00 1.00Z" />
      <path d="M7.5 12.4l3.1 3.1 5.9-6.5" />
    </svg>
  )
  if (solto) return icone
  return (
    <span className="lugar-do-selo" role="img" aria-label={nome} title={nome}>
      {icone}
    </span>
  )
}

/** O selo com o que ele quer dizer. */
export function SeloExplicado({ selo }: { selo: Selo | null | undefined }) {
  const visto = conhecido(selo)
  return (
    visto && (
      <p className="selo-explicado">
        <Verificado selo={visto} solto />
        {NOMES_DOS_SELOS[visto]}
      </p>
    )
  )
}

/** O nome no alto do perfil. No celular não há como parar o mouse no selo, então um toque diz o que ele é. */
export function TituloDoPerfil({ nome, selo }: { nome: string; selo: Selo | null }) {
  const [aberto, setAberto] = useState(false)
  const visto = conhecido(selo)
  if (!visto) return <h1>{nome}</h1>
  return (
    <>
      <div className="titulo-do-perfil">
        <h1>{nome}</h1>
        <button
          type="button"
          aria-label={NOMES_DOS_SELOS[visto]}
          title={NOMES_DOS_SELOS[visto]}
          aria-expanded={aberto}
          onClick={() => setAberto(!aberto)}
        >
          <Verificado selo={visto} solto size={26} />
        </button>
      </div>
      {aberto && <SeloExplicado selo={visto} />}
    </>
  )
}

/** Um nome com o selo ao lado. Um nome comprido é cortado antes do selo, que continua à vista. */
function ComSelo({ selo, size, gatilho, children }: { selo: Selo | null; size?: number; gatilho?: ComponentProps<'span'>; children: ReactNode }) {
  const visto = conhecido(selo)
  if (!visto) return gatilho ? <span {...gatilho}>{children}</span> : children
  return (
    <span className="com-selo" {...gatilho}>
      {/* O espaço separa o nome do selo para o leitor de tela. */}
      <span>{children}</span>{' '}
      <Verificado selo={visto} size={size} />
    </span>
  )
}

export function NomeDaPessoa({ pessoa, size }: { pessoa: PessoaNaTela; size?: number }) {
  return (
    <ComSelo selo={pessoa.verificacao ?? null} size={size} gatilho={useGatilho(pessoa)}>
      {pessoa.nome}
    </ComSelo>
  )
}

export function NomeDoServidor({ servidor, size }: { servidor: Pick<CaraDoServidor, 'nome'> & { selo?: SeloDeServidor | null }; size?: number }) {
  return (
    <ComSelo selo={servidor.selo ?? null} size={size}>
      {servidor.nome}
    </ComSelo>
  )
}
