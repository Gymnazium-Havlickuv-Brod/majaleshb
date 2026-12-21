# Vygeneruje public/vzory/slunce.svg: vlnité kulaté paprsky (sytě růžová na světle růžové) pro sekce s třídou .vlny.
# Schválně nesouměrné: střed vlevo dole, paprsky různě široké, každý se vlní jinak a celé se lehce stáčí.
# Spuštění: python scripts/slunce.py   (stejné semínko = stejný obrázek)
import math
import random
from pathlib import Path

W, H = 1600, 1000          # široký formát, ať se v nízkých sekcích na počítači ořízne co nejmíň
CX, CY = 300, 900          # střed slunce: vlevo dole
R = 1800                   # paprsky sahají za nejvzdálenější roh
KROK = 12                  # vzdálenost bodů podél hrany
STOCENI = 0.30             # o kolik radiánů se paprsek stočí na 1000 jednotek délky
PAPRSKU = 12               # počet sytě růžových paprsků dokola
SEMINKO = 2027

rnd = random.Random(SEMINKO)

# nepravidelné rozdělení kruhu: každý díl (paprsek + mezera) jinak velký, paprsek zabírá jinou část dílu
dily = [rnd.uniform(0.7, 1.35) for _ in range(PAPRSKU)]
soucet = sum(dily)
uhel = rnd.uniform(0, math.tau)
paprsky = []
for d in dily:
    perioda = math.tau * d / soucet
    sirka = perioda * rnd.uniform(0.38, 0.6)
    paprsky.append((uhel, uhel + sirka, rnd.uniform(9, 20), rnd.uniform(150, 260), rnd.uniform(0, math.tau)))
    uhel += perioda


def hrana(th0, amp, vlna, faze, ven=True):
    body = []
    rr = list(range(0, R + 1, KROK))
    for r in (rr if ven else rr[::-1]):
        nabeh = min(1.0, r / 260) ** 2  # u středu se nevlní, jinak by se paprsky křížily
        posun = amp * nabeh * math.sin(math.tau * r / vlna + faze) / max(r, 60)
        th = th0 + STOCENI * r / 1000 + posun
        body.append((CX + r * math.cos(th), CY - r * math.sin(th)))
    return body


cesty = []
for a0, a1, amp, vlna, faze in paprsky:
    body = hrana(a0, amp, vlna, faze) + hrana(a1, amp, vlna, faze, ven=False)
    cesty.append('M' + ' L'.join(f'{x:.0f} {y:.0f}' for x, y in body) + 'Z')

svg = (
    f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {W} {H}' preserveAspectRatio='xMidYMid slice'>"
    f"<rect width='{W}' height='{H}' fill='#fac7e1'/>"
    f"<path fill='#ff4fa3' stroke='#ff4fa3' stroke-width='14' stroke-linejoin='round' d='{' '.join(cesty)}'/>"
    '</svg>'
)
cil = Path(__file__).resolve().parent.parent / 'public' / 'vzory' / 'slunce.svg'
cil.write_text(svg, encoding='utf-8')
print(f'{cil}: {len(svg) / 1024:.1f} kB, {PAPRSKU} paprsků')
