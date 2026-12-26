#!/usr/bin/env python3
"""Cria o toque de quem recebe uma ligação (Sons/OGG/toque.ogg), os sons da chamada (Sons/OGG/chamada) e os efeitos sonoros da sala (Sons/OGG/efeitos).

Todos nascem aqui, de contas, sem gravação de ninguém. Precisa do numpy e do ffmpeg:

    python3 Sons/src/chamada.py
"""

import subprocess
from pathlib import Path

import numpy as np

TAXA = 48_000
PASTA = Path(__file__).parents[1] / "OGG"
acaso = np.random.default_rng(7)

NOTAS = {n: i for i, n in enumerate(["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"])}


def hz(nota):
    return 440 * 2 ** ((NOTAS[nota[:-1]] + 12 * int(nota[-1]) - 57) / 12)


def tempo(segundos):
    return np.arange(int(segundos * TAXA)) / TAXA


def fase(frequencia):
    """A fase de uma frequência que muda com o tempo."""
    return 2 * np.pi * np.cumsum(frequencia) / TAXA


def juntar(duracao, *partes):
    """Soma as partes, cada uma com o segundo em que começa."""
    tudo = np.zeros(int(duracao * TAXA))
    for quando, som in partes:
        inicio = int(quando * TAXA)
        cabe = som[: max(0, len(tudo) - inicio)]
        tudo[inicio : inicio + len(cabe)] += cabe
    return tudo


def bordas(som, entra=0.004, sai=0.03):
    """Sem um começo e um fim suaves, o som estala."""
    som = som.copy()
    a, b = int(entra * TAXA), int(sai * TAXA)
    som[:a] *= np.linspace(0, 1, a)
    som[-b:] *= np.linspace(1, 0, b)
    return som


def filtrar(som, de=0, ate=TAXA / 2, suave=0.15):
    """Deixa passar só uma faixa de frequências."""
    ondas = np.fft.rfft(som)
    f = np.maximum(np.fft.rfftfreq(len(som), 1 / TAXA), 1)
    ganho = np.ones_like(f)
    if de:
        ganho *= 1 / (1 + (de / f) ** (1 / suave))
    if ate < TAXA / 2:
        ganho *= 1 / (1 + (f / ate) ** (1 / suave))
    return np.fft.irfft(ondas * ganho, len(som))


def ruido(segundos):
    return acaso.standard_normal(int(segundos * TAXA))


def sala(som, tamanho=0.25, quanto=0.18):
    """Um pouco de eco, para o som não ficar seco."""
    cauda = ruido(tamanho) * np.exp(-tempo(tamanho) * 5 / tamanho)
    cauda = filtrar(cauda, 200, 5_000)
    cauda /= np.sqrt((cauda**2).sum())
    n = len(som) + len(cauda)
    eco = np.fft.irfft(np.fft.rfft(som, n) * np.fft.rfft(cauda, n), n)[: len(som)]
    return som + quanto * eco


# Os sons da chamada, no mesmo tom do som que toca quando alguém liga.


def sino(nota, dura=0.4, queda=9, brilho=1.0):
    t = tempo(dura)
    f = hz(nota)
    onda = np.sin(2 * np.pi * f * t) * np.exp(-queda * t)
    onda += brilho * 0.28 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-queda * 1.7 * t)
    onda += brilho * 0.10 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-queda * 2.6 * t)
    return bordas(onda, 0.005, 0.05)


def entrou():
    return sala(juntar(0.6, (0, 0.8 * sino("F#4", 0.35, 11)), (0.1, sino("C#5", 0.5))))


def saiu():
    return sala(juntar(0.6, (0, 0.8 * sino("C#5", 0.35, 11, 0.6)), (0.1, sino("F#4", 0.5, 9, 0.6))))


def caiu():
    notas = [("A4", 0), ("F#4", 0.15), ("D#4", 0.3)]
    partes = [(q, sino(n, 0.5, 8, 0.5) + 0.35 * sino(n[:-1] + str(int(n[-1]) - 1), 0.5, 8, 0.5)) for n, q in notas]
    return sala(juntar(0.9, *partes))


def voltou():
    notas = [("F#4", 0), ("A#4", 0.08), ("C#5", 0.16), ("F#5", 0.24)]
    return sala(juntar(0.85, *((q, (0.7 if n != "F#5" else 1) * sino(n, 0.55, 8)) for n, q in notas)))


