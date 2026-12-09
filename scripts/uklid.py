#!/usr/bin/env python3
"""
Úklid nepotřebných souborů v projektu webu (používá ho agentka Hunter B-15).

  python -E -X utf8 scripts/uklid.py                             # jen vypíše, co by šlo pryč (nic nemaže)
  python -E -X utf8 scripts/uklid.py --do-kose rendery,kontroly  # přesune vybrané skupiny do Koše ve Windows

Skupiny (všechno jsou složky, které git ignoruje a které jdou vyrobit znovu):
  rendery   mezivýstupy renderu hero videa (render/desktop, render/tablet, render/mobil). Hotová videa
            jsou v public/hero/ v gitu, render jde pustit znovu (scripts/render-hero.mjs, trvá dlouho).
  kontroly  výstupy kontrol agentů a pomocné skripty v render/ (snímky, archy, výřezy, render/bombadil*,
            render/gandalf, render/balrog, render/*.mjs). Při další kontrole vzniknou znovu.
  build     sestavený web, cache a kopie pro náhled (dist/, .astro/, render/web). Vyrobí je znovu npm run build.
  balik     místní kopie balíku fotek fotky-balik/. Do veřejného repa nepatří (jsou v něm i fotky bez
            ověřeného souhlasu), originály má pracovní repo vedle media/.

Nikdy nesahá mimo složku projektu, na nic, co je v gitu (kontrola přes git ls-files a git check-ignore),
ani na node_modules, .claude, src, public a scripts. Nic nemaže natrvalo: všechno jde do Koše ve Windows,
odkud se dá obnovit. Co by se do Koše nevešlo (Windows by to smazal rovnou), přeskočí a nahlásí.
"""
from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RENDER = ROOT / "render"
VIDEO = ("desktop", "tablet", "mobil")
CHRANENE = [ROOT / n for n in ("src", "public", "scripts", ".claude", "node_modules", ".git", ".github")]
SKUPINY = ["rendery", "kontroly", "build", "balik"]


def velikost(p: Path) -> int:
    if p.is_file():
        return p.stat().st_size
    return sum(f.stat().st_size for f in p.rglob("*") if f.is_file())


def git(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")


def bezpecne(p: Path) -> bool:
    """Jen věci uvnitř projektu, které git ignoruje a v gitu z nich nic není, mimo chráněné složky."""
    p = p.resolve()
    if not p.is_relative_to(ROOT) or p == ROOT:
        return False
    if any(p == c or p.is_relative_to(c) or c.is_relative_to(p) for c in CHRANENE):
        return False
    rel = p.relative_to(ROOT).as_posix()
    if git("ls-files", "--", rel).stdout.strip():  # něco uvnitř je v gitu
        return False
    return git("check-ignore", "-q", "--", rel).returncode == 0  # musí být ignorované (.gitignore)


def kandidati() -> dict[str, list[Path]]:
    vysledek: dict[str, list[Path]] = {s: [] for s in SKUPINY}
    vysledek["rendery"] = [RENDER / v for v in VIDEO if (RENDER / v).exists()]
    if RENDER.exists():
        vysledek["kontroly"] = sorted(p for p in RENDER.iterdir() if p.name not in {*VIDEO, "web"})
    vysledek["build"] = [p for p in (ROOT / "dist", ROOT / ".astro", RENDER / "web") if p.exists()]
    vysledek["balik"] = [p for p in (ROOT / "fotky-balik",) if p.exists()]
    return {s: [p for p in ps if bezpecne(p)] for s, ps in vysledek.items()}


def kos_na_disku() -> tuple[int | None, bool]:
    """Kolik MB pojme Koš na disku projektu (None = nevím) a jestli Windows maže rovnou bez Koše."""
    try:
        import ctypes
        import winreg
    except ImportError:
        return None, False
    buf = ctypes.create_unicode_buffer(64)
    if not ctypes.windll.kernel32.GetVolumeNameForVolumeMountPointW(ROOT.anchor, buf, 64):
        return None, False
    guid = re.search(r"\{[0-9A-Fa-f-]+\}", buf.value)
    if not guid:
        return None, False
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, rf"Software\Microsoft\Windows\CurrentVersion\Explorer\BitBucket\Volume\{guid.group(0)}") as k:
            def hodnota(jmeno: str):
                try:
                    return winreg.QueryValueEx(k, jmeno)[0]
                except OSError:
                    return None
            return hodnota("MaxCapacity"), bool(hodnota("NukeOnDelete"))
    except OSError:
        return None, False


def do_kose(cesty: list[Path]) -> None:
    """Přesune soubory a složky do Koše (dají se obnovit)."""
    skript = (
        "[Console]::OutputEncoding = [Text.Encoding]::UTF8; "
        "Add-Type -AssemblyName Microsoft.VisualBasic; "
        "foreach ($p in ($env:KOS_CESTY -split \"`n\")) { if (-not $p) { continue }; "
        "if (Test-Path -LiteralPath $p -PathType Container) { "
        "[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin') } "
        "else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin') }; "
        "Write-Output \"v Koši: $p\" }"
    )
    subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", skript],
                   env={**os.environ, "KOS_CESTY": "\n".join(str(c) for c in cesty)}, check=True)


def main() -> None:
    ap = argparse.ArgumentParser(description="Úklid nepotřebných souborů projektu webu")
    ap.add_argument("--do-kose", metavar="SKUPINY",
                    help=f"čárkou oddělené skupiny k přesunu do Koše ({', '.join(SKUPINY)})")
    args = ap.parse_args()

    k = kandidati()
    celkem = 0.0
    for skupina in SKUPINY:
        ps = k[skupina]
        mb = sum(velikost(p) for p in ps) / 1e6
        celkem += mb
        print(f"\n[{skupina}] {len(ps)} položek, {mb:.1f} MB")
        for p in ps:
            print(f"   {p.relative_to(ROOT).as_posix()}{'/' if p.is_dir() else ''}  ({velikost(p) / 1e6:.1f} MB)")
    print(f"\nCelkem by se uvolnilo {celkem:.1f} MB.")

    if not args.do_kose:
        print("Nic jsem nesmazal. Do Koše: python -E -X utf8 scripts/uklid.py --do-kose skupina1,skupina2")
        return
    if os.name != "nt":
        sys.exit("Přesun do Koše umím jen ve Windows. Nic jsem nesmazal.")
    vybrane = [s.strip() for s in args.do_kose.split(",") if s.strip()]
    nezname = set(vybrane) - set(SKUPINY)
    if nezname:
        sys.exit(f"Neznámé skupiny: {', '.join(sorted(nezname))} (jsou: {', '.join(SKUPINY)})")
    cesty = [p for s in vybrane for p in k[s]]
    if not cesty:
        print("Ve vybraných skupinách nic není.")
        return

    # pojistka: Windows by položku větší než Koš (nebo všechno, když je Koš vypnutý) smazal natrvalo
    kapacita, rovnou = kos_na_disku()
    if rovnou:
        sys.exit("Koš je na tomhle disku vypnutý (Windows by mazal natrvalo). Nic jsem nesmazal.")
    if kapacita:
        velke = [p for p in cesty if velikost(p) / 1e6 > kapacita * 0.9]
        for p in velke:
            print(f"PŘESKOČENO: {p.relative_to(ROOT).as_posix()} má {velikost(p) / 1e6:.0f} MB a Koš pojme jen {kapacita} MB, Windows by to smazal natrvalo.")
        cesty = [p for p in cesty if p not in velke]
    if cesty:
        do_kose(cesty)
    print(f"Hotovo: {len(cesty)} položek je v Koši.")


if __name__ == "__main__":
    main()
