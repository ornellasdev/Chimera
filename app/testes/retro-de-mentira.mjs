// O RetroAchievements de mentira, com a forma das respostas da documentação da API.

export const CHAVE = 'chave-certa'
/** As datas do site são em UTC, sem dizer. */
const noFormato = (data) => data.toISOString().slice(0, 19).replace('T', ' ')

const ICONE = '/Images/067895.png'
const JOGOS = [
  [1, 'Sonic the Hedgehog', 'Mega Drive'],
  [355, 'Legend of Zelda, The: A Link to the Past', 'SNES'],
  [724, 'Pokemon Red Version | Pokemon Blue Version', 'Game Boy'],
  [11332, 'Final Fantasy Origins', 'PlayStation'],
  [10, 'Tetris', 'NES'],
  [11, 'Tetris', 'Game Boy']
]
const CONQUISTAS = ['Isso foi fácil', 'Todos os anéis', 'Sem levar dano', 'Fim da linha']

export function criarRetro() {
  const estado = {
    /** Quantas conquistas do Sonic a pessoa fez. As outras são de outro mês. */
    feitas: 2,
    /** Quando fez a última. */
    ultima: new Date('2026-12-01T12:00:00Z'),
    jogandoEm: new Date('2026-12-01T12:00:00Z'),
    /** De outros jogos, das mais antigas para as mais novas. */
    antigas: [],
    status: 200,
    pedidos: []
  }
  const responder = (endereco) => {
    const { pathname, searchParams } = new URL(endereco)
    const metodo = /API_(\w+)\.php/.exec(pathname)?.[1]
    estado.pedidos.push(metodo)
    if (searchParams.get('y') !== CHAVE) return { status: 401, corpo: { message: 'Unauthenticated.' } }
    if (estado.status !== 200) return { status: estado.status, corpo: {} }
    const existe = ['ana', '00ANA'].includes(searchParams.get('u'))
    const corpo = {
      GetUserProfile: () => ({ User: 'ana', ULID: '00ANA', UserPic: '/UserPic/ana.png', TotalPoints: 1245, TotalSoftcorePoints: 80 }),
      GetUserCompletionProgress: () => ({
        Count: JOGOS.length,
        Total: JOGOS.length,
        Results: JOGOS.map(([GameID, Title, ConsoleName], i) => ({
          GameID,
          Title,
          ConsoleName,
          ImageIcon: ICONE,
          MaxPossible: i === 0 ? CONQUISTAS.length : 20,
          NumAwarded: i === 0 ? estado.feitas : 20 - i,
          MostRecentAwardedDate: i === 0 ? estado.ultima.toISOString() : `2026-10-${20 - i}T10:00:00+00:00`
        }))
      }),
      GetAchievementsEarnedBetween: () => {
        const daVez = (texto) => Date.parse(`${texto.replace(' ', 'T')}Z`) / 1000
        const doSonic = CONQUISTAS.slice(0, estado.feitas).map((Title, i) => ({
          Date: noFormato(i === estado.feitas - 1 ? estado.ultima : new Date('2026-11-30T10:00:00Z')),
          AchievementID: i + 1,
          Title,
          Description: 'Uma descrição.',
          BadgeURL: `/Badge/${i + 1}.png`,
          GameID: 1
        }))
        return [...estado.antigas, ...doSonic]
          .filter((c) => daVez(c.Date) >= Number(searchParams.get('f')) && daVez(c.Date) <= Number(searchParams.get('t')))
          .slice(0, 500)
      },
      GetUserRecentlyPlayedGames: () => [
        { GameID: 1, Title: JOGOS[0][1], ConsoleName: JOGOS[0][2], LastPlayed: noFormato(estado.jogandoEm), NumAchieved: estado.feitas }
      ],
      GetGameInfoAndUserProgress: () => ({
        NumDistinctPlayers: 200,
        Achievements: Object.fromEntries(
          CONQUISTAS.map((Title, i) => [
            i + 1,
            {
              Title,
              Description: 'Uma descrição.',
              BadgeName: String(i + 1),
              DisplayOrder: i,
              NumAwarded: 100 - i * 20,
              ...(i < estado.feitas && { DateEarned: '2026-11-30 10:00:00' })
            }
          ])
        )
      })
    }[metodo]?.()
    return existe && corpo ? { status: 200, corpo } : { status: 404, corpo: [] }
  }
  return Object.assign(estado, { responder })
}