def toque():
    """Duas subidas e um silêncio, para tocar em repetição. As notas ficam onde o ouvido percebe melhor, entre 700 e
    3.000 Hz, e duram bastante: é isso, mais do que o pico, que faz um som se destacar de um jogo ou de uma música."""
    subida = [("F#5", 0), ("A#5", 0.13), ("C#6", 0.26), ("F#6", 0.39)]
    partes = [
        (vez + q, (1 if n == "F#6" else 0.85) * sino(n, 0.75 if n == "F#6" else 0.3, 3.2, 1.6))
        for vez in (0, 0.95)
        for n, q in subida
    ]
    return juntar(3, (0, sala(juntar(2.2, *partes))))


# Os efeitos.


def quadrada(f, t, cheia=0.5):
    """A onda dos videogames antigos, sem as frequências que virariam chiado."""
    f = np.broadcast_to(np.asarray(f, float), t.shape)
    p = fase(f)
    onda = np.zeros_like(t)
    for k in range(1, 24):
        onda += np.where(k * f < 9_000, 2 / (k * np.pi) * np.sin(np.pi * k * cheia) * np.cos(k * p), 0)
    return onda


def serra(f, t, ate=7_000, quantas=30):
    f = np.broadcast_to(np.asarray(f, float), t.shape)
    p = fase(f)
    return sum(np.where(k * f < ate, np.sin(k * p) / k, 0) for k in range(1, quantas))


