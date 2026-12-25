import { LoaderCircle } from 'lucide-react'
import type { Carregamento } from '../../../compartilhado/api'
import { useCarregamento } from '../useCarregamento'
import { Progresso } from './Progresso'
import { localidade, t } from '../../../compartilhado/idioma'

const TITULOS: Record<Carregamento['etapa'], string> = {
  contagem: t('Contando suas conquistas'),
  detalhes: t('Carregando suas conquistas')
}

const quantos = ({ feitos, total }: Carregamento) =>
  t('{feitos} de {total} jogos', { feitos: feitos.toLocaleString(localidade()), total: total.toLocaleString(localidade()) })

/** Aviso com o andamento das conquistas. Some sozinho quando elas terminam de chegar. */
export function Carregando() {
  const carregamento = useCarregamento()
  if (!carregamento) return null
  const { etapa, feitos, total } = carregamento
  return (
    <div
      className="carregando"
      role="progressbar"
      aria-label={TITULOS[etapa]}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={feitos}
      aria-valuetext={quantos(carregamento)}
    >
      <LoaderCircle aria-hidden size={20} className="roda" />
      <div>
        <p>
          <strong>{TITULOS[etapa]}</strong>
          <span>{quantos(carregamento)}</span>
        </p>
        <Progresso feitas={feitos} total={total} />
      </div>
    </div>
  )
}

/** Fica no lugar do nível enquanto ele não está certo. */
export function NivelCarregando() {
  const carregamento = useCarregamento()
  return (
    <li className="nivel">
      <span className="selo-nivel">
        <LoaderCircle aria-hidden className="roda" strokeWidth={1.5} />
      </span>
      <div role="status">
        <p>
          <strong>{t('Calculando o seu nível')}</strong>
        </p>
        <Progresso feitas={carregamento?.feitos ?? 0} total={carregamento?.total ?? 1} />
      </div>
    </li>
  )
}
