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

Taekwondo sparring (chapter 4): **left click** 앞차기 (front kick), **right click** 돌려차기 (roundhouse), **E** 뒤후려차기 (spinning hook, short cooldown). On touch: the 앞차기 / 돌려차기 / 뒤후려 buttons.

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
16. Cutscene: "어이, 거기! 진급시켜라!" / "넵!!" → promoted to 병장 (sergeant). "하... 힘들다." "하지만 병장이 되었다." Your friends are promoted to 상병 too ("내 친구들도 승급했다.")
17. Next day: "오늘은 업무날이다. 나는 태권도를 한다. 오늘은 겨루기 시간이다." Everyone changes into doboks at the outdoor mat and warms up.
18. Sparring: three bouts in a row (이도윤 → 정우진 → 부대 에이스 한승민), each opponent faster, harder-hitting and better at blocking. Mix 앞차기, 돌려차기 and 뒤후려차기: repeating the same kick gets blocked, switching kicks adds a combo bonus, and you should step back when the opponent lifts a leg. Lose and the bout restarts.
19. Ending: "그만! 3연승, 김민준!" → "어이, 훈련해야겠다 친구!"

### Part 2 — 하사 → 원수 (the war)

Ranks: 이등병 → 일등병 → 상병 → 병장 → 하사 → 중사 → 상사 → 원사 → 준위 → 소위 → 중위 → 대위 → 소령 → 중령 → 대령 → 준장 → 소장 → 중장 → 대장 → 원수. Each rank has its own insignia (chevrons, diamonds, 무궁화, stars) on the chest, cap and HUD. Difficulty rises chapter by chapter: more enemies, better aim, harder hits, heavier shelling, elite soldiers.

20. **하사** — NCO selection: pop-up targets drop again after a few seconds; hit 15 in 45 seconds (retry on failure).
21. **중사** — night exercise against the red-helmet-band opposing force (training rounds). Breaking news hints at rising tension with Japan.
22. **상사** — 4 a.m. sirens: Japan declares war and the base is attacked. 오세훈 falls. That night Minjun sits alone with his dog tag; 박태훈 sits beside him and tells him to cry. The promotion comes the next morning, quietly.
23. **원사** — enemy special forces get inside the base at night (**team deathmatch**). Afterwards 강민성 is missing, taken prisoner. Minjun wants to go after him and is ordered not to.
24. **준위** — the eastern front at dusk. 윤재현 is wounded protecting his hometown and evacuated alive.
25. **소위** — **tank battle**: Minjun drives, 이도윤 loads. Their tank is hit and Minjun drags 이도윤 out of the fire. Battlefield commission.
26. **중위** — night assault across the whole front. At dawn Minjun finds 최서준 sitting against the sandbags as if asleep. No last words, no music.
27. **대위** — **helicopter mission** with 정우진; both make it back. Mail arrives: a letter from Minjun's mother.
28. **소령** — a shell lands on Minjun and 상사 박태훈 pushes him clear and dies. A field funeral; Minjun gives the eulogy.
29. **중령** — **prisoner rescue**: storm the camp and find 강민성 alive.
30. **대령** — armored counter-attack with allied tanks. 박지호 is badly wounded and evacuated, and survives.
31. **준장** — the HQ is bombarded and 원수 강대한 falls. Minjun takes command and gives one order: bring as many home as possible.
32. **소장** — **fighter jet mission** (제공권 장악): shoot down 7 enemy fighters with guns and lock-on missiles and destroy the anti-aircraft guns. Allied jets bomb the enemy lines.
33. **중장** — team deathmatch; the enemy commander and his guards appear late (boss health bar).
34. **대장** — final armored battle: hold out in a tank for 100 seconds until the ceasefire: "전쟁이 끝났다."
35. **원수** — epilogue at the base: the friends who came home are there; Minjun speaks to the four names on the memorial → THE END

War combat:
- Every war battle is a free-roaming team battle: move anywhere, use sandbags and ruins as cover.
- Fighter jet: mouse = nose direction, W/S = speed, A/D = turn, hold left click = cannon, right click = missile (locks on to an enemy inside the circle). Auto pull-up near the ground; turn hard when 미사일 경보 appears.
- Graphics quality: the title screen has a **화질** button (자동 · 낮음 · 보통 · 높음 · 최고). 자동 picks a level from the device (GPU, CPU cores, memory) and keeps adjusting while you play: down when frames are slow, back up when there is headroom. Weak devices get fewer trees and grass, no post-processing and a lower resolution; strong devices get bloom, more foliage and sharper shadows. Add `?nopost` to the URL to start without post-processing.
- Health regenerates after a few seconds without being hit.
- A **red ring** on the ground means a shell is about to land, so run.
- Headshots kill instantly.
- Hold the mouse button (or the fire button) for automatic fire; the rifle reloads itself when empty.
- Defense battles: if you go down, the current wave restarts.
- **Team deathmatch**: no fixed line. Both sides keep respawning; first team to the goal score wins. If you go down you respawn at your side (the enemy scores). A kill feed shows every kill.
- **Tank**: W/S drive, A/D turn the hull, mouse turns the turret, left click fires the 120 mm gun (2 s reload), hold right click for the machine gun. Watch for enemy anti-tank soldiers.
- **Helicopter**: W/A/S/D fly, E/Q altitude, mouse aims, hold left click for the cannon, right click fires rockets (they reload over time). Allied helicopters sometimes sweep in and rocket the enemy.
- Touch: joystick drives/flies, drag aims, **사격** = main weapon, hold **조준** = machine gun (tank) / rockets (helicopter).

Progress is saved at each gameplay checkpoint (walk to the sergeant, firing range, night, boar herd, exam morning, push-ups, boar rush, taekwondo, sparring, and every chapter from 하사 to 원수) in the browser; the title screen then shows a **이어하기 (Continue)** button.

Debug: add `?night` to the URL to jump straight to the night mission, `?day3` to jump to the promotion exam, `?tkd` to jump to the taekwondo sparring day, or `?ch=KEY` for any later chapter (`ssg`, `sfc`, `war1` … `war13`, `finale`).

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
