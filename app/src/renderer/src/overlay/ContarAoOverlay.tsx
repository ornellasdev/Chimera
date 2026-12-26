import { useEffect, useMemo, useRef, useState } from 'react'
import { resumir } from '../../../compartilhado/anexos'
import type { ConversaNaTela, JogoNaTela, MensagemNaTela, PessoaNaTela, ServidorNaTela } from '../../../compartilhado/api'
import type { CenaDoOverlay, PedidoAoKymera, VezDoOverlay } from '../../../compartilhado/overlay'
import { maisNovas, type ConquistaComJogo } from '../colecao'
import { canaisDeTexto } from '../componentes/Servidores'
import { conversaCom, mensagensDoCanal, type Lugar } from '../mensagens'
import { useVoz } from '../voz/contexto'
import { Espelho } from './espelho'

const CONQUISTAS = 3
const MENSAGENS = 30

interface Props {
  /** Quem usa este Kymera. */
  eu: PessoaNaTela
  jogos: JogoNaTela[] | null
  colecao: ConquistaComJogo[]
  conversas: ConversaNaTela[]
  servidores: ServidorNaTela[]
}

/** Conta ao overlay o que acontece no Kymera e faz o que ele pede. Só trabalha com o overlay ativo. */
export function ContarAoOverlay(props: Props) {
  const [vez, setVez] = useState<VezDoOverlay>({ ativo: false, aberto: false })
  useEffect(() => {
    const cancelar = window.kymera.aoMudarVezDoOverlay(setVez)
    void window.kymera.overlay.vez().then(setVez)
    return cancelar
  }, [])
  return vez.ativo ? <Contando {...props} aberto={vez.aberto} /> : null
}

function Contando({ eu, jogos, colecao, conversas, servidores, aberto }: Props & { aberto: boolean }) {
  const { chamada, estado, chamadas, ligando, atender, recusar, escolherTela } = useVoz()
  const { sala, pessoas, telas, destaque, semSom, volumes } = estado
  const jogo = jogos?.find((j) => j.rodando) ?? null

  const servidor = servidores.find((s) => s.id === sala?.servidor)
  const lugares: { lugar: Lugar; novas: number }[] = [
    ...(servidor ? canaisDeTexto(servidor).map((c) => ({ lugar: mensagensDoCanal(c, false), novas: c.novas })) : []),
    ...conversas.map((c) => ({ lugar: conversaCom({ id: c.amigo, nome: c.nome, avatar: null }), novas: c.novas }))
  ]
  const comAmigo = sala && 'amigo' in sala.onde ? sala.onde.amigo : null
  if (sala && comAmigo && !lugares.some(({ lugar }) => lugar.id === comAmigo)) {
    lugares.unshift({ lugar: conversaCom({ id: comAmigo, nome: sala.nome, avatar: null }), novas: 0 })
  }
  const [escolhido, setEscolhido] = useState<string | null>(null)
  // Sem uma escolha, vale o chat da chamada e, fora dela, a conversa mais recente.
  const chat = lugares.find(({ lugar }) => lugar.id === (escolhido ?? comAmigo)) ?? lugares[0]
  const { mensagens, erro, devolvido, enviar } = useChat(chat?.lugar ?? null, aberto ? (chat?.novas ?? 0) : 0)

  const conquistas = useMemo(
    () => maisNovas(colecao.filter((c) => c.jogo.id === jogo?.id)).slice(0, CONQUISTAS),
    [colecao, jogo?.id]
  )
  const quemLiga = chamadas.find((c) => c.amigo === ligando)?.pessoas.find((p) => p.id === ligando)
  const fotoDe = (id: string) => pessoas.find((p) => p.id === id)?.avatar ?? null

  const cena: CenaDoOverlay = {
    jogo: jogo && { id: jogo.id, nome: jogo.nome, conquistas: jogo.conquistas },
    conquistas: conquistas.map(({ nome, icone }) => ({ nome, icone })),
    sala:
      sala && estado.situacao !== 'parada'
        ? {
            nome: sala.nome,
            detalhe: sala.detalhe ?? null,
            situacao: estado.situacao,
            mudo: estado.mudo,
            surdo: estado.surdo,
            transmitindo: estado.minhaTela !== null
          }
        : null,
    pessoas: pessoas.map(({ id, nome, avatar, verificacao, eu, mudo, surdo, tela }) => ({
      id,
      nome,
      avatar,
      verificacao,
      eu,
      mudo,
      surdo,
      tela,
      falando: estado.falando.has(id),
      // No Multiview, o overlay mostra a que está em destaque.
      vendo: telas.has(id) && (destaque === null || id === destaque),
      volume: semSom.has(id) ? 0 : (volumes.get(id)?.tela ?? 1)
    })),
    ligando: quemLiga ? { id: quemLiga.id, nome: quemLiga.nome, avatar: quemLiga.avatar } : null,
    chat: {
      lugares: lugares.map(({ lugar }) => ({ id: lugar.id, nome: lugar.titulo })),
      aberto: chat?.lugar.id ?? null,
      mensagens: mensagens.filter((m) => !m.bloqueada).map((m) => ({
        id: m.id,
        minha: m.minha,
        texto: resumir(m),
        em: m.em,
        autor: m.minha ? eu : (m.autor ?? { ...chat!.lugar.outro, avatar: fotoDe(chat!.lugar.id) })
      })),
      erro,
      devolvido
    }
  }
  // Quem fala muda várias vezes por segundo, e o resto quase nunca: só o que mudou de verdade é contado.
  const texto = JSON.stringify(cena)
  useEffect(() => void window.kymera.overlay.contar(JSON.parse(texto) as CenaDoOverlay), [texto])

  const fazer = (pedido: PedidoAoKymera) => {
    switch (pedido.tipo) {
      case 'microfone':
        return chamada.mudarMicrofone()
      case 'fone':
        return chamada.mudarFone()
      case 'sair':
        return void chamada.sair()
      case 'atender':
        return quemLiga && atender(quemLiga.id, quemLiga.nome)
      case 'recusar':
        return quemLiga && recusar(quemLiga.id)
      case 'transmitir':
        return escolherTela()
      case 'parar-tela':
        return void chamada.pararTela()
      case 'assistir':
        return chamada.verComo('destaque', pedido.pessoa)
      case 'parar-de-assistir':
        return chamada.verComo('sala')
      case 'volume':
        return chamada.mudarVolume(pedido.pessoa, { tela: pedido.volume })
      case 'abrir-chat':
        return setEscolhido(pedido.chat)
      case 'enviar':
        return enviar(pedido.texto)
    }
  }
  const aoPedir = useRef(fazer)
  aoPedir.current = fazer
  useEffect(() => window.kymera.aoPedirNoOverlay((pedido) => aoPedir.current(pedido)), [])

  const espelho = useRef<Espelho | null>(null)
  useEffect(() => {
    const novo = new Espelho(
      (pessoa) => chamada.ver().telas.get(pessoa) ?? null,
      (janela, sinal) => void window.kymera.overlay.sinalizar(janela, sinal)
    )
    espelho.current = novo
    const cancelar = window.kymera.aoSinalizarOverlay(({ janela, sinal }) => void novo.receber(janela, sinal))
    return () => {
      cancelar()
      novo.fechar()
    }
  }, [chamada])
  useEffect(() => void espelho.current?.atualizar(), [telas])
  return null
}

