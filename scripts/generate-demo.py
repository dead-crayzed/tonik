"""Rebuild Tonik's original SVG covers and synthesized 12-second WAV previews.
Run from the repository root: python3 scripts/generate-demo.py
Only the Python standard library is required. These are fictional demo tracks.
"""
from pathlib import Path
from html import escape
import math
import struct
import wave

ROOT = Path(__file__).resolve().parent.parent
COVERS = ROOT / 'public' / 'covers'
AUDIO = ROOT / 'public' / 'audio'
COVERS.mkdir(parents=True, exist_ok=True)
AUDIO.mkdir(parents=True, exist_ok=True)

artworks = {
    'midnight': ('#2d303f', '#dfb4a3', 'NIGHTWAVE', 'MIDNIGHT / DRIVE', '''
    <circle cx="210" cy="175" r="103" fill="#e1a495"/>
    <path d="M0 275 150 165 246 269 325 211 420 281V420H0Z" fill="#4b4c64"/>
    <path d="m0 330 179-112 115 112 126-55v145H0Z" fill="#252a3b"/>
    <path d="m191 260 39 0 115 160H70Z" fill="#a77780"/>
    <path d="m210 271 1 18m2 16 2 25m3 24 5 46" stroke="#efcfb2" stroke-width="4"/>
    <path d="M0 305h420M0 325h420M0 355h420M0 395h420" stroke="#e2b5ba" opacity=".12"/>'''),
    'slow': ('#c6c7ab', '#384934', 'SOFT LANDING', 'SLOW MORNINGS', '''
    <path d="M55 420V167a155 155 0 0 1 310 0v253" fill="#eae3c8"/>
    <path d="M92 420V172a118 118 0 0 1 236 0v248" fill="#899778"/>
    <circle cx="210" cy="161" r="66" fill="#e9c6a0"/>
    <path d="M92 280q100-120 236-30v170H92Z" fill="#596f55"/>
    <path d="M92 340q120-100 236-30v110H92Z" fill="#3e5949"/>
    <path d="M210 53v367M92 211h236" stroke="#eae3c8" stroke-width="7"/>'''),
    'bloom': ('#eed0be', '#7c3d36', 'JUNE & THE SUN', 'IN BLOOM', '''
    <g fill="#cb7658" transform="translate(210 217)">
    <ellipse cy="-67" rx="40" ry="80"/><ellipse cy="-67" rx="40" ry="80" transform="rotate(60)"/>
    <ellipse cy="-67" rx="40" ry="80" transform="rotate(120)"/><ellipse cy="-67" rx="40" ry="80" transform="rotate(180)"/>
    <ellipse cy="-67" rx="40" ry="80" transform="rotate(240)"/><ellipse cy="-67" rx="40" ry="80" transform="rotate(300)"/>
    <circle r="45" fill="#634e37"/><circle r="29" fill="#e6b570"/>
    </g><path d="M210 352v68" stroke="#747a50" stroke-width="8"/>'''),
    'ocean': ('#9bb9b7', '#203f49', 'BLUE DISTRICT', 'OCEAN EYES', '''
    <circle cx="280" cy="115" r="53" fill="#e4e5cc"/>
    <path d="M0 193q105-65 210 0t210 0v227H0Z" fill="#6c999b"/>
    <path d="M0 246q105-65 210 0t210 0v174H0Z" fill="#4b7c85"/>
    <path d="M0 303q105-65 210 0t210 0v117H0Z" fill="#346271"/>
    <path d="M0 360q105-65 210 0t210 0v60H0Z" fill="#274c5d"/>
    <path d="M50 172h130m-70 8h50m120 27h70" stroke="#e1e6d4" stroke-width="2" opacity=".5"/>'''),
    'orbit': ('#555367', '#ece0c9', 'SATELLITE CLUB', 'ANOTHER ORBIT', '''
    <circle cx="210" cy="210" r="95" fill="#b5a2bb"/>
    <path d="M131 157a95 95 0 0 1 133 137c-99 21-150-39-133-137" fill="#928299"/>
    <g fill="none" stroke="#e2c6a5" transform="rotate(-30 210 210)">
    <ellipse cx="210" cy="210" rx="181" ry="58" stroke-width="3"/>
    <ellipse cx="210" cy="210" rx="162" ry="46" opacity=".5"/>
    </g><g fill="#e2d4b9"><circle cx="72" cy="85" r="3"/><circle cx="355" cy="124" r="4"/><circle cx="98" cy="305" r="2"/><circle cx="317" cy="338" r="3"/></g>'''),
    'golden': ('#d6a45d', '#594329', 'MELLOW PEOPLE', 'GOLDEN HOUR', '''
    <circle cx="210" cy="210" r="136" fill="#e7c38a"/>
    <circle cx="210" cy="210" r="105" fill="#d68b4d"/>
    <circle cx="210" cy="210" r="72" fill="#b96c40"/>
    <path d="M0 270q110-40 210 0t210 0v150H0Z" fill="#a0a179"/>
    <path d="M0 319q110-40 210 0t210 0v101H0Z" fill="#707f5d"/>
    <path d="M0 374q110-40 210 0t210 0v46H0Z" fill="#4f634a"/>'''),
}

for name, (background, ink, artist, title, shapes) in artworks.items():
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 420">
    <title>{escape(artist)} — {escape(title)}</title>
    <style>@media(max-width:360px){{.caption{{display:none}}}}</style>
    <rect width="420" height="420" fill="{background}"/>{shapes}
    <g class="caption">
    <text x="24" y="50" font-family="Arial,sans-serif" font-size="10" letter-spacing="3" fill="{ink}">{escape(artist)}</text>
    <rect x="16" y="365" width="388" height="38" rx="3" fill="{background}" fill-opacity=".9"/>
    <text x="26" y="389" font-family="Arial,sans-serif" font-size="15" letter-spacing="2" fill="{ink}">{escape(title)}</text>
    <text x="388" y="389" text-anchor="end" font-family="Arial,sans-serif" font-size="9" fill="{ink}">t.</text>
    </g>
    </svg>'''
    (COVERS / f'{name}.svg').write_text(svg)

# Quiet original synthesized chords; no downloaded recordings or third-party samples.
progressions = [
    [57, 60, 64, 67], [60, 64, 67, 71], [62, 65, 69, 72],
    [53, 57, 60, 64], [55, 59, 62, 66], [58, 62, 65, 69],
]
rate = 22050
for index, name in enumerate(artworks):
    notes = progressions[index]
    samples = bytearray()
    for frame in range(rate * 12):
        t = frame / rate
        fade = min(t / .5, 1, (12 - t) / .8)
        chord = sum(math.sin(2 * math.pi * (440 * 2 ** ((note - 69) / 12)) * t) for note in notes) / 4
        step = int(t * 2) % 4
        frequency = 440 * 2 ** ((notes[step] + 12 - 69) / 12)
        melody = math.sin(2 * math.pi * frequency * t) * math.exp(-6 * (t % .5))
        pulse = .85 + .15 * math.sin(2 * math.pi * .25 * t)
        value = (.15 * chord * pulse + .09 * melody) * max(0, fade)
        samples.extend(struct.pack('<h', int(value * 32767)))
    with wave.open(str(AUDIO / f'{name}.wav'), 'wb') as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(rate)
        output.writeframes(samples)
print('Generated 6 SVG covers and 6 original 12-second WAV demos.')
