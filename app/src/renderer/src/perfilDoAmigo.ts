import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ContaNaTela, JogoDoRetro, JogoNaTela, ParteDoPerfil, PerfilNaTela, ResumoDoPerfil } from '../../compartilhado/api'
import { t } from '../../compartilhado/idioma'
import { vitrine, type ConquistaComJogo } from './colecao'
import { contarConquistas, maisJogados } from './jogos'
import { calcularNivel } from './nivel'

/** Abre a página de um amigo. `null` onde ela não existe, como no overlay. */
export const ContextoDoPerfilDoAmigo = createContext<((amigo: string) => void) | null>(null)

const JOGADOS = 6
const NA_VITRINE = 3
/** A biblioteca e as conquistas chegam aos poucos quando o Kymera abre. */
const ESPERA_MS = 10_000
/** Com um jogo aberto, as horas mudam o tempo todo. */
const INTERVALO_MS = 10 * 60_000

const PREFIXO_STEAM = 'steam:'

/** Só o que identifica o ícone, porque o endereço muda de um aparelho para o outro. */
export function caminhoDoIcone(icone: string | null): string | null {
  if (!icone) return null
  const [endereco] = decodeURIComponent(icone).split('?')
  return /(?:^|\/)(Badge\/\w{1,20}\.png|\d{1,10}\/[\w-]{1,80}\.(?:jpg|png))$/.exec(endereco!)?.[1] ?? null
}

/** Em horas cheias depois da primeira, para um jogo aberto não mudar o resumo a cada minuto. */
const arredondar = (segundos: number) => segundos - (segundos % (segundos < 3600 ? 60 : 3600))

export function resumirPerfil(jogos: JogoNaTela[], retro: JogoDoRetro[], colecao: ConquistaComJogo[]): ResumoDoPerfil {
  const { feitas, platinas } = contarConquistas(jogos, retro)
  const { numero, feito, meta } = calcularNivel(jogos, retro)
  return {
    nivel: { numero, feito, meta },
    horas: Math.floor(jogos.reduce((soma, j) => soma + j.segundosJogados, 0) / 3600),
    jogos: jogos.length,
    conquistas: { feitas, platinas },
    jogados: maisJogados(jogos)
      .slice(0, JOGADOS)
      .map((j) => ({
        nome: j.nome,
        appId: j.origem === 'steam' ? j.id.slice(PREFIXO_STEAM.length) : null,
        segundos: arredondar(Math.floor(j.segundosJogados))
      })),
    vitrine: vitrine(colecao)
      .slice(0, NA_VITRINE)
      .map((c) => ({ nome: c.nome, jogo: c.jogo.nome, icone: caminhoDoIcone(c.icone), raridade: c.raridade }))
  }
}

interface Dados {
  conta: ContaNaTela | null
  /** `null` até a primeira leitura terminar. */
  jogos: JogoNaTela[] | null
  retro: JogoDoRetro[] | null
  colecao: ConquistaComJogo[]
}

/** Mantém no servidor o resumo que os amigos veem. */
export function usePublicarPerfil({ conta, jogos, retro, colecao }: Dados): void {
  const pronto = conta !== null && conta.id !== null && conta.nome !== null && conta.nivelPronto
  const texto = useMemo(
    () => (pronto && jogos && retro ? JSON.stringify(resumirPerfil(jogos, retro, colecao)) : null),
    [pronto, jogos, retro, colecao]
  )
  const id = conta?.id ?? null
  const ultimo = useRef<{ id: string | null; texto: string | null; proximo: number }>({ id: null, texto: null, proximo: 0 })
  const [falhas, setFalhas] = useState(0)
  useEffect(() => {
    if (ultimo.current.id !== id) ultimo.current = { id, texto: null, proximo: 0 }
    const envio = ultimo.current
    if (texto === null || texto === envio.texto) return
    const enviar = async () => {
      envio.proximo = Date.now() + INTERVALO_MS
      const resultado = await window.kymera.perfis.publicar(JSON.parse(texto)).catch(() => null)
      if (resultado?.ok) envio.texto = texto
      else setFalhas((n) => n + 1)
    }
    const prazo = setTimeout(() => void enviar(), Math.max(ESPERA_MS, envio.proximo - Date.now()))
    return () => clearTimeout(prazo)
  }, [id, texto, falhas])
}

/** O perfil completo de um amigo, buscado quando a página abre. */
export function usePerfilDoAmigo(amigo: string) {
  const [perfil, setPerfil] = useState<PerfilNaTela | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [vez, setVez] = useState(0)
  useEffect(() => {
    let atual = true
    void window.kymera.perfis.ver(amigo).then((resposta) => {
      if (!atual) return
      if (resposta.ok) setPerfil(resposta.perfil)
      else setErro(resposta.erro)
    })
    return () => {
      atual = false
    }
  }, [amigo, vez])
  const tentar = () => {
    setErro(null)
    setVez((n) => n + 1)
  }
  return { perfil, erro, tentar }
}

export const TITULO_DAS_PARTES = t('O que seus amigos veem')
export const EXPLICACAO_DAS_PARTES = t(
  'Só os amigos que você aceitou abrem o seu perfil. O nome, a foto, a descrição e a capa que você escolheu aparecem sempre.'
)

export const NOMES_DAS_PARTES: Record<ParteDoPerfil, { nome: string; detalhe: string }> = {
  nivel: { nome: t('Nível'), detalhe: t('O número e a borda da sua foto.') },
  horas: { nome: t('Horas jogadas'), detalhe: t('O total e o tempo em cada jogo.') },
  jogos: { nome: t('Quantidade de jogos'), detalhe: t('Quantos jogos você tem na biblioteca.') },
  jogados: { nome: t('Mais jogados'), detalhe: t('O nome e a capa dos seis jogos em que você passou mais tempo.') },
  conquistas: { nome: t('Conquistas'), detalhe: t('Quantas você fez, as platinas e as três mais raras.') }
}

/** O que a pessoa esconde dos amigos. `null` enquanto o servidor não responde. */
export function usePartesEscondidas(aoFalhar: (erro: string) => void) {
  const [escondidas, setEscondidas] = useState<ParteDoPerfil[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const buscar = useCallback(async () => {
    setErro(null)
    const resposta = await window.kymera.perfis.verEscondidas()
    if (resposta.ok) setEscondidas(resposta.escondidas)
    else setErro(resposta.erro)
  }, [])
  useEffect(() => void buscar(), [buscar])
  const mostrar = async (parte: ParteDoPerfil, aparece: boolean) => {
    if (!escondidas) return
    const antes = escondidas
    const novas = aparece ? antes.filter((p) => p !== parte) : [...antes, parte]
    setEscondidas(novas)
    // Uma mudança por vez, para uma resposta atrasada não desfazer a seguinte.
    setSalvando(true)
    const resultado = await window.kymera.perfis.esconder(novas)
    setSalvando(false)
    if (resultado.ok) return
    setEscondidas(antes)
    aoFalhar(resultado.erro)
  }
  return { escondidas, erro, salvando, buscar, mostrar }
}
