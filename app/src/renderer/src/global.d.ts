import type { ApiKimera } from '../../compartilhado/api'

declare global {
  interface Window {
    kimera: ApiKimera
  }
}
