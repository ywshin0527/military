# Military Upgrade (밀리터리 업그레이드) — 이등병 김민준의 진급기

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
6. Cutscene: "잘했다!" → promoted to 일등병 (PFC). "감사합니다! 상사님! 충성!"
7. Night, free time ("자유시간이다." / "밖은 어둡다."). Gunfire ("두두두두!") comes from below.
8. **Gameplay**: head down toward the gunfire with your flashlight. The master sergeant is firing into the dark. "크르르르!" "뭐야, 멧돼지!"
9. **Gameplay**: shoot the charging wild boar. Boars have lots of HP (10, headshots count double) and ram you if they reach you, so sidestep and shoot.
10. Cutscene: another boar rams the master sergeant ("악!" / "괜찮으십니까?!"), then "두두두두두!"
11. **Gameplay**: take down the rest of the herd (3 boars).
12. Cutscene: "잘했다, 김민준. 오늘부터 너는 상병이다." → promoted to 상병 (corporal). "충성!"
13. Next day: "「 전체 기상!!! 」" and a whistle. Everybody in the unit heads out of the barracks ("군대에 있는 모두가 나간다." / "오늘은 시험 치는 날이다.").
14. **Gameplay**: walk out to your spot in the formation. The marshal (원수 강대한) briefs the promotion exam from the podium: "다들 잘 들어!! 진급 시험이다. 팔굽혀펴기 10회를 한 뒤, 게이트를 부수고, 과녁 10개를 맞혀라. 문을 열면 멧돼지 10마리가 한꺼번에 덮칠 것이다! 알겠느냐?!" Everyone answers "네!!! 알겠습니다!!".
15. **Gameplay**: the exam (not hard).
    - 10 push-ups: press Space, left-click or the fire button for each rep. Your squadmates count along.
    - Shoot the wooden gate until it breaks.
    - Move to the firing line and hit 10 targets.
    - The pen door opens and 10 boars charge at once. Eight squadmates fight alongside you: they aim at and shoot the boars, and their kills count too.
    - Ad-libs pop up throughout ("멧돼지다!!", "쏴! 쏴!", "민준아, 조심해!", "잡았다!" …).
16. Cutscene: "어이, 거기! 진급시켜라!" / "넵!!" → promoted to 병장 (sergeant). "하... 힘들다." "하지만 병장이 되었다." Your friends are promoted to 상병 too ("내 친구들도 승급했다.") → TO BE CONTINUED

Progress is saved at each gameplay checkpoint (walk to the sergeant, firing range, night, boar herd, exam morning, push-ups, boar rush) in the browser; the title screen then shows a **이어하기 (Continue)** button.

Debug: add `?night` to the URL to jump straight to the night mission, or `?day3` to jump to the promotion exam.

## Structure

- `src/main.js`: renderer, player control, shooting, cutscene direction, story script
- `src/weapon.js`: procedurally modeled AK-pattern rifle (wood furniture, curved magazine) and first-person arms
- `src/human.js`: soldier characters (body rig, blinking, lip sync, gesture animations)
- `src/face.js`: painted-style face texture (eyes, eyebrows, nose, lips; expression changes redraw it)
- `src/world.js`: base map (sky, barracks, bedroom interior, flagpole, shooting range, pop-up targets, lamp posts and night mode)
- `src/boar.js`: wild boar model, gallop animation and charge AI
- `src/textures.js`: procedural textures (digital camouflage, wood grain, steel, ground, etc.)
- `src/audio.js`: gunshots and ambient sound synthesized with WebAudio
- `lib/`: three.js r187 (MIT license, bundled locally)

Every model and texture is generated in code, so the game needs no external asset files.
