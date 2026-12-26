import { useVoz } from '../voz/contexto'
import { LIBERADAS, mesmaQualidade, nomeDaQualidade, QUADROS, type Qualidade } from '../voz/qualidade'
import { t } from '../../../compartilhado/idioma'

interface Props {
  /** De quem é a imagem, para o leitor de tela: “do vídeo de Bia”. */
  de: string
  valor: Qualidade
  alturas: number[]
  aoMudar: (qualidade: Qualidade) => void
}

const lerNumero = (valor: string) => (valor === '' ? null : Number(valor))

/** O tamanho da imagem e os quadros por segundo que quem assiste quer receber. */
export function EscolherQualidade({ de, valor, alturas, aoMudar }: Props) {
  return (
    <div className="qualidade">
      <label>
        {t('Qualidade')}
        <select
          aria-label={t('Qualidade {de}', { de })}
          value={valor.altura ?? ''}
          onChange={(e) => aoMudar({ ...valor, altura: lerNumero(e.target.value) })}
        >
          <option value="">{t('Automática')}</option>
          {alturas.map((altura) => (
            <option key={altura} value={altura}>
              {altura}p
            </option>
          ))}
        </select>
      </label>
      <label>
        FPS
        <select
          aria-label={t('Quadros por segundo {de}', { de })}
          value={valor.quadros ?? ''}
          onChange={(e) => aoMudar({ ...valor, quadros: lerNumero(e.target.value) })}
        >
          <option value="">{t('Automático')}</option>
          {QUADROS.map((quadros) => (
            <option key={quadros} value={quadros}>
              {quadros}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

/** A qualidade com que a própria tela é transmitida, agora e nas próximas vezes. */
export function QualidadeDaTela() {
  const { chamada, estado } = useVoz()
  return (
    <div className="qualidade">
      <label>
        {t('Qualidade')}
        <select
          aria-label={t('Qualidade {de}', { de: t('da sua tela') })}
          value={LIBERADAS.findIndex((q) => mesmaQualidade(q, estado.qualidade))}
          onChange={(e) => void chamada.mudarQualidade(LIBERADAS[Number(e.target.value)]!)}
        >
          {LIBERADAS.map((q, i) => (
            <option key={i} value={i}>
              {nomeDaQualidade(q)}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
