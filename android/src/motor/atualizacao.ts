import { ErroAtualizacao, type Motor as MotorDeAtualizacao } from '@app/main/atualizacao'
import type { Celular } from './celular'
import { t } from '@app/compartilhado/idioma'

/** A mesma página de versões que o Kymera do computador consulta. */
const ULTIMA = 'https://api.github.com/repos/ornellasdev/KymeraLauncher/releases/latest'

interface Versao {
  tag_name: string
  body: string | null
  assets: { name: string; browser_download_url: string }[]
}

/** Verdadeiro se `a` vier depois de `b`. As duas são como `0.17.0`. */
export function maisNova(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < 3; i++) {
    const diferenca = (x![i] ?? 0) - (y![i] ?? 0)
    if (diferenca !== 0) return diferenca > 0
  }
  return false
}

interface Opcoes {
  versao: string
  celular: Celular
  buscar(url: string): Promise<Response>
}

/** Atualiza pelo APK que acompanha cada versão no GitHub. */
export function criarMotorDeAtualizacao({ versao, celular, buscar }: Opcoes): MotorDeAtualizacao {
  let endereco = ''
  return {
    pedeSenha: false,
    async procurar() {
      const resposta = await buscar(ULTIMA)
      if (!resposta.ok) throw new Error(`GitHub: resposta ${resposta.status}`)
      const { tag_name, body, assets } = (await resposta.json()) as Versao
      const nova = tag_name.replace(/^v/, '')
      const apk = assets.find((a) => a.name.endsWith('.apk'))
      if (!apk || !maisNova(nova, versao)) return null
      endereco = apk.browser_download_url
      return { versao: nova, notas: body ?? '' }
    },
    async baixar(aoProgredir) {
      const ouvinte = await celular.addListener('progresso', ({ porcento }) => aoProgredir(porcento))
      try {
        await celular.baixarVersao({ endereco })
      } finally {
        await ouvinte.remove()
      }
    },
    async instalar() {
      if (!(await celular.podeInstalar()).pode) {
        await celular.pedirParaInstalar()
        throw new ErroAtualizacao(t('Permita que o Kymera instale aplicativos, volte aqui e toque em Instalar.'))
      }
      try {
        await celular.instalarVersao()
      } catch (erro) {
        throw new ErroAtualizacao((erro as Error).message)
      }
    }
  }
}
