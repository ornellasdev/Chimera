"""Monta `dados/lugares-dos-saves.json`, que diz onde cada jogo guarda os saves.

A lista vem do Ludusavi Manifest (licença MIT), feito com os dados da PCGamingWiki:
https://github.com/mtkennerly/ludusavi-manifest

Uso: pip install pyyaml && python3 scripts/lugares-dos-saves.py [manifest.yaml]
"""

import json
import re
import sys
import urllib.request
from pathlib import Path

import yaml

FONTE = "https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/refs/heads/data/data/manifest.yaml"
DESTINO = Path(__file__).parent.parent / "dados/lugares-dos-saves.json"

SO_WINDOWS = {"winAppData", "winLocalAppData", "winLocalAppDataLow", "winDocuments", "winPublic", "winProgramData"}
SO_LINUX = {"xdgData", "xdgConfig"}
RAIZES = SO_WINDOWS | SO_LINUX | {"base", "root", "home"}
# Pastas que muitos programas dividem: sozinhas, não são os saves de um jogo.
DIVIDIDAS = {
    "", "my games", "saved games", "documents", "my documents", "documents/my games", "appdata",
    "appdata/local", "appdata/locallow", "appdata/roaming", ".config", ".local", ".local/share", ".wine",
    "userdata", "steamapps", "steamapps/common", "packages", "temp", "unity3d", ".config/unity3d", "desktop",
}
LOJAS = {None: "*", "steam": "s", "gog": "g", "epic": "e"}


def limpar(modelo):
    """Devolve o modelo sem sobras, ou `None` se ele não disser uma pasta própria do jogo."""
    modelo = re.sub(r"/{2,}", "/", modelo.strip()).rstrip("/")
    partes = re.match(r"^<(\w+)>/(.+)$", modelo)
    if not partes or partes[1] not in RAIZES or re.search(r"[\\\[\]{}\":|\0]", partes[2]):
        return None
    resto = partes[2].split("/")
    # O único nome variável aceito no meio é o da conta na loja.
    if any(p in (".", "..", "**") or re.search(r"<(?!storeUserId>|storeGameId>)|(?<!Id)>", p) for p in resto):
        return None
    fixos = [p for p in resto if not re.fullmatch(r"[*?]+|<\w+>", p)]
    if not fixos or "/".join(fixos).lower() in DIVIDIDAS:
        return None
    if partes[1] == "root" and len(fixos) < 2:
        return None
    return modelo


def lugares(jogo):
    achados = set()
    for modelo, detalhes in (jogo.get("files") or {}).items():
        detalhes = detalhes or {}
        modelo = "save" in detalhes.get("tags", []) and limpar(modelo)
        if not modelo:
            continue
        raiz = modelo[1:].split(">")[0]
        for quando in detalhes.get("when") or [{}]:
            sistema = {None: "*", "windows": "w", "dos": "w", "linux": "l"}.get(quando.get("os"))
            loja = LOJAS.get(quando.get("store"))
            if not sistema or not loja or (raiz == "root" and loja not in "*s"):
                continue
            if raiz in SO_WINDOWS:
                sistema = "w"
            elif raiz in SO_LINUX:
                sistema = "l"
            achados.add(sistema + loja + modelo)
    # Um lugar que vale sempre dispensa os mesmos com condições.
    return sorted(a for a in achados if a[:2] == "**" or "**" + a[2:] not in achados)


def main():
    if len(sys.argv) > 1:
        texto = Path(sys.argv[1]).read_bytes()
    else:
        texto = urllib.request.urlopen(FONTE).read()
    linhas = []
    for nome, jogo in sorted(yaml.load(texto, Loader=yaml.CSafeLoader).items()):
        achados = lugares(jogo)
        registro = any("save" in (d or {}).get("tags", []) for d in (jogo.get("registry") or {}).values())
        if not achados and not registro:
            continue
        ids = jogo.get("id") or {}
        numeros = lambda loja: [n for n in [(jogo.get(loja) or {}).get("id"), *(ids.get(loja + "Extra") or [])] if n]
        pastas = [p for p in (jogo.get("installDir") or {}) if p != nome]
        dados = {"nome": nome, "steam": numeros("steam"), "gog": numeros("gog"), "pastas": pastas, "lugares": achados}
        dados = {k: v for k, v in dados.items() if v}
        if registro:
            dados["registro"] = True
        linhas.append(json.dumps(dados, ensure_ascii=False, separators=(",", ":")))
    DESTINO.write_text("[\n" + ",\n".join(linhas) + "\n]\n", encoding="utf-8")
    print(f"{len(linhas)} jogos em {DESTINO}")


main()
