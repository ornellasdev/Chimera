import { Gamepad2 } from 'lucide-react'
import { Vazio } from '../componentes/Vazio'

export function Biblioteca() {
  return (
    <>
      <header className="cabecalho">
        <h1>Minha biblioteca</h1>
        <span>0 jogos</span>
      </header>
      <Vazio
        icone={Gamepad2}
        titulo="Sua biblioteca está vazia"
        texto="A próxima versão permite adicionar os jogos instalados neste computador."
      />
    </>
  )
}
