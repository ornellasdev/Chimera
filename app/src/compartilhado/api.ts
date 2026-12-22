export interface InfoApp {
  versao: string
  sistema: 'windows' | 'linux' | 'outro'
}

/** Tudo o que a interface pode pedir ao processo principal. */
export interface ApiChimera {
  infoApp(): Promise<InfoApp>
}

export const CANAIS = { infoApp: 'app:info' } as const
