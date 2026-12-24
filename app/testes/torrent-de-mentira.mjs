import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Server } from 'bittorrent-tracker'
import createTorrent from 'create-torrent'
import WebTorrent from 'webtorrent'

/** Um jogo livre, alguém que o envia e o endereço que apresenta os dois. Tudo neste computador. */
export async function criarTorrent(pasta) {
  const jogo = join(pasta, 'origem', 'Barco Livre')
  mkdirSync(join(jogo, 'dados'), { recursive: true })
  writeFileSync(join(jogo, process.platform === 'win32' ? 'barco.exe' : 'barco.sh'), '#!/bin/sh\nsleep 1\n')
  writeFileSync(join(jogo, 'dados', 'mapa.bin'), Buffer.alloc(3_000_000, 5))

  const apresentador = new Server({ udp: false, ws: false, stats: false })
  await new Promise((pronto) => apresentador.listen(0, '127.0.0.1', pronto))
  const anuncio = `http://127.0.0.1:${apresentador.http.address().port}/announce`
  const dados = await new Promise((pronto, falhar) =>
    createTorrent(jogo, { announceList: [[anuncio]] }, (erro, torrent) => (erro ? falhar(erro) : pronto(torrent)))
  )
  const arquivo = join(pasta, 'barco.torrent')
  writeFileSync(arquivo, dados)

  const quemEnvia = new WebTorrent({ dht: false, lsd: false, utp: false, natUpnp: false, natPmp: false })
  const torrent = await new Promise((pronto) => quemEnvia.add(dados, { path: join(pasta, 'origem') }, pronto))
  return {
    arquivo,
    link: `magnet:?xt=urn:btih:${torrent.infoHash}&tr=${encodeURIComponent(anuncio)}`,
    fechar: () => Promise.all([new Promise((p) => quemEnvia.destroy(p)), new Promise((p) => apresentador.close(p))])
  }
}
