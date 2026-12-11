# 계급장 — 이등병 김민준의 진급기

A first-person 3D military game that runs in the browser (three.js **WebGPU** renderer; it falls back to WebGL2 automatically in browsers without WebGPU support).

## How to run

ES modules don't load over `file://`, so the game needs a local web server.

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in a browser. Chrome or Edge is recommended because they support WebGPU.
Add `?webgl` to the address to force the WebGL2 renderer.

## Controls

| Key | Action |
| --- | --- |
| W A S D | Move |
| Shift | Run |
| Mouse | Look around |
| Left click | Fire |
| Right click (hold) | Aim (iron sights) |
| R | Reload |
| Space / click | Advance dialogue |

## Story (current scope)

1. Cutscene: 06:00 reveille in the barracks room. The bugle sounds, the lights flicker on, and Kim Minjun wakes up, sits up, stretches and gets out of bed ("아침이다." / "나는 이등병, 이름은 김민준이다."). Then he steps out into the morning at the base.
2. Cutscene: the master sergeant (상사) calls out "야, 김민준! 잠깐 와 봐." and Kim Minjun answers "네, 갈게요!"
3. **Gameplay**: walk over to the master sergeant (an objective marker is shown).
4. Cutscene: salute, "상사님, 부르셨습니까?!" / "그래. 오늘 일등병 돼야지." / "들고 있는 그 총으로 쏴 봐. 저 과녁." The targets pop up.
5. **Gameplay**: knock down all 9 pop-up targets at the shooting range (tutorial). Five rise first; each hit raises a new one until all nine are down.
6. Cutscene: "잘했다!" → TO BE CONTINUED

## Structure

- `src/main.js`: renderer, player control, shooting, cutscene direction, story script
- `src/weapon.js`: procedurally modeled AK-pattern rifle (wood furniture, curved magazine) and first-person arms
- `src/human.js`: soldier characters (body rig, blinking, lip sync, gesture animations)
- `src/face.js`: painted-style face texture (eyes, eyebrows, nose, lips; expression changes redraw it)
- `src/world.js`: base map (sky, barracks, flagpole, shooting range, pop-up targets)
- `src/textures.js`: procedural textures (digital camouflage, wood grain, steel, ground, etc.)
- `src/audio.js`: gunshots and ambient sound synthesized with WebAudio
- `lib/`: three.js r187 (MIT license, bundled locally)

Every model and texture is generated in code, so the game needs no external asset files.