def palmas():
    dura = 2.6
    tudo = np.zeros(int(dura * TAXA))
    quantas = 260
    # Muita gente começa junto, e as palmas rareiam no fim.
    quando = np.concatenate([acaso.uniform(0, 1.7, quantas * 3 // 4), 1.2 + acaso.exponential(0.35, quantas // 4)])
    for q in quando[quando < dura - 0.1]:
        t = tempo(0.06)
        meio = acaso.uniform(900, 2_300)
        palma = filtrar(ruido(0.06), meio * 0.6, meio * 1.9) * np.exp(-t * acaso.uniform(70, 130))
        i = int(q * TAXA)
        tudo[i : i + len(palma)] += palma * acaso.uniform(0.3, 1)
    t = tempo(dura)
    return bordas(sala(tudo, 0.4, 0.5) * np.minimum(1, t / 0.12) * np.minimum(1, (dura - t) / 0.9), 0.01, 0.2)


def tambor(f, dura=0.3, queda=14):
    t = tempo(dura)
    corpo = np.sin(fase(f * (1 + 0.9 * np.exp(-t * 45)))) * np.exp(-t * queda)
    return bordas(corpo + 0.25 * filtrar(ruido(dura), 800, 5_000) * np.exp(-t * 60), 0.001)


def prato(dura=1.1, queda=4.5):
    t = tempo(dura)
    return bordas(filtrar(ruido(dura), 4_500, 13_000) * np.exp(-t * queda), 0.001, 0.1)


def piada():
    caixa = tambor(210, 0.2, 20) + 0.5 * filtrar(ruido(0.2), 1_500, 7_000) * np.exp(-tempo(0.2) * 25)
    return sala(juntar(1.7, (0, caixa), (0.17, tambor(105)), (0.52, 0.8 * tambor(75)), (0.52, 0.55 * prato())))


def trombone(nota, dura, cai=0.0):
    t = tempo(dura)
    f = hz(nota) * (1 + 0.012 * np.sin(2 * np.pi * 5.5 * t) * np.minimum(1, t / 0.2)) * 2 ** (-cai * (t / dura) ** 2 / 12)
    # O som abre e fecha como com a mão na frente do trombone.
    abre = 700 + 1_500 * np.exp(-((t / dura - 0.35) ** 2) / 0.06)
    p = fase(f)
    onda = sum(np.sin(k * p) / k**0.7 / (1 + (k * f / abre) ** 4) for k in range(1, 22))
    return bordas(onda, 0.035, 0.07)


def que_pena():
    return sala(
        juntar(2.9, (0, trombone("D4", 0.42)), (0.46, trombone("C#4", 0.42)), (0.92, trombone("C4", 0.42)), (1.38, trombone("B3", 1.4, 2.5))),
        0.35,
        0.25,
    )


def buzina():
    def toque(dura):
        t = tempo(dura)
        f = 1 + 0.06 * np.exp(-t * 40)
        som = sum(serra(hz(n) * f * d, t, 9_000) for n in ("A#4", "D5", "F5") for d in (0.996, 1.004))
        return bordas(np.tanh(som * 0.9), 0.008, 0.05)

    return sala(juntar(1.6, (0, toque(0.13)), (0.19, toque(0.13)), (0.38, toque(0.95))), 0.4, 0.3)


def grilos():
    def grilo(f, forca):
        t = tempo(0.36)
        pulsos = np.clip(np.sin(2 * np.pi * 24 * t), 0, 1) ** 1.5
        return bordas(forca * np.sin(2 * np.pi * f * t) * (1 + 0.3 * np.sin(2 * np.pi * 2 * f * t)) * pulsos, 0.02, 0.05)

    noite = 0.012 * filtrar(ruido(3), 2_500, 6_000)
    longe = [(q, grilo(4_050, 0.3)) for q in (0.35, 1.25, 2.1)]
    return bordas(juntar(3, (0, noite), *((q, grilo(4_600, 1)) for q in (0.1, 0.95, 1.8, 2.5)), *longe), 0.05, 0.2)


def alarme():
    t = tempo(2.0)
    f = np.where((t * 2) % 1 < 0.5, 780, 590)
    # Sem um degrau brusco entre os dois tons.
    f = np.convolve(np.pad(f, 240, mode="edge"), np.ones(481) / 481, "valid")
    return bordas(sala(np.tanh(1.2 * serra(f, t, 5_000)), 0.3, 0.2), 0.01, 0.12)


def vitoria():
    def metal(nota, dura, forca=1.0):
        t = tempo(dura)
        f = hz(nota) * (1 + 0.004 * np.sin(2 * np.pi * 5 * t) * np.minimum(1, t / 0.3))
        abre = 1_200 + 3_200 * np.exp(-t * 5)
        p = fase(f)
        onda = sum(np.sin(k * p) / k**0.8 / (1 + (k * f / abre) ** 3) for k in range(1, 18))
        return forca * bordas(onda * np.minimum(1, np.exp(-(t - 0.1) * 1.2)), 0.012, 0.09)

    def acorde(notas, dura):
        return sum(metal(n, dura, 0.6) for n in notas)

    return sala(
        juntar(
            2.3,
            (0, acorde(("D4", "F#4", "A4"), 0.14)),
            (0.16, acorde(("D4", "F#4", "A4"), 0.14)),
            (0.32, acorde(("D4", "F#4", "A4"), 0.14)),
            (0.48, acorde(("G4", "B4", "D5"), 0.32)),
            (0.82, acorde(("A4", "C#5", "E5"), 0.26)),
            (1.1, acorde(("D4", "A4", "D5", "F#5"), 1.15)),
        ),
        0.4,
        0.3,
    )


def fim_de_jogo():
    partes = []
    for i, nota in enumerate(("G4", "D#4", "C4", "A#3")):
        t = tempo(0.2)
        partes.append((i * 0.2, bordas(quadrada(hz(nota), t, 0.25) * np.exp(-t * 4), 0.003, 0.02)))
    t = tempo(1.0)
    treme = hz("G3") * 2 ** (-7 * t / 12) * (1 + 0.03 * np.sin(2 * np.pi * 9 * t))
    partes.append((0.8, bordas(quadrada(treme, t, 0.5) * np.exp(-t * 2), 0.003, 0.2)))
    return juntar(1.85, *partes)


def moeda():
    t = tempo(0.07)
    curta = bordas(quadrada(hz("A5"), t, 0.25), 0.002, 0.01)
    t = tempo(0.55)
    longa = bordas((quadrada(hz("D6"), t, 0.25) + 0.4 * quadrada(hz("F#6"), t, 0.25)) * np.exp(-t * 7), 0.002, 0.05)
    return juntar(0.72, (0, curta), (0.075, curta * 0.8), (0.15, longa))


def explosao():
    t = tempo(2.3)
    estouro = filtrar(ruido(2.3), 0, 2_600) * np.exp(-t * 7)
    ronco = filtrar(ruido(2.3), 30, 260) * np.exp(-t * 2.0) * 6
    baque = np.sin(fase(38 + 90 * np.exp(-t * 14))) * np.exp(-t * 4) * 3
    # Os pedaços que voam: um chiado que liga e desliga ao acaso.
    pedacos = (acaso.random(len(t)) > 0.9985).cumsum() % 2
    estilhacos = 0.4 * filtrar(ruido(2.3), 2_000, 7_000) * np.exp(-t * 4) * pedacos
    return bordas(np.tanh(0.8 * (estouro * 2 + ronco + baque + estilhacos)), 0.002, 0.4)


def laser():
    def tiro():
        t = tempo(0.24)
        return bordas(quadrada(260 + 2_600 * np.exp(-t * 15), t, 0.3) * np.exp(-t * 7), 0.002, 0.03)

    return sala(juntar(0.85, (0, tiro()), (0.17, 0.85 * tiro()), (0.34, tiro())), 0.3, 0.25)


def suspense():
    def corda(notas, dura, treme=0.0):
        t = tempo(dura)
        onda = 0
        for n in notas:
            for d in (0.994, 1.0, 1.006):
                onda = onda + serra(hz(n) * d * (1 + 0.006 * np.sin(2 * np.pi * 6 * t)), t, 3_600)
        onda = onda * (1 - treme * (0.5 + 0.5 * np.sin(2 * np.pi * 11 * t)))
        return bordas(filtrar(onda, 60, 3_000) * np.exp(-t * 1.0 / dura), 0.015, 0.12)

    curta = corda(("C3", "D#3", "C4"), 0.26)
    return sala(
        juntar(2.9, (0, curta), (0, tambor(70)), (0.36, corda(("B2", "D3", "B3"), 0.26)), (0.36, tambor(70)), (0.76, corda(("F#2", "C3", "F#3", "C4", "D#4"), 1.9, 0.45)), (0.76, 1.6 * tambor(55, 0.9, 5))),
        0.5,
        0.35,
    )


CHAMADA = {"entrou": entrou, "saiu": saiu, "caiu": caiu, "voltou": voltou}
EFEITOS = {
    "palmas": palmas,
    "piada": piada,
    "que-pena": que_pena,
    "buzina": buzina,
    "grilos": grilos,
    "suspense": suspense,
    "vitoria": vitoria,
    "fim-de-jogo": fim_de_jogo,
    "moeda": moeda,
    "explosao": explosao,
    "laser": laser,
    "alarme": alarme,
}


def forca(som):
    """O volume que o ouvido sente no trecho mais alto, em decibéis: os graves contam menos."""
    ouvido = filtrar(som, 180, 9_000, 0.4)
    janela = int(0.15 * TAXA)
    energia = np.convolve(ouvido**2, np.ones(janela) / janela, "valid")
    return 10 * np.log10(energia.max())


def segurar(som, teto):
    """Abaixa só os instantes que passariam do teto, aos poucos. Cortar as pontas da onda distorceria."""
    janela = int(0.01 * TAXA) | 1
    picos = np.lib.stride_tricks.sliding_window_view(np.pad(np.abs(som), janela - 1), janela).max(axis=1)
    ganho = np.minimum(1, teto / np.maximum(picos, 1e-9))
    return som * np.convolve(ganho, np.hanning(janela + 2)[1:-1] / np.hanning(janela + 2).sum(), "valid")


def salvar(pasta, nome, som, alvo, teto=None):
    som = som * 10 ** ((alvo - forca(som)) / 20)
    pico = np.abs(som).max()
    if teto:
        som = segurar(som, teto)
    elif pico > 0.7:
        # Só as pontas são arredondadas.
        som = 0.7 * np.tanh(som / 0.7)
    bruto = (som * 32767).astype("<i2").tobytes()
    (PASTA / pasta).mkdir(parents=True, exist_ok=True)
    comando = ["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(TAXA), "-ac", "1", "-i", "-"]
    comando += ["-c:a", "libvorbis", "-q:a", "4", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact"]
    subprocess.run([*comando, str(PASTA / pasta / f"{nome}.ogg")], input=bruto, check=True)
    print(f"{pasta}/{nome}: {len(som) / TAXA:.2f} s, pico {np.abs(som).max():.2f}")


if __name__ == "__main__":
    for nome, criar in CHAMADA.items():
        salvar("chamada", nome, criar(), -12, 0.8)
    for nome, criar in EFEITOS.items():
        salvar("efeitos", nome, criar(), -18)
    salvar(".", "toque", toque(), -7, 0.8)
