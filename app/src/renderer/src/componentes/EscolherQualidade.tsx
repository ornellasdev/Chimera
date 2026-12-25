import { nomeDaAltura, QUADROS, type Qualidade } from '../voz/qualidade'
import { t } from '../../../compartilhado/idioma'

interface Props {
  /** De quem é a imagem, para o leitor de tela: “da sua tela”. */
  de: string
  valor: Qualidade
  alturas: number[]
  /** Nome da opção sem limite, que não existe em todo aparelho. */
  semLimite?: string
  aoMudar: (qualidade: Qualidade) => void
}

const lerNumero = (valor: string) => (valor === '' ? null : Number(valor))

/** O tamanho da imagem e os quadros por segundo. */
export function EscolherQualidade({ de, valor, alturas, semLimite, aoMudar }: Props) {
  return (
    <div className="qualidade">
      <label>
        {t('Qualidade')}
        <select
          aria-label={t('Qualidade {de}', { de })}
          value={valor.altura ?? ''}
          onChange={(e) => aoMudar({ ...valor, altura: lerNumero(e.target.value) })}
        >
          {semLimite && <option value="">{semLimite}</option>}
          {alturas.map((altura) => (
            <option key={altura} value={altura}>
              {nomeDaAltura(altura)}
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
          {semLimite === t('Automática') && <option value="">{t('Automático')}</option>}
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
