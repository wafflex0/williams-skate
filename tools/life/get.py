"""Downloads the Rocketbox (MIT) files that bake.mjs and tex.py read. Usage: python3 tools/life/get.py DOWNLOADS   (needs Pillow)

Then: node tools/life/bake.mjs DOWNLOADS people.bin uv.json
      python3 tools/life/tex.py DOWNLOADS uv.json src/life/assets
"""
import os, subprocess, sys
from PIL import Image

OUT = sys.argv[1]
BASE = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/'
AVATARS = {'Female_Adult_17': 'f006', 'Female_Adult_08': 'f008', 'Female_Adult_12': 'f012', 'Male_Adult_04': 'm006', 'Male_Adult_06': 'm011', 'Male_Adult_12': 'm007', 'Male_Adult_16': 'm019'}
CLIPS = {'xy': ['m_walk_neutral_01', 'f_walk_neutral_01', 'm_walk_cool_01', 'f_walk_fast_01', 'm_walk_drunk'],
         'static': ['m_idle_neutral_01', 'f_idle_neutral_02', 'm_idle_look_around_01', 'm_gestic_talk_neutral_01', 'f_gestic_listen_accept_01', 'm_cell_phone_textmessage',
                    'm_sit_chair_idle_neutral_01', 'f_sit_chair_idle_look_around', 'm_idle_dust_01', 'm_gestic_shrug_01']}


def get(path, to, needed=True):
    if not os.path.exists(to):
        subprocess.run(['curl', '-sSf', '-m', '300', '--retry', '2', '-o', to, BASE + path], check=needed)
    return os.path.exists(to)


for d in ('av', 'an'):
    os.makedirs(f'{OUT}/{d}', exist_ok=True)
for kind, names in CLIPS.items():
    for n in names:
        get(f'Animations/all_animations_max_motextr_{kind}/{n}.max.fbx', f'{OUT}/an/{n}.max.fbx')
for name, code in AVATARS.items():
    get(f'Avatars/Adults/{name}/Export/{name}.fbx', f'{OUT}/av/{name}.fbx')
    for part in ('body_color', 'body_normal', 'head_color', 'head_normal', 'opacity_color'):
        png, tga = f'{OUT}/av/{name}_{part}.png', f'{OUT}/av/t.tga'
        # two of the avatars have no hair cards, so no opacity picture
        if os.path.exists(png) or not get(f'Avatars/Adults/{name}/Textures/{code}_{part}.tga', tga, part != 'opacity_color'):
            continue
        Image.open(tga).resize((1024, 1024), Image.LANCZOS).save(png)
        os.remove(tga)
