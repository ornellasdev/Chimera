/**
 * Liga um servidor de teste em uma porta livre. O `fetch` recusa algumas portas, todas até a 10080, e nas máquinas
 * Windows do GitHub o sistema também sorteia essas.
 */
export async function escutar(servidor) {
  for (;;) {
    await new Promise((pronto) => servidor.listen(0, '127.0.0.1', pronto))
    if (servidor.address().port > 10_080) return
    await new Promise((pronto) => servidor.close(pronto))
  }
}