/** As últimas mensagens de um lugar, sem as antigas. */
function useChat(lugar: Lugar | null, novas: number) {
  const id = lugar?.id ?? null
  const aqui = useRef(lugar)
  aqui.current = lugar
  const [lido, setLido] = useState<{ id: string | null; mensagens: MensagemNaTela[] }>({ id: null, mensagens: [] })
  const [falha, setFalha] = useState<{ erro: string; devolvido: string | null } | null>(null)
  const carregar = useRef(async () => {})

  useEffect(() => {
    let vez = 0
    setFalha(null)
    carregar.current = async () => {
      const lugar = aqui.current
      const esta = ++vez
      if (!lugar) return
      const resultado = await lugar.ler()
      if (esta !== vez) return
      if (resultado.ok) setLido({ id: lugar.id, mensagens: resultado.mensagens.slice(-MENSAGENS) })
      else setFalha({ erro: resultado.erro, devolvido: null })
    }
    void carregar.current()
    const cancelar = aqui.current?.ouvir(() => void carregar.current())
    return () => {
      vez = Infinity
      cancelar?.()
    }
  }, [id])

  const mensagens = lido.id === id ? lido.mensagens : []
  const ultima = mensagens.at(-1)?.id
  useEffect(() => {
    if (novas > 0 && ultima !== undefined) void aqui.current?.marcarLida(ultima)
  }, [novas, ultima])

  const enviar = async (texto: string) => {
    if (!lugar) return
    const destino = id
    setFalha(null)
    const resultado = await lugar.enviar({ texto }, crypto.randomUUID())
    if (aqui.current?.id !== destino) return
    if (!resultado.ok) return setFalha({ erro: resultado.erro, devolvido: texto })
    await carregar.current()
  }
  return { mensagens, erro: falha?.erro ?? null, devolvido: falha?.devolvido ?? null, enviar: (texto: string) => void enviar(texto) }
}
