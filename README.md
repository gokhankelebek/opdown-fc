# Topdown FC — prototype (phase 1: feel)

A 2026 take on the classic top-down football game. This first build covers only the **feel**: one player, a ball, a keeper and the pitch.

## Run it

```bash
npm install
npm run dev
```

Open the address it prints (for example http://localhost:5173). `--host` is on, so the "Network" address also works on your phone over the same Wi-Fi.

## Controls

Press **H** (or tap **?** on a phone) for the full list of controls; it shows by itself the first time you play.

| | Keyboard | Gamepad | Phone |
|---|---|---|---|
| Run | Arrows / WASD | Left stick or d-pad | Left thumb (stick appears where you touch) |
| Pass | Tap Space (or K) | Tap A | Tap KICK |
| Shoot | Hold Space | Hold A | Hold KICK |
| Aftertouch (shots) | Steer right after the shot | Same | Same |
| Match stats (game pauses) | I (Esc closes) | | STATS button |
| CPU vs CPU (watch both AIs) | C | | CPU button |
| Match length (5 / 8 / 12 min) | L | | |
| Tuning panel | G | | |
| Reset | R | | |

- **Tap** (under 0.2 s) = a low pass to the man you're facing. **Hold** = a shot when you're facing goal in range; the longer you hold, the higher it goes (it fires on its own at 0.5 s).
- **Hold anywhere else = a longer pass.** The longer you hold, the longer the ball: 18 m at the start of the hold, up to 48 m just before it fires. It goes to the teammate nearest that length in the direction you're facing; a man much closer than you asked for is skipped. With nobody that far that way, it's a lofted ball into space that comes down about where you asked (it then runs on 15-25 m; near the touchline it's the usual weighted push so it stays in play). The power bar says what letting go will do: PASS, LONG 30 m (green) or SHOT (gold). `npm run passlength` checks it: before, every hold went to the man 8 m away.
- **Lofted passes check up.** A lofted pass is struck with backspin: on its first bounce, if nobody's touched it since, it sits down (a lower bounce, about half its pace) instead of skidding on. A long ball into space now runs on 7-11 m after landing (it was 15-25 m). Crosses, deliveries into the box, shots and clearances bounce as before.
- **Aftertouch** is for shots (and volleys/headers): for half a second after the strike, sideways on the stick bends the ball, pulling back lifts it and pushing forward dips it.
- **After a pass the stick belongs to the receiver.** Control switches to him the moment you pass. Leave the stick (or keep holding it the way you passed) and he runs to meet the ball and cushions it; move the stick and you steer him yourself. Running towards the ball, he cushions it; running across or away from it, his first touch takes it that way. Passes have no aftertouch. `npm run passcontrol` checks this.
- **Volleys are for goal.** Pressing as a bouncing or dropping ball reaches you strikes a volley like a shot only when you're facing goal within 30 m. Anywhere else (going in to stop one of theirs, a bouncing ball in your own half) you volley it to the teammate you're facing at pass pace, or with nobody there you cushion it down in front of you. A knee-high bounce used to fly 40–48 m at shot pace, even from your own box. `npm run intervene` checks every touch in the first second after you win the ball.
- **Volley Specialists** (Bellini #9 and Moretti #10 for you; Costa #10 and Mori #8 for Rovers) volley more often. A volley at goal is still a shot from 36 m out (others 30 m) and from more side-on angles. They half-volley lower bounces (from 0.25 m; others need 0.45 m), the timing is half as forgiving again, and they strike it 8% harder. Rovers' specialists, and yours under the CPU, meet a dropping or bouncing ball near the box first time, without a touch. Like any strike, a volley from further out is harder to keep on target. In 16 CPU vs CPU matches the specialists hit 69 of the 70 volleys; 27% of yours and 8% of Rovers' went in (about their usual shot conversion). `npm run volleys` puts a specialist and an ordinary player in the same spots and counts who volleys in matches.
- The ball is **not glued** to your feet. Every touch pushes it ahead, so you have to chase it.
- **Speed with the ball**: dribbling close you run at 92% of your top speed (`dribbleSpeed` in the G panel); knock it further ahead and you sprint flat out. Rovers' man on the ball runs flat out when he has open grass ahead or is just going past your man, otherwise at 90% (97% on a counter) so he can look up and pass. Measured over 8 test matches the average speed on the ball is now 6.5 m/s for you and 6.3 m/s for Rovers (it was 7.1 vs 5.9).

## Graphics (phase 1)

- **HUD:** the controls sit behind a small **H help** chip instead of a long strip that covered the Rovers bar. Phones in portrait get a compact scoreboard, no player card and a smaller radar. The player card is a little smaller.
- **Markers:** the gold ring under your man is smaller and thinner, with an arrow showing which way he's facing (smaller again in the photo cameras). The ball's shadow has a soft edge.
- **Boards:** the pitchside boards lean back 30°, like real ones, so from the high camera you see their face rather than a slanted strip.
- **Pitch:** grass with fine variation instead of one flat green, sharper mowing stripes, slightly worn line paint, and wear in the goalmouths, on the penalty spots and in the centre circle.
- **Light:** a warm afternoon sun, filmic tone mapping (highlights roll off instead of clipping) and soft-edged shadows.

## Midfield: build-up and breaking the lines

Ideas taken from positional play (Guardiola, Arteta) and De Zerbi's build-up, applied to both teams:

- **The pocket:**
  - While the ball is behind the other side's midfield line, one or two attacking or central midfielders stand between their midfield and their back line.
  - They take the gaps between the other side's midfielders, or just outside the end ones, and look for a spot where nobody is within 3.5 m, the pass lane to them is open (out of the defenders' cover shadows), and nobody is right behind them, so they can turn.
  - They keep the spot they picked as long as it stays good, instead of hopping between spots.
  - The holding midfielder never goes, because he's the rest defence. The wingers never go either: they hold the width that stretches the other side's block.
- **What the passer looks for:**
  - The CPU playing your team and the Rovers both look for the pass that breaks the lines: through the other side's midfield line (or its back line too) to a man who is really free (3.5 m).
  - It's worth more when he can turn, and more again when it goes through both lines.
  - The CPU playing your team plays it the moment it's on, after a quick look up.
- **Up-back-through (the third man):**
  - A Rovers player who receives with a man tight on his back sets it first time to a team-mate facing the play.
  - That team-mate then looks for the pass through the lines.
- **Baiting the press:**
  - A patient side's centre-back or holding midfielder with nothing on waits on the ball for up to about a second, inviting the presser on.
  - When the presser commits, the pass goes to the man he has left free.
- **Patient build-up:**
  - In their own half, a patient side moves the ball rather than running with it until it has had a few passes.
  - It circulates on two touches to a man who is free, instead of standing on the ball.
  - The patience is in not forcing it forward, not in holding it.
- **On screen:**
  - While you have the ball, a small cyan triangle appears under a team-mate who is free between their lines with the pass on.
  - A completed pass through their midfield flashes "LINE BREAK", or "THROUGH THEIR LINES!" through both lines.
  - The match stats have a "Line-breaking passes" row.
- **Measured:**
  - `npm run midfield` measures, for each side: passes per spell of possession, the share of spells with 5 or more passes, line-breaking passes per 100 completed passes, receptions between the lines per 100, the man on the ball's open, forward and beyond-midfield options, up-back-through moves, passes lost in your own half, shots and goals.
  - In CPU-vs-CPU tests, the CPU playing your team receives between the lines a little more often and plays up-back-through more often. It also loses slightly more passes in its own half, and possessions are a little shorter.

## Losing the ball: counter-press, sprint back, one man up (`npx tsx tools/transition.ts`)

What the computer-run players do when their side loses it (both sides; never the man you're on, nor player 2's):

- **Counter-press (5 s):** the two or three nearest the ball when it was lost (within 18 m). The nearest goes to the
  ball, goal-side of it; the others step into the passing lanes, between the ball and the nearest men it could go to
  (each his own lane, at least 5 m from the others). Not when it's lost in your own third (protect the box), and not
  against a keeper with it in his hands (everyone gets back). After five seconds they drop like the rest.
- **Sprint back:** everyone else the wrong side of the ball turns and sprints the shortest way back, in his own
  channel: straight to his place in the shape if that's behind the ball, else to his channel a few metres goal-side
  of the ball. A striker goes no deeper than the edge of his own third.
- **One man up:** normally the lone striker (the higher one with two). He doesn't get behind the ball but comes to
  about 15 m ahead of it (never past halfway), to be found on the counter. With the ball deep in your own third and
  the team penned in, the quickest winger stays up instead, and the striker gets back too.
- **No sprinting backwards:** running the way his back is turned a man manages about 65% of his top speed, sideways
  85% (backward running is 60–70% of forward speed, Uthoff). To go flat out he has to turn and run, and they do: a
  man sprinting back faces the way he's running, not the ball. (Not the man you're on.)
- It's only from when they've really got it (on a man's feet, or their own pass on its way): a cross or a shot of
  yours that comes off one of them doesn't send your men back.

Measured (6 CPU vs CPU matches): before, Rovers' men caught upfield jogged back facing the ball (5 m/s); now 93% of
the ones going back fast turn and run, and they sprint (6–8 m/s). A quick counter still outruns them (the ball moves
faster than any runner), so the count of men behind the ball still falls over a long counter, but they're right
behind it, pressing from behind.

Difficulty retuned (Rovers are better in transition now): Normal is a little kinder than before (passes ×1.15,
shots ×1.12, pace ×0.98, tackles ×0.92, keeper ×1.1, reading ×1.1), Hard ×0.85 / 0.9 / 1.02 / 1.08 / 0.9 / 0.88.

## Wingers on the ball: run with it, cross, cut inside (`npm run wingers`)

The CPU on your side (C, and the tests) used to have its wingers give the ball up straight away, and cross only from
the byline. Now a winger who gets it:

- **makes a plan, once, when he gets it**: cut inside or go down the line (an inverted winger, his stronger foot on
  the inside, cuts in 70% of the time; the others 40%), and whether he goes himself or looks for a runner;
- **runs with it** when he has room or only his full-back to beat (one man within 8 m, nobody else within 12),
  instead of passing it straight back inside or slipping the striker in every time;
- **cutting inside** drives across the front of the box towards its corner and **bends a shot** at the far post from
  there (from inside 25 m), without waiting for a clear lane;
- **going down the line** whips in an **early cross** from level with the box when a team-mate in it is free (more
  likely the more men are in there and the further on he is), or goes on to the byline for the cut-back.

Measured over 12 CPU vs CPU matches (8 minutes each):

| | your side before | your side now | Rovers | real football |
|---|---|---|---|---|
| Crosses a match | 2.8 | 4.7 | 3–4 | |
| Goals from crosses | 17% | 19% | 15–17% | 15–20% |
| Wingers' share of the shots | 3% | 6% | 18–26% | about 25% |

Your side's wingers still shoot far too little: they have the ball in the attacking third only about a fifth of the
time and lose it often when they take a man on. That's the next thing to work on (their dribbling against a full-back).
Rovers' wingers are close to real.

## Difficulty: Easy / Normal / Hard (`npm run difficulty`)

On the title screen. Only Rovers change; your side is the same at every level.

| | Easy | Normal | Hard |
|---|---|---|---|
| Their passes stray | ×1.7 | ×1.15 | ×0.85 |
| Their shots stray | ×1.5 | ×1.12 | ×0.9 |
| Their pace and acceleration | ×0.93 | ×0.98 | ×1.02 |
| Their chance of winning a tackle | ×0.72 | ×0.92 | ×1.08 |
| Their keeper's reaction time | ×1.4 | ×1.1 | ×0.9 |
| Their defenders reading a ball in behind | ×1.35 | ×1.1 | ×0.88 |

With the CPU playing your side, 12 matches at each level (same seeds, every Rovers system): Easy 3.5–1.5 a match
(won 9, drew 1, lost 2), Normal 1.8–2.5 (2–4–6), Hard 0.7–3.3 (0–2–10).

## Your wingers stay high (and get it high)

Your wingers used to wait only 6 m in front of the ball and come back as the short option, so they got most of
their passes around halfway with everyone in front of them (26% of their touches in the attacking third; Rovers'
wingers 60%, real ones 63%). Now:

- In possession, once the ball is out of the back, a winger holds the touchline high: on the shoulder of their
  full-back, a few metres short of their back line (onside), pinning him.
- While the ball is short of the final third, wingers and strikers aren't picked as the short support options (the
  midfield and the full-backs give those), so they stay up.
- The CPU on your side (C, and the tests) now plays the ball out to a winger who's high, wide and free with the lane
  open, often a diagonal.

Result (8 CPU vs CPU matches): your wingers' touches in the attacking third 26% → 33–42%; your strikers' touches in the
box 11% → 22–24%; with the CPU on your side against Rovers on Normal, 1.8–2.5 a match (it was about 1.0–2.9).

The tactics test (`npm run systems`) plays Rovers against a very simple scripted bot (it runs and shoots, and hardly
ever scores): its score column (20–0 and so on) says nothing about the real CPU, so it's now labelled "vs test bot".

## Camera from the other end (`B`, the ⇅ chip)

`B` (or the ⇅ chip next to the camera chip) turns every camera round 180°: top, TV, low TV, end-on, tactical and
player all look from Rovers' end, so Rovers attack up the screen. Your stick turns with it (up is always up the
screen), and so does the radar. It's remembered. Online, the guest's game (he plays Rovers) turns round by itself
when he joins, so he attacks up his screen; `B` turns it back.

## Title screen and match settings (`node tools/menu.mjs`)

The game opens on a title screen (after the "Menu" artboard in *Topdown FC — Look of the Game*) instead of going
straight into a match. Nothing plays behind it.

- **Quick match:** a match with the settings below, through the line-up sheet as before.
- **Difficulty:** Easy, Normal or Hard (see below).
- **Opponent:** Rovers' four ways of playing (Positional play, Man-to-man press, Mid-block & break, Direct & set
  pieces) or *Surprise me* (one of them at random, unknown until kick-off). `T` still switches it mid-match.
- **Match length:** 5, 8 or 12 minutes. **Weather:** clear, rain, snow. **Time of day:** afternoon, sunset, night.
- **Players:** 1 player, 2 on this computer, or online (opens the 👥 panel).
- On the right: the next match (the opponent's style in a sentence, the conditions), and your last five results
  (W / D / L, kept in the browser) with the last score.
- Keys: `↑↓` choose, `←→` change, `Enter` select, `Esc` back. Gamepad: stick or d-pad, `A`, `B`. Mouse: click a row,
  or its `‹ ›` arrows.
- In a match, `Esc` (with nothing else open) or the **☰ Menu** chip brings it back with **Resume** on top; the match
  waits behind it. The settings are remembered for next time.

## Fatigue: legs, technique and concentration (`npm run fatigue`)

Two kinds of tiredness:

- **Sprint energy (seconds):** a few seconds of full sprint, set by stamina. Sprinting empties it, jogging refills it at
  about 60% of the rate. Empty: 12% off his top speed until it comes back.
- **Match fitness (100% → never below 35%):** drains all match, fastest when sprinting, hardly at all walking. Low stamina
  tires faster, the Engine trait 30% slower. Half time gives back 6%; a substitute comes on at 100%. A tired man
  sprinting has a small, growing chance of a knock, and the managers take off their tiredest players.

What fitness costs him:

- **Legs:** up to 8% off pace and acceleration, up to 40% off his sprint energy.
- **Technique (new):** below 90% fit it starts to show, and at 40% it's at its worst: passes and crosses up to 35% less
  accurate, shots and headers up to 30%, a heavier first touch (25%), heavy touches more often, a little slower to turn
  (8%) and a little less on his shot (4%). Rovers' passes and shots tire the same way.
- **Concentration (new):** a tired midfielder or forward heading back towards his own goal jogs instead of sprinting,
  up to 30% slower (a hard worker, high work rate, much less). Not the defenders or the holding midfielder, and never
  when he's going for the ball.

Over 16 CPU vs CPU matches: pass completion goes from 84.4% in the first quarter of the match to 82.6% in the last (it
didn't drop at all before), and the last sixth of the match is the highest-scoring, with 21% of the goals (real football:
about 22% of goals in the last 15 minutes).

## Attackers off the ball: runs in behind, through balls, two up front (`npm run attack`)

Measured over 30 CPU vs CPU matches (6 against each Rovers system, plus 6 with your side in a 4-4-2), before → after:

| | before | after |
|---|---|---|
| Your through balls that reach the runner | 0 a match (every run was called off) | 2.5 a match (28% of 9.2 played), 1.9 received beyond their line |
| Your shots / xG / goals a match | 3.1 / 0.6 / 1.0 | 4.3 / 1.0 / 2.0 |
| Rovers' through balls that reach the runner | not measured | 2.7 a match (80%) |
| Your 4-4-2 strikers split one short, one long | about 30% of the time | 32–43% depending on the sample |

- **The through ball goes into space.** A run in behind used to need the runner to be "free" before anyone passed to him,
  but a man on their last line never is until he's past it, and by then he's offside, so every run was called off. Now the
  pass is played the moment he goes, while he's still onside, into the space beyond their line on his run (not to his feet
  among them), weighted to arrive as he does and short of their keeper. He runs onto it at full pace.
- **Through the widest gap in the line.** The passer tries a few spots either side of the runner's path and plays it
  through the one that passes furthest from any defender (and the keeper). If none is on, he doesn't force it.
- **Defenders have to read it and turn.** Defenders near the runner who were facing the ball (as you defend) lose a moment,
  0.12–0.42 s depending on how square they were and their positioning, before they can chase. One already turned and running
  back loses nothing. This works both ways: Rovers' through balls catch your defenders the same way.
- **Two up front split.** In a 4-4-2 or 3-5-2, while one striker is on their last line (or running in behind), the other comes
  short into the space in front of their centre-backs, about 7 m across from him, to link the play.
- Still short of real football: strikers get only 5–9% of their touches in the box (real ones about 30%), because crosses
  are rare in this game, and your side finds a free man between Rovers' lines much less often than Rovers do against you
  (13% vs 38% of attacking time).
- Fixed on the way: a goal by a man substituted at the stoppage his goal made wasn't added to his match stats.

## Two players: same computer or online (👥)

Live at **https://topdown-fc.vercel.app** (every push to `main` on GitHub deploys it).

The 👥 chip (top right) picks who's playing:

- **1 player**: you are TFC against the computer, as before.
- **2 players · this computer**: player 1 is TFC on `WASD` + `Space` (`Q` keeper, `E` switch player), player 2 is Rovers on the
  `arrows` + `Enter` (or right `Shift`). Gamepads: with two plugged in, one each; with one, it's player 2's
  (player 1 stays on the keyboard). Either button starts the rematch at full time.
- **Online · host a match** (title screen → Players, or the 👥 chip): you are TFC and get a 4-letter code and a
  **join link** (Copy link). Send the link to the other player.
- **Online · join**: open the link (straight in, nothing to type), or type the code. You are Rovers. Both computers
  play the match (see *How online works*): your man answers your stick straight away, as on your own. The host's
  choices (opponent, length, weather, line-ups) are the match's; your keys for those do nothing.
- **Lobby**: the host waits on the title screen; it says when player 2 is in, and the guest's screen says
  *Waiting for the host to start the match*, then *The host is picking his team*. The host picks **Quick match** and
  you kick off together. (If someone joins mid-match, he joins that match.)
- **Rematch**: at full time either player's button starts it (the guest's screen says so).
- **Dropped line**: if the guest's Wi-Fi drops, his game says *reconnecting* and tries again by itself every two
  seconds for a minute and a half; the host keeps his place (the computer plays Rovers meanwhile) and sends him the
  whole match again when he's back. Quiet for 6 seconds counts as gone.
- **Line speed**: the 👥 chip shows the round trip in ms on both computers, and **direct** or **relay**. ⚠ when
  one game has had to wait for the other in the last few seconds (or, on the host's, nothing has come from the
  guest for a second).
- **Intro and goal replays**: either player can skip them; they're skipped on both screens.

Player 2 is always on the Rovers man with the ball, the man a pass is for, or the man nearest it (a light blue
ring; white while he winds up a shot). With the ball: tap to pass to the team-mate most in line with your stick
(or the way you face), hold to shoot (outside 32 m a hold is a long ball). Without it: press next to the man on
the ball to tackle (a slide from a little further out). The computer still runs the rest of Rovers, their
keeper, their set pieces and throw-ins, and their substitutions.

How online works (**rollback**, as fighting games do it): a direct browser-to-browser link (WebRTC) set up
through PeerJS's free matchmaking server, so there's no game server to run.

- **Both computers run the match.** The simulation is exactly repeatable, so the only thing that crosses the
  line each step is the two players' sticks and buttons: 2 bytes each, about 3 KB/s. (Before, the host's
  computer played the match and streamed it to the guest, about 55 KB/s, and the guest's own man reacted only
  after a round trip plus smoothing: on a weak line, a third of a second or more.)
- **Your own input** goes in 2 steps (33 ms) late on both computers, the same for both players; that hides a
  short line completely. For the other player's input, when it hasn't arrived yet, your game carries on with
  his last one; when it arrives and it was different, your game goes back to that step and plays forward again
  in the same frame (from a copy of the match it keeps for every recent step). You see the corrected picture
  at once; sounds and captions go only with a step's first playing.
- **Its own channel.** Inputs go on a channel where a lost or late packet never holds up the next, and every
  packet repeats everything the other side hasn't confirmed, so a lost one costs nothing. The match state and
  messages go on an orderly second channel.
- **Starting together.** When the host kicks off (and whenever he's been in his menus, team sheet or changed
  something with a key) his game sends the whole match, exactly (about 70 KB, once), and both start from it.
- **Checked.** Every half second each game sends a fingerprint of the match; if they ever differ the guest
  is started again from the host's match. The clocks are kept in step: the game that's ahead slows a little.
- **Waiting**: if a line is so slow that one game gets 14 steps (a quarter of a second) ahead, it waits;
  "Waiting for … game" shows if that lasts.

Files: `src/net/rollback.ts` (inputs, guesses, going back and playing again), `src/net/state.ts` (copying,
putting back, sending and fingerprinting the whole match), `src/net/online.ts` (the link). If the guest goes
quiet for 6 seconds the host's Rovers go back to the computer. A very strict network (some school or office
Wi-Fi) can block the link: then try a home connection or a phone hotspot.

Tests: `npm run twoplayer` (player 2's control in the sim), `npm run rollback` (two copies of a minute's match
over pretend lines: same Wi-Fi, across town, a bad line with 5% lost, far away at 110 ms; they must never drift
apart, end exactly the same, and hardly wait), `node tools/online.mjs` (two headless browsers: hosting from the
title screen, joining from the link, the lobby, both copies agreeing, a difference caught and put right, a
rematch started by the guest, a cut line and the reconnect; `DELAY=80` for a slow line; linked through a local
PeerJS server; needs `npm i peer` in `/tmp/peersrv`).

## Cameras (1–6, V, zoom, tilt, turn)

Six camera presets, all following the play:

| Key | Camera | What it is |
|---|---|---|
| **1** | Top | The classic: high above, from behind your goal |
| **2** | TV | High in the stand on the right, side-on |
| **3** | Low TV | Lower and closer from the side, like a touchline camera |
| **4** | End-on | From behind your goal, looking up the pitch |
| **5** | Tactical | Very high: most of the pitch and both shapes at once |
| **6** | Player | Low behind the man you control |

**V** (or the camera chip) goes to the next preset. On top of whichever is on:

- **-** / **=** zoom out and in
- **[** / **]** tilt lower and higher
- **,** / **.** turn round 15° at a time
- **0** puts the preset back as it was

Changes glide rather than cut. A note under the chips says what you've picked, and the camera and
your adjustments are remembered. The stick always turns with the camera: up on the stick is up on
the screen, whichever way the camera faces.

Sound on / off is now **U**, because M was already the radar.

## Sound

The crowd, the ball and the referee. The recorded sounds were made with ElevenLabs (text to sound
effects) and are in `public/sfx`: 15 files, about 1 MB. They're trimmed and levelled, and the
crowd bed and the chant are cross-faded into seamless loops. Everything is mixed live with Web
Audio (`src/audio.ts`).

- **The crowd.** A looping bed whose level and brightness follow the play: louder as you get into
  their half, up again near their box and for your corners and penalties, and a nervous hush as
  Rovers come at your goal. A terrace chant comes and goes, more after a goal. Anticipation rises
  as you break into their final third. There's an "ooh" at a near miss (biggest off the
  woodwork), a roar for your goal and a groan when you concede. The crowd boos Rovers' fouls and
  the referee's calls against you, cheers a Rovers booking, and applauds a change, half time and
  full time.
- **The ball.** Kicks get harder the faster it goes. You also hear passes and touches (any sudden
  change of pace), headers, blocks, bounces off the turf, the keeper's gloves, the post and the
  net. Each repeat is pitched a little differently, and sounds are panned with the ball.
- **The referee.** His whistle sounds at fouls, offsides, penalties and kick-offs, and at half
  time and full time.
- **Weather.** Rain adds its hiss. In the snow the crowd's muffled.

Browsers only start sound after a key or a tap, so it starts with the first one. U (or the 🔊
chip) turns it off and on, and the choice is remembered. Sound pauses when the tab is hidden.

## Matchday squad, formations and injuries

- **The matchday squad.** Before every match (and every rematch) you pick your side from a
  24-man squad: the usual XI, the usual bench and six reserves. Pick the shape (4-3-3, 4-2-3-1,
  4-4-2 or 3-5-2), the eleven, and the seven on the bench. Tap a man, then another, to swap them:
  on the pitch, between the pitch and the bench, or with someone not in the squad. The pitch
  shows each man in his place, outlined green where it's his position, yellow where he can play
  it, and red where he's out of position. The overall rating is worked out for the place he's
  in. Keepers only go in goal or on the bench. "Usual XI" puts the regular side back, and your
  line-up is remembered for next time. Enter or KICK OFF starts the match.
- **The shape during the match.** In the team sheet (P) the formation buttons change your shape
  at once. The men keep their places and the places move: in a 4-4-2 the 10 becomes the second
  striker, in a 3-5-2 the 6 drops in as the third centre-back and the full-backs become
  wing-backs. The Pitch view shows everyone in the shape with his fitness; tap two men to swap
  their places.
- **Injuries.** A hard tackle can leave a knock: he limps for a while, about 14% slower, and a
  bit more tired. Sprinting on very tired legs can do the same. A foul, more often a slide or a
  challenge from behind, can be worse: he can't carry on. The referee holds the restart while
  he's treated, then he's helped off and his side plays a man short until he's replaced. Rovers'
  manager replaces him straight away. For you, the team sheet opens with him marked: pick him,
  then a substitute. The change counts as one of the five, and with none left you play on with
  ten. Knocks (✚) and the injured show in the team sheet and on the profile card.

`npm run lineup` checks every formation (the right number in the back line, a striker up top,
chances made), a picked line-up going out as picked, swaps and shape changes mid-match, and
injuries: how often, helped off, replaced, ten men with no changes left.

## Squads, substitutions and player profiles

- **Benches.** Each side has seven substitutes, one for every line of the team, each with a full
  profile: a style, positions, body, attributes and traits. Substitutes wear numbers 12–19.
- **Match fitness.** Every player tires over a match: sprinting most, running less, walking
  hardly at all. Stamina and the Engine trait slow it down, and half time gives a little back. A
  tired man (the fitness bar going yellow, then red) is up to 8% slower to get going and at top
  speed, and has less sprint in him. That's what substitutions are for.
- **Substitutions (Law 3).** Five changes, made in no more than three stoppages; changes at half
  time don't count as one. A change is made only when the ball's dead. Ask for it in open play
  and it's made at the next stoppage. The new man takes the place in the shape of the one he
  replaces and comes on at the halfway line. If you replaced the man you were controlling, you
  now control the new one. A man who's come off can't come back, a sent-off man can't be
  replaced, and a keeper can only be replaced by a keeper.
- **Rovers' manager.** From the hour he brings on fresh legs for the tiredest, takes off a booked
  defender before he's sent off, puts a forward on for a midfielder when behind late on, and a
  holding man or a defender on for a forward when ahead. He keeps one change back until the
  last ten minutes. In CPU vs CPU the same manager runs your team.
- **The team sheet (P, the TEAM button, or tap the player card).** Both line-ups with each man's
  position, overall rating, fitness, match rating, cards and goals. It also shows the benches,
  the changes made and those waiting for a stoppage. Pick anyone for his profile card: style,
  positions, height, weight, foot and weak foot, all 16 attributes (and the keeper ones), traits
  with what they do, and his match so far. To make a change, pick the man coming off, then the
  one going on; you can cancel a change until it's made. The game waits while the sheet is open.

`npm run subs` checks the rules and the managers over whole matches.

## The end of each half (Law 7)

- **Added time.** At 45 and 90 minutes the board goes up: the clock shows `45+1'` and a green
  `+3`. It makes up for the time lost to stoppages that half: goals (about 0.8 min each),
  penalties, cards, fouls and offsides. The minimum is about a minute in the first half and more
  in the second, as in real matches, and the most is 8 minutes.
- **A penalty is always completed.** If a penalty is awarded as time runs out, the half is
  extended for it. The kick is completed when the ball goes in or out of play, stops, is held by
  the keeper, or is played by anyone but the keeper (a save that runs loose is still live).
- **No whistle mid-attack.** Once the added time is up the referee waits for the ball to go dead
  or be back in midfield with nothing on, half a minute more at most. He never blows with a shot
  on its way.

`npm run fulltime` checks all of this, including a penalty given in the last second of each half.

## Update 56: markings, snow, woodwork, tackles, the middle of the line

- **Markings.** The corner arcs are quarter circles inside the pitch (they were full circles
  spilling outside). The arc on each penalty box is the full part of the 9.15 m circle outside the
  box: it now meets the 16.5 m line on both sides.
- **Snow.** The flakes fall only in the lowest 11 m, so no flake comes close to the camera and
  becomes a big white blob. They're also smaller and fewer. The haze starts beyond the pitch, and
  the pitch is a slightly greyer white, so the kits stand out. The lines are a stronger blue.
- **Posts and crossbar.** The ball is tested against the woodwork along the whole path it travelled
  in a step, not just where it ended up, and it bounces off the round post at the point it first
  touched. A hit square on comes back out. One that catches the inside can go in off the post
  ("IN OFF THE POST!"), and one that catches the outside goes out. Before, a ball could be past the
  line when the post was detected and then be given as a goal or as out. `npm run woodwork` checks
  posts and bar at every pace.
- **Tackles.** A fouled player goes down and stays where he fell for 1.3 s. If the referee plays
  advantage he stayed on his feet, so there's no fall. A slide that wins the ball knocks it a couple
  of metres on, and nobody picks the ball up while still down from a slide. Nobody slides along the
  grass with the ball any more. The off-balance pose isn't used on a man running with the ball.
- **The middle of the line.** When a forward runs at the gap between the two central defenders, the
  nearer one slides across onto his lane and the neighbours close up behind him. The closer the
  runner is to the line, the further the defender moves. A runner through the middle is marked by a
  centre-back (or the holding midfielder), not a full-back dragged in from the flank. How often a
  central runner has a clear lane: your team 38% → 35%, Rovers 33% → 29%. (Later toned down: only
  for a runner within 10 m of the line, so Rovers' build-up isn't strangled.)

## The final third: settling in the box, the cut-back, lines that stay lines

Rovers used to shoot from 23 m on average with only a third of their shots from inside the box,
went for goal even when clean through instead of taking it on to the keeper, and never pulled the
ball back from the byline. When defending, their midfielders and forwards dropped in among the
back four, so the line was lost.

- **Shooting.** In the box, a man with space in front and nobody close keeps going towards the
  keeper (one-on-one) and finishes from close in; he shoots straight away only once he's under
  pressure, close enough, or the keeper is coming. From outside the box they shoot only when
  nothing better is on and the shot is realistic (22 m at most, about 25 m for a Power Striker),
  and first-time volleys only from about 22 m in, not 35 m.
- **To the byline and back.** A wide man in the final third carries it down the line to the
  byline, then pulls it back to a free man arriving (certain at the byline, sometimes a little
  earlier). The same goes for your team's CPU.
- **Filling the box.** When the ball is wide within 36 m of goal, Rovers send men to fixed jobs:
  the striker to the near post, the far winger or a second forward to the far post, a midfielder
  to the penalty spot and one arriving late at the edge. Runs and jobs are kept 4 m apart.
- **Lines that stay lines.** Defending, the holding midfielder stays at least 7 m in front of the
  back line and the other midfielders 9 m; the winger on the ball's side 5 m (to help his
  full-back), the far one 6 m, and the forwards 18 m. Midfielders are never pushed out past the
  ball: once it's between the lines they get back goal side of it.

`npm run finalthird` measures all of this (6 matches by default, `MATCHES=n` for more):

| Rovers | before | after |
|---|---|---|
| shots from inside the box | 34% | 72–75% |
| average shot distance | 23.3 m | 16.5–17.5 m |
| cut-backs per match | 0.06 | 0.4 |
| touches in your box per match | 1.3 | 1.7 |
| midfielders mixed into their back line (average) | 1.20 | 0.35 |

## Defensive shape: the back line as one unit

- **How the back line moves.** Out of possession the back four (or back five) now moves as one line, the way coaches teach a zonal back four (sources: FIFA Training Centre, coachbetter).
  - **A line:** everyone stands at the same height, about 12 m apart across. That's roughly the width of the box (11 m apart for a back five, 9 m right in front of goal).
  - **It shifts:** the middle of the line moves about a third of the way towards the ball's side. The ball-side full-back goes out towards the ball, and the far full-back tucks in towards the far post.
  - **It tilts:** the men further from the ball stand a little deeper, up to about 4 m, to cover the ball played diagonally in behind.
  - **Its height follows the ball:** about 11 m behind it while the man on the ball is under pressure, and 16 m when he has time to look up. A high-press system can hold it higher and a low block deeper. It never drops deeper than just in front of the six-yard box.
  - **It moves smoothly:** it drops quickly and steps up more slowly.
  - **A moving ball:** the line reads where the ball is going.
- **What no longer drags defenders out of the line:**
  - A winger standing offside behind it, or a man on the far side from the ball. Full-backs no longer follow those down to the corner flag.
  - A striker who drops off into midfield. A centre-back only follows him while he's up against the line, or when a pass is on its way to him. Otherwise your holding midfielder picks him up.
  - The other players making room round them: the back line holds its spots.
- **Measured** with `npm run defshape`, which looks at the back line once it has had 3 s to get organised:

  | | your line before | after | Rovers' line before | after |
  |---|---|---|---|---|
  | Front-to-back unevenness (m) | 12.3 | 5.7 | 5.5 | 6.1 (includes the deliberate tilt) |
  | Samples uneven by over 8 m | 72% | 21% | 20% | 24% |
  | Width (m) | 31.5 | 35.9 | 30.1 | 38.0 |
  | Samples with a hole over 18 m | 34% | 14% | 10% | 18% |
  | Full-back down by the corner flag | 5.1% | 0% | 16.1% | 0.3% |

- **Related fixes:**
  - **Runners stay onside:** forwards on both sides now stay a metre inside the offside line, and inside where it's about to be when the line steps up.
  - **The CPU looks before passing:** the CPU playing your team no longer passes to a man who is standing offside.
  - **Free-kick walls:**
    - Defenders who have to get round the ball to reach the wall now go round the 9.15 m circle instead of getting stuck on it.
    - The wall is picked from men already goal side of the ball, never from the player you control.
    - The wall holds its ground while the kick goes past.
    - It jumps, so it blocks up to about 2.3 m: about 1 in 5 of Rovers' free-kick shots hits it.
  - **Long throws:** a long-throw team waits for its big men to get into the box.
- **Goals:** goals per match came down, from about 1.8 to about 1.1 in 5-minute matches. That's mostly because Rovers score much less against your organised line: in 16 CPU-vs-CPU matches the CPU playing your team scored 10 to Rovers' 5, against 11–12 before. Midfield and attacking positioning come next.

## Performance and settings (graphics phase 5)

- **Quality (O, or the ⚙ chip, which also shows the frame rate):** Auto, Low, Medium or High. The game remembers your choice.
  - **High:** full sharpness (up to 2× on Retina screens), a big soft shadow map, the whole crowd, outlines on the players, and reflections on a wet pitch.
  - **Medium:** 1.5× sharpness and two thirds of the crowd.
  - **Low:** 1× sharpness, a smaller shadow map with harder edges, a third of the crowd, no outlines, no wet-pitch reflections, 40% of the rain or snow, and half the flying turf.
  - **Auto:** starts on High (Low on a phone or tablet). If the game runs under 40 frames a second for 3 seconds, it drops a level. It never steps back up, so it doesn't flicker between levels.
- **Thinning the crowd:** the fans are shuffled when the stadium is built, so a lower setting thins the crowd evenly across every stand instead of emptying whole stands.
- **Measured:** on a test machine with no graphics card and a 2× screen, Low ran about 2.7 times as fast as High: 6–7 against 2.5 frames a second in the match camera, and 5 against 2 up close.
- **Close-up details:** the faces, collars, cuffs and sock tops only appear in replays now. The match camera is too far away to show them.
- **Photo camera removed:** the P camera is gone from the game. The TV camera and the replays do its job. `npm run screens` still uses the close-ups to check the player models.

## Camera and presentation (graphics phase 4)

- **TV camera (V, or the chip at the top):**
  - It sits high in the stand on the right, so you see the pitch side-on and attack from left to right.
  - Your stick turns with the view, so pushing right runs towards the goal you're attacking.
  - The top camera is still the default. The game remembers your choice.
- **The camera on shots:** when a shot is struck towards goal from inside about 34 m, the camera eases in about 16% closer, then drifts back out.
- **Goal replays:**
  - After a goal you see the celebration live for about 2.5 s, then a replay.
  - The replay covers about 3.5 s before the goal and a little after. It's filmed low on the touchline, at 0.8× speed for the build-up and 0.35× for the finish.
  - A blinking REPLAY badge shows. Press Space or tap to skip.
  - How it works: every simulation step the game notes down everything the picture is drawn from (8 s are kept). The replay puts those notes back one by one, then restores the live state exactly. `npm run replaycheck` plays the same matches with and without replays and checks they come out identical.
- **Effects:**
  - Turf flies up from shots, volleys, tackles and slides (snow in the snow, spray in the rain).
  - The net billows out where the ball hits it.
  - The frame shudders when the ball hits the post or the bar.
- **Match intro:**
  - At the start of every match the camera sweeps round the stadium for about 5 s and settles on the centre spot.
  - A title card shows "TOPDOWN FC vs ROVERS", with the time of day, the weather and the match length. Press Space or tap to skip.
- **Goal caption:** a TV-style caption shows the new score, the scorer and the minute, for example "TFC 1–0 ROVERS · #9 Name · 23'".

## Stadium and atmosphere (graphics phase 3)

- **Stands:** four stands of 16 rows, with concrete corners and a floodlight pylon in each corner.
- **The crowd:** about 10,000 fans. They're blue for us, with an orange block of Rovers fans at the far end and a mix of coats. Some seats are empty. You see the fans behind your goal from behind.
- **How the crowd reacts:**
  - When the ball gets into the last 25 m, that team's fans get to their feet.
  - A shot gets arms in the air.
  - A goal sends them jumping for about 6 seconds, while the other end goes quiet.
  - After about 30 seconds of nothing happening, someone starts a Mexican wave.
  - The fans are drawn on the graphics card (`src/render/stadium.ts`), so they cost very little to animate.
- **Ad boards:** they lean back more, so you can read them from the high camera. The board behind your goal is turned round so its words aren't upside down.
- **Time of day (N, or the chip at the top):**
  - **Day:** an afternoon sun.
  - **Sunset:** a low orange sun, long shadows, and the stand's shadow across part of the pitch.
  - **Night:** the floodlights light the pitch, and the stands and sky are dark. Every player has four faint shadows, one from each pylon.
- **Weather (F, or the chip):**
  - **Rain:** falling rain, a grey sky, and a darker, wet pitch. There are puddles in the goalmouths and the middle, and they reflect the sky and, at night, the floodlights.
  - **Snow:** falling snow, a white pitch with blue lines, and an orange ball.
- **The weather changes how the ball plays:**
  - Rain: the ball skids on, with about 22% less rolling friction and lower bounces.
  - Snow: it dies, with about 45% more friction and much lower bounces.
  - Passes allow for it, because they're aimed using the current friction.
  - In test matches the passing still works: CPU pass completion is 91% clear, 88% rain and 89% snow.
- **Saved settings:** the game remembers your choice.

## Graphics (phase 2)

- **Players:** rounder, smooth-shaded bodies with a face (eyes, brows, nose, ears) and five hair styles: short, buzz, curly, quiff, shaved. Each player's look comes from his name, so he looks the same every match. Boots come in black, white, gold, red, cyan or pink. Keepers wear gloves.
- **Kits:** a collar, cuffs, a crest and a band at the top of the socks, in a trim colour.
- **Outline:** a thin dark ink line around bodies, legs and heads, so players stand out from the grass.
- **Ball:** a proper football, with 12 black pentagons, 20 white hexagons and seams. You can see it roll.
- **Animations:**
  - A fouled player goes down on his back, holding his knee, then gets up after about 1.6 s.
  - After a goal, for about 2 s: the scorer does the aeroplane, his team-mates punch the air, and the other side stand with their hands on their heads.
- **Performance:** the face, collar, cuffs, crest and sock bands are too small to see from the match camera, so they only appear close up (now: in replays).
- **Pose sheet:** `/tools/poses.html` (under `npm run dev`) shows the poses side by side.

`npm run screens <folder>` takes the same screenshots each time (top-down, both photo cameras, a phone in portrait) with a rough frame rate, for before/after comparisons. It needs Playwright (`npm i -g playwright`).

## Passing

You have three teammates: #7 on the left wing, #11 on the right, #9 up front. They keep their shape around the ball.
- **Tap** to pass to the teammate you're facing (within about 38° either side). The pass leads a running teammate and is weighted to arrive at a controllable speed; passes over 28 m are lofted.
- A **white ring** marks the receiver while the ball travels. He runs onto it, and control switches to him when it arrives.
- Nobody in front of you: the tap knocks the ball into space.
- When nobody has the ball, control jumps to whoever is clearly closest to it.

`npm run passes` checks that passes from lots of positions reach their man.

## Crosses, volleys and headers

- A pass from out wide (beyond the edge of the box) to a teammate in the box is a **cross**: lofted to arrive at about chest height. You take control of the receiver straight away. If you leave the stick alone (or keep holding the direction you crossed in), he runs to where the ball will drop.
- **Press the button as the ball reaches him.** Below 1.35 m it's a **volley** (powerful); above, a **header** (aimed down). The window runs from a fraction early to a fraction late; meet it at the sweet spot for a clean strike, mistime it and it flies off.
- Leave the stick alone and he places it in the corner away from the keeper. Push the stick to aim it yourself.
- Don't press at all and he controls it on his chest.
- Works on any high ball in reach: lofted passes, rebounds, parries.

`npm run volleys` crosses from both wings at different timings and reports the results.

## Tap-ins and close-range finishes

Within about 18 m of goal, a **short press pointing at the goal is a placed finish**: low and firm, no power shot needed. (Hold the button for a proper shot, as before.) If a teammate is clearly further forward in that direction, a short press still plays him in.

**You aim it.** Finishes (tap-ins, volleys, headers) go where your stick points. The game only pulls an aim near a post just inside it, and adds a small scuff that grows with distance and speed. Aim for a corner: about 3 in 4 go in. At the keeper: about 1 in 4.

`npm run finishing` compares aiming at a corner, at the keeper, just wide, and not aiming at all.

## How to score

The keeper reads the line of your shot, not the curl, and commits when he dives.
- Straight at him: parried or caught.
- Aim at a corner: about 1 in 3 go in.
- **Aim just outside the post and curl it back in with aftertouch: more than half go in.** That's the shot to learn.

`npm run shots` fires a few hundred automated shots and prints the scoring rates, handy after changing the keeper settings.

## Players

Every player has a profile (`src/sim/profile.ts`): body (height, mass, preferred and weak foot), 16 attributes on a 1–20 scale (goalkeepers get 4 more), a playing style and up to three traits. A rating of 11 reproduces the game's default tuning exactly; higher is better, lower is worse. The design and all ranges: "Topdown FC — Player Styles & Physics".

| # | Name | Style | What he's like |
|---|---|---|---|
| 8 | Tomás Reyna | Orchestrator | Best passer and vision, first touch; slow |
| 7 | Leo Ferrand | Traditional Winger | Small and very fast, whipped crosses, left-footed, weak right foot |
| 11 | Emre Kaya | Inside Forward | Right-footed on the left: cuts in and curls it (Finesse Finisher+) |
| 9 | Marco Bellini | Poacher | Elite finisher, strong in the air (Acrobat, Aerial Threat); lazy without the ball |
| 1 | Ozan Demir (GK) | Sweeper Keeper | Your keeper: quick off his line, good reflexes |
| GK | Jonas Hallberg (opponent) | Shot-Stopper | 193 cm, good reflexes, stays on his line |

New mechanics that come from attributes: **heavy touches** when a low-agility player cuts sharply at full speed, **stamina** (sprint too long and top speed drops 12%; the green bar on the player card), and **weak foot** (a kick far across the way you're running uses your weaker foot: less power, less accuracy).

`npm run attributes` checks that every attribute does what it says: a 5, an 11 and an 18 are measured in the real game, and higher must be better.

## Match: 5 v 5

The game now opens as a match: **TFC v Rovers**, two halves of 2½ minutes (the clock shows 0–90'), your kick-off.

- **Your keeper:** #1 Ozan Demir (purple), a Sweeper Keeper: quick off his line (Rush Out), good reflexes. Same keeper brain as theirs, guarding your goal.
  - **When he has the ball, he's yours** (the ring moves to him, his card shows): stick = aim (and walk with it in the box), **tap = throw** to the teammate you aim at, **hold = kick it long**. Do nothing for 4 s and he rolls it to the nearest man.
  - **Q** (gamepad **Y**, the purple **GK** button on touch) switches you to him any time: the stick moves him around his box, the button **dives** the way you push (or **gathers** it if it's within reach). Press Q again, or play moves upfield, and you're back on an outfield player.
- **Your team's shape:** when you attack, one man always stays back as the holding man (Reyna, or the deepest free man when you're on Reyna), watching their striker. When they have it: the nearest free man closes down their carrier (unless you're already on him), the others mark their most dangerous men goal side — their striker first — and anyone left covers in front of the ball.
- **Their striker:** #9 Viktor Lund, a Target Man: 191 cm, strong (Shield, Power Striker). He hangs on your side of the ball waiting for the counter and heads crosses at goal.
- **They attack:** whoever wins it drives at your goal, passes to the open man when you close him down (lofted over your players if the lane is blocked), shoots from range (Lund from further out), clears it when he's stuck deep.
- **You defend:** your team drops goal-side when they have it, and the nearest free teammate shadows their carrier. The player you control wins it back: run into the carrier, or **press the button** next to him to tackle (from ~1.2–2.4 m it's a **slide**). Miss a slide or come from behind and it can be a foul; in your own box, a penalty to them.
- **Restarts:** kick-off after every goal (to the team that conceded), throw-ins, corners and goal kicks go to the right team by who touched it last.
- Half time after 2½ minutes, full time after 5. **R** (or the kick button at full time) starts a new match.

`npm run match` plays whole matches with a simple bot on your side and checks they reach full time, the ball never gets stuck, both keepers make saves, both teams score, they pass and shoot, and restarts happen. The Node tools only use match mode when asked (`TDFC_MATCH=1`), so the older tests still measure exactly what they did.

## 11 v 11

The match is full-size now: eleven a side on a 105 × 68 m pitch.

**TFC (4-3-3):** 1 Ozan Demir (Sweeper Keeper) · 2 Jaylen Okafor (Attacking Wing-back) · 4 Arne Vos (Ball-Playing Defender) · 5 Idris Bakr (Aerial Dominator) · 3 Mateus Lima (Inverted Full-back) · 6 Sander Holm (Anchor) · 8 Tomás Reyna (Orchestrator) · 10 Luca Moretti (Box-to-Box) · 11 Emre Kaya (Inside Forward) · 9 Marco Bellini (Poacher) · 7 Leo Ferrand (Traditional Winger)

**Rovers (4-2-3-1 with the ball, 4-4-2 block without):** GK Jonas Hallberg · 2 Pablo Ibarra (Defensive Full-back) · 4 Dario Mancuso (Stopper) · 5 Kwame Osei (Cover Defender) · 3 Theo Lindqvist (Attacking Wing-back) · 6 Iker Roldán (Destroyer) · 8 Kenji Mori (Box-to-Box) · 7 Samir Haddad (Speedster) · 10 Rafael Costa (Classic No. 10) · 11 Nico Brandt (Two-way Winger) · 9 Viktor Lund (Target Man)

- Every player has a slot: a spot in the team's shape **with the ball** and **without it**, shifted with the ball (the block moves up and across together, back line stays behind the ball, forwards stay ahead of it).
- **With the ball:** centre-backs hold, full-backs and the pivot drift a little, midfielders and forwards look for a gap near their spot with a clear lane from the ball. When the keeper has it: centre-backs split to the edges of the box, the pivot drops in, full-backs push on.
- **Without it:** the man whose zone the ball comes into steps out; on a pressing trigger the nearest non-centre-back goes in hard and a second cuts the pass inside; a centre-back picks up their striker; everyone else holds the block.

## Rovers' tactical systems (T)

Press **T** in a match (tap the orange Rovers bar on touch) to switch Rovers between four real 2025–27 systems. The research behind them, and which player types fit each, is in the "Modern systems" tab of the Player Styles doc.

| System | With the ball | Without it | Press | Build-up |
|---|---|---|---|---|
| Positional play | 4-3-3 → 3-2-5 (box midfield, inverted full-back) | 4-1-4-1 mid/high block | zonal, on triggers, long counter-press | short, patient |
| Man-to-man press | 4-2-3-1 | funnel wide, then jump man-to-man; high line | 3 go; ball going wide is the trigger | direct after the regain |
| Mid-block & break | 3-4-2-1 | 5-4-1 that waits, traps on the touchline | patient | vertical |
| Direct & set pieces | 4-4-2, two strikers | deeper compact 4-4-2 | back pass / back to goal | long goal kicks, long throws |

Every Rovers corner (and the direct side's final-third throw-ins) sends their three best headers into your six-yard box, near post first. `npm run systems` plays each system and checks it shows its fingerprint (possession and passes for positional play, the highest line and most high turnovers for the press, the deepest block for the mid-block, long goal kicks for the direct side).

### How Rovers attack (late-2026 moves)

Rovers now pick from real attacking moves; the one they're running shows as a white chip in the orange bar, and the radar draws the runner's dashed line.

| Move | Real model | What happens |
|---|---|---|
| Counter-attack | Mourinho's Real Madrid, Inter, Bournemouth | win the ball, forwards sprint into the channels, first pass forward |
| Blind-side run + through ball | Flick's Barcelona (Raphinha, Lewandowski) | a forward drifts behind the last defender; the playmaker slides it through or chips it |
| False-9 rotation | Barcelona / Man City | striker drops, a wide man or 10 runs into the space he left |
| Overload + cutback | Arteta's Arsenal right side | full-back, 8 and winger crowd one flank, go to the byline and pull it back for a first-time finish |
| Switch + 1v1 | Real Madrid (Vinícius), Yamal | play crowds one side, a long switch finds the winger alone, he takes on his man and cuts in or crosses |
| Crosses / box runs | direct and mid-block sides | whenever the ball is wide, striker attacks the near post, far winger the far post, a midfielder the edge |

Each system weights these differently: positional play builds first and leans on rotations and overloads, the press and mid-block counter much more, the direct side switches and crosses. Your defenders now track runners and box arrivals goal-side, fight for headers and block shots. `npm run attacks` plays every system and checks the mix.

## Full-time stats

When the final whistle goes, a stats screen opens; **Space** / **KICK** (or its button) starts a new match. **I** opens the same screen mid-match and pauses the game.

- **Score and scorers** with minutes and assists, and a one-line verdict from the xG ("a smash-and-grab", "unlucky", "a deserved win").
- **Team stats**, you vs Rovers: expected goals, possession, shots, on target, big chances (xG 0.35+), passes completed and accuracy, longest passing move, corners, tackles won, interceptions, keeper saves, fouls.
- **xG race**: each team's chances adding up over the 90 minutes, with a dot for every goal.
- **Shot map**: every shot on one pitch (yours going up, Rovers' coming down); bigger circle = better chance; filled = goal, faded = saved, ring = off target, × = blocked. Plus each side's best chance and what happened to it.
- **Player ratings** for all 22 (6.0 is an ordinary game; goals, assists, chances made, passing, tackles, interceptions, blocks, and for keepers saves, goals let in and clean sheets) and a **Player of the Match** card.
- **How Rovers attacked**: how often they ran each move (counters, runs in behind, overloads, cutbacks…) and the shots and goals each brought.

xG uses a simple angle-and-distance model: about 0.6 from the six-yard box, 0.15–0.2 from the penalty spot, under 0.1 from the edge of the box; headers count about 60%, penalties 0.76. The stats only watch the match, so they never change how it plays. `npm run stats` plays 8 matches and checks the sheet adds up (goals, shots, passes, possession, scorers, ratings, every shot has a result).

## Like on TV (`node tools/broadcast.mjs [outdir] [camera]`)

Compared with Barcelona–Manchester City broadcast pictures:

- **Broadcast camera** (camera chip, or key 3; was "Low TV"): fixed on the gantry high in the main
  stand at halfway (about 21 m up, 30 m back from the touchline), turning and zooming with a long
  lens to keep about 44 m of pitch across the picture, so the pitch is foreshortened and the
  players small, as on television. Zoom and tilt still adjust it.
- **The pitch:** a deeper, less saturated green with softer mown stripes, and a chequerboard round
  each penalty area as on a Champions League night.
- **Kick-off:** both sides stand in their shape through their own half (back four about 30 m from
  halfway, midfield 15–20, forwards towards the circle), not crowded round the circle.
- **Free kicks:** a wall of five on the edge of the box, four at 25 m, three at 30; the other
  side's runners line up just onside on the edge of the area (not standing offside in the six-yard
  box), each with a defender on his goal side, and one man behind on the edge.
- **Corners:** five in the box (near post, in front of the keeper, the spot, far post, back post),
  two on the edge; each marked goal side, plus a near-post man and one in the six-yard box.
- **Stances:** a man jockeying the player on the ball (inside 4–5 m, facing him) goes low and
  side-on with his arms out; men in the wall stand tall, feet together, hands crossed in front;
  while the ball's dead about one in three of the men away from it stand hands on hips, the tired
  ones bent over with hands on knees. (Also fixed: a man who'd just kicked the ball out stayed
  frozen mid-kick for the whole pause.)
- Team spread in open play, measured over three CPU matches (deepest man to the second most
  advanced): about 27 m long and 46–54 m wide with the ball, 21–24 m and 36–39 m without it. The
  widths match TV pictures; without the ball the block is a little more compact than a real one.

## Animation fixes (`npm run anims`, `node lab/shoot.mjs run kick windup`)

- **Arms stuck in the air.** Two timers never ran out: a Rovers man's volley, header and touch
  (he kept the volley pose, leg and both arms up, for the rest of the match: up to 87 s in a test),
  and anyone's throw-in follow-through once play restarted (arms frozen above the head). Both now
  count down in open play like every other animation. So does your own team's slide tackle: it
  lasted until the next stoppage, your man moving about on his knees (and, while he was "still
  sliding", control never switched off him when they had the ball). `npm run anims` checks that no animation
  is left frozen part-way.
- **The kick meets the ball.** The ball leaves the moment the kick starts, but the leg used to
  wind up first and strike a seventh of a second later. Now the strike comes at once, from the
  drawn-back leg, then the follow-through. While you hold the button with the ball at your feet,
  your man draws his kicking leg back (more the longer you hold), so the release looks like a strike.
- **Running arms.** They swing from the shoulder against the legs: the forward arm bent at about
  a right angle, the back arm opening out behind the hip. Before, both forearms stayed held out in
  front, which looked like arms raised from above.
- `lab/poselab.html` (with `node lab/shoot.mjs <set>`): a row of players in one pose sequence,
  seen from the side (run, jog, kick, windup), for checking the animation.

## Rovers defend with one man on the ball (`npm run crowd`)

When you ran at Rovers with the ball, two or three of them could end up chasing you at once (the
men you'd beaten kept running after the ball), which left your team-mates free. Now they defend
like a good side:

- **One man on the ball, one covering.** Whoever's goal side of you and close engages you, even
  if that's the covering man you've run into; another sits behind him on the inside. On a pressing
  trigger two go; a third only to pin you against the touchline.
- **Beaten men get back into shape.** Once someone's in front of you, the men you've already gone
  past stop chasing the ball and run back into their own channels behind it. With nobody in front,
  one of them (the nearest) chases back; near their goal a man you've only just gone past still
  tries to get back at you.
- **Measured** with the computer playing your side, half the matches dribbling at them, 16 matches:
  three or more Rovers going at your man fell from 5.0% of the time to 1.9%, and long spells from
  7.6 to 2.6 a match. They're harder to break down too: the dribbling side's goals went from 2.3 to
  1.6 a match. On Normal your chances dropped (xG 1.61 → 1.08 a match) while theirs stayed the same.

## Picking your opponent

For a single match (**QUICK MATCH**), **OPPONENT** on the title screen picks the club: any of
the seven cup clubs (with their strength in stars) or **Surprise me**. **TACTICS** is how they
play: **Their usual** (each club's own system), one of the four systems, or a surprise. The card
on the right shows who and how; their kit and colours are used in the match.

## Ages

Every player has an age, 17 to 36. You'll see it:
- on his card ("28 years old")
- in the team-sheet lists, as the grey number before his rating
- under the player name in the corner during a match
- with the men to watch
- as the average age of each XI, yours and theirs

A player's age can be set on his profile. Where it isn't, it's worked out from his game, the
same every time:
- the quick ones are young
- players who live on reading the game, with the legs gone, are older
- keepers and old-fashioned roles (an Anchor, a Stopper, a Target Man) are older still
- his name settles the rest

Across every squad the average is about 25.7, like a real top division. For now age is shown
only; it doesn't change how anyone plays.

## Scouting the opposition (`node tools/scout.mjs`)

Before kick-off, the team sheet has two tabs: **TFC** (pick your side, as before) and the
opposition. Their tab is a scouting report:

- **How they play:** their system and shape (for example "Positional play · 4-3-3 → 3-2-5") and
  what that means for you, in a line.
- **Their XI** by line (goalkeeper, defence, midfield, attack), each player with his position,
  shirt number, rating and style. Their XI rating, and how strong a side they are.
- **Men to watch:** their three best outfield players, with their traits.
- **Their bench.**
- **Tap any of them** for his full card: attributes, traits, height, strong foot. On a phone it
  scrolls down to it.

You can kick off from either tab. During the match, the opposition tab in the team sheet (P)
still shows their side, bench and changes as before.

## Hard is properly hard

Hard is now a full step up from Normal, as Normal is from Easy. Rovers pass and shoot more
accurately, run a little quicker, are stronger in the tackle, have a sharper keeper and read the
play sooner, and your tackles get no help. With your side played by the computer over 12
matches:

| | Easy | Normal | Hard |
|---|---|---|---|
| expected goals for – against, a match | 2.05 – 0.66 | 1.61 – 0.86 | 0.93 – 1.12 |
| won – drawn – lost | 10 – 2 – 0 | 6 – 3 – 3 | 1 – 6 – 5 |

(Before, Hard was only 0.3–0.7 expected goals a match tougher than Normal; now it's about 1.)

## One-on-ones (`npm run oneonone`)

You said Rovers were through on your keeper too often, and when they were, they shot too early.

- **Someone drops in goal-side.** When their man on the ball has an open run at your goal
  (you're chasing, or the man who stepped out has been beaten), the nearest of your men who can
  get there in time takes up a spot on the line between him and the goal. So he has somebody to
  beat, not a free run at the keeper.
- **They're slower with the ball.** Rovers no longer dribble at full sprint, just as your
  players don't. Only knocking it on into open space on a break gets them full speed, so a
  defender running flat out can stay with them.
- **Clean through, they run on in.** They run straight at goal, aiming just inside the near post
  to open the angle. They finish from close in (9–13 m, depending on finishing), or when the
  keeper comes out to them, or when a chaser gets right onto them. They shoot to the side the
  keeper isn't, inside the post and low, and they chip a keeper who rushes out at them.
- **Keepers come out to meet them.** A keeper (yours or theirs) comes off his line towards a man
  clean through, about a third of the way, up to 6 m. That cuts down the angle and makes him big.

Measured over 36 computer-played matches (three sets of twelve), compared with before:

| | before | now |
|---|---|---|
| Rovers one-on-ones a match | 2.7 | 1.8 |
| where they shoot from (median) | 17 m | 12 m |
| one-on-ones that go in | 25% | 37% |
| Rovers goals a match | 1.3 | 1.6 |

Fewer one-on-ones, but they're now proper chances that go in about as often as real ones.
Overall goals against went up a little; with this few matches that's within the noise.

## Who you're on (`npm run selection`, `node tools/selmarks.mjs`)

- **Where the ball will really be.** The game works out the ball's next three seconds the way it
  will actually move: up and down in the air, the bounce, the roll and slowing down. Each man's
  time to it is the first moment he can be where it is at a height he can play (feet or a
  header). That allows for turning round if he's running the wrong way, and getting going if he's
  standing still. Control goes to whoever gets there first.
- **High balls** go to the man who'll be under them, not the one nearest the ball now. A white ring
  with a dot marks where the ball comes down until it's down.
- **Your long ball** to a man who can't reach it switches to the man under it, and the pass is
  now his. A pass along the floor keeps you on the man it's for.
- **Your steering counts.** If you've been steering your man at a loose ball, he keeps it unless
  someone else is clearly closer. With their man on the ball, steering at him earns a little more
  leeway.
- **It won't flick back and forth.** The game won't hand you straight back to the man it just took
  you off unless there's a clearer reason. In a CPU match: about 80–90 switches a match, with a
  handful going straight back.
- **The switch button goes down the order:** the best-placed man first, then quick presses take
  you to the second best, the third, and so on. After a pause it starts from the top again. A
  faint broken gold ring always shows who the next press would give you.

## The set-piece camera (`node tools/spcam.mjs`)

- **Your penalty:** the camera cuts to behind the taker, low, looking at the goal, with the
  target, the keeper and the goal in the middle of the picture.
- **Their penalty:** it goes behind your goal, looking out through the net at the taker.
- **Your free kick at goal** (curl or driven): it goes behind the ball on the line to the goal,
  with the wall, the dotted line and the goal in front of you.
- It stays for the ball's flight, about a second and a half, then eases back to your camera. From
  the broadcast camera it cuts, as a TV director would.
- **The stick follows it** the moment it's chosen, whatever camera you play with. Up raises the
  penalty target and left/right moves it across, even with the side-on broadcast camera. At their
  penalty, left on the stick is a dive to the left of the picture, which is also how the hint
  names the taker's favourite side.
- **Y** turns it on or off, and the game remembers your choice (it's in the help screen too).

## Tidy-up (December)

- **Rovers no longer stand on top of each other.** Two markers picking up two of your attackers
  standing together used to end up shoulder to shoulder. Now each Rovers player off the ball
  heads for a spot at least 2.4 m from the ones already taken this step. Pairs closer than 2 m:
  0.11 → 0.08 at a time (`npm run spacing`).
- **Crosses belong to the crossing sides.** An overload out wide only ends in a cross for a side
  that crosses (Direct, Mid-block). Positional play and the press work it inside or pull it back
  instead. Crosses a match for the crossing sides against the others: 4.7 vs 2.6, up from 4.2 vs
  3.8 (`npm run attacks`).
- **Quick key taps are never lost.** On a slow machine, a tap of a direction key could start and
  end between two frames and never be seen. It now counts, for as long as it was actually held.
  This mattered for the keyboard's smooth turns, which the browser check runs at about 10 frames a
  second.
- **The difficulty check measures chances as well as goals.** A dozen matches' goals swing a lot
  on a few finishes, so expected goals (xG) are measured too. It checks that each level gives you
  fewer chances than the one below, and that Easy and Hard are far apart in both chances and
  goals. Over three different sets of 12 matches, xG difference a match: Easy +1.6 to +2.2,
  Normal +0.2 to +0.9, Hard −0.1 to −0.4.
- **Fixed earlier:** a substitute for an injured man inherited his injury.

## Penalties, free kicks and shootouts (`npm run pens`, `node tools/pens.mjs`)

- **Taking a penalty.** A yellow target sits in the goal mouth. Move it with the stick (left/right
  across the goal, up/down for height, as far as just outside the frame). Hold the button for
  power and let go: the bar has a red line at 85%. Below it, a harder penalty is quicker and harder
  to save but drifts further from the target. Past it, the ball starts to fly, and if you hold all
  the way it goes over the bar or wide. How close it lands to the target depends on the taker's
  finishing. A **tap** chips it at about 11 m/s: a Panenka down the middle beats a keeper who
  dives and is caught by one who stays up.
- **Their keeper learns.** He remembers which side your penalties have gone this match and dives
  that way more often. Put five to the left and he goes left nearly every time.
- **Saving theirs.** Hold the stick left or right to dive low that way. Add the button to dive
  high. Press the button alone to stand tall. Touch nothing and your keeper guesses for himself.
  Your choice locks in as he strikes. A dive you choose goes further than one your keeper guesses,
  and height matters: a high dive goes over one along the floor, and a low dive can't reach the
  top corner. Each Rovers taker has a favourite side, which the hint names ("Lund usually goes
  right"). He picks it about two times in three.
- **Free kicks.** Press **switch** (the SWAP button / your switch key) to choose the kick:
  - **Curl it** (the default in range): aim wide of the post and it bends back in. Hold for
    power. A **dotted line** shows the flight as the game will fly it, live as you hold: direction,
    height, curl and dip. About half power from 22 m clears the wall and dips under the bar.
    Aftertouch still works once it's in the air.
  - **Driven**: low and hard.
  - **Cross it**: lofted to the man you're aiming at, with the arc drawn to him.
  - **Short**: tap a pass, hold for a long ball.

  A tap is always a pass to feet.
- **The wall jumps** when it's a shot. Most of them leave the ground from about 0.12 s to 0.6 s
  after the strike and block up to 2.3 m, but a ball along the floor goes under them. One may stay
  down, and he blocks up to head height.
- **Shootouts.** A cup tie that's level at full time goes to penalties you play, instead of the
  automatic result. Five each, then sudden death, and it stops early once one side can't catch
  up. You take every TFC kick and save every Rovers one, at both ends. The scoreboard shows a
  green or red dot for each kick. The shootout's shots and saves don't go into the match stats,
  and the result goes into the cup.
- **Fixed along the way:** a substitute coming on for an injured man inherited his injury timer, so
  he was "helped off" too a few seconds later.

## The cup (`npm run cup`, `npm run clubs`, `node tools/cup.mjs`)

**CUP** on the title screen: eight teams (you and seven clubs) drawn at random into a knockout
bracket. Quarter-final, semi-final, final: win three and it's yours. A draw goes to penalties
(five each, then sudden death: each kick is the taker's finishing against the keeper).

The clubs (`src/sim/clubs.ts`), each with its own name, kit, way of playing and strength (★):

| Club | Plays | Strength |
|---|---|---|
| Castellan FC (green) | Positional play | ★★★★★ |
| Northvale Athletic (red) | High press | ★★★★ |
| Rovers (orange) | Positional play | ★★★ |
| Valemont (teal) | Positional play | ★★★ |
| Ashford United (maroon) | Mid-block & break | ★★ |
| Port Sable (white) | Direct & set pieces | ★★ |
| Dunmore (black and yellow) | Mid-block & break | ★ |

Their squads are built from Rovers' template (the same jobs: a Stopper, a Cover man, a Destroyer,
a target man...) with their own players, and every attribute shifted by the club's strength
(−2 to +2, give or take one a player). With the CPU on your side: Dunmore 3.5–0.3, Castellan
0.8–2.3. Difficulty still applies on top.

Between your matches: a red card, or a second booking in the cup, is a one-match ban; a bad
injury keeps a man out of the next match; tired legs only partly recover (a third of what he
used, plus a little). The line-up screen swaps anyone missing for the best man available for
that place and says so; he's marked BANNED or INJURED in the squad list. The other ties are played
out by strength (the stronger club usually, not always, goes through). The cup is kept in the
browser; NEW CUP starts again. One player only.

## Rule fixes (December)

- **Red cards happen.** A defender level with a man who's through on goal now goes for it
  (before, he ran alongside "jockeying" and never stopped him), so the foul, and the red card for
  denying a clear chance, happen.
- **The whistle on time.** Once the added time is up, the referee blows as soon as the ball's out
  of play (before, the pause after a goal kick held him), and only waits for a shot that's
  actually heading on goal.
- **Finishing counts.** A better finisher picks it out nearer the post, strikes a placed finish a
  touch cleaner, and stays more accurate from range (no change for an average one).

## Keyboard steering (`npm run steer`)

A keyboard only gives eight directions. With **KEYBOARD: Smooth turns** on the title screen (the
default), a quick tap of a key at right angles to the one you're holding turns you part of the way
(about 45° in 0.2 s: a short tap is 10–20°) and you keep that angle when you let it go; tap again
to turn further, hold it for the full diagonal. Turns of more than about 60° (a right angle,
turning round) are instant, and letting go of every key starts afresh, so nothing lags. Both
players' keys in a 2-player game; gamepad and touch sticks are analog anyway. **8 directions** is
the original Sensible Soccer feel. How others do it: the old 8-way games (MicroProse Soccer,
Sensible Soccer, Kick Off) made up for it with aftertouch; EA FC keeps 8 directions on keys and
assists the aim of passes; racing games build the steering up over the time the key is held,
which is what this does.

## Your keeper's kicks (`npm run gkkicks`)

A kick out of his hands (or a long goal kick) is dropped onto one of your men, the way Rovers'
keeper does it: the stick picks the direction, the hold how far (28 m for a quick press up to
65 m for a full hold). He picks the man nearest that, leads him a little, and keeps the landing
inside the pitch (a few metres of error, it's a keeper's kick). With nobody that way he kicks to
the spot itself, still inside the pitch. Before: the kick went where the stick pointed at a fixed
speed, so most went out (52% out of play, 9% to your man, 100% out when aimed wide). Now 0% out
in the same 108 kicks.

## Winning the ball back (`npm run winback`)

- **Who you're put on when they have it.** Control no longer just goes to the man nearest the ball,
  who is often behind their carrier and can only chase. It goes to the man who can get **in the
  carrier's way** soonest: a stride goal-side of him, on the line he's running (half his running
  direction, half the line to your goal). A man already in front of him wins; a man behind him is
  picked only if nobody can get in front. While their pass travels, you get whoever can cut it out
  or be on the receiver's goal side as it arrives. It doesn't jump away while you're right on the
  carrier or mid-challenge, and only for a clearly better man (`defSwitchMargin`, 0.25 s).
- **Switch yourself:** **E** (gamepad **X** or **LB**, the green **SWAP** button on touch). When they
  have it: the best-placed man (or the next best if that's already you). Otherwise: the next man to
  the ball. Not while the ball is at your feet.
- **Tackling is more forgiving.** Running into their man: 34% → 42% on Normal (48% Easy, 37% Hard),
  a second go comes sooner (0.45 s) and you lose less speed when it fails; fewer fouls from it.
  Pressing the button near him: standing tackle out to 1.45 m (was 1.15; further is a slide), 36% →
  50% on Normal (56% Easy, 45% Hard), next try after 0.5 s.
- Player 2 (Rovers) gets the same: when TFC has the ball he's put on the Rovers man who can get in the way.
- Measured, CPU on your side, 6 matches: you're on the best-placed man 77% of their time on the ball
  (was 33%), goal-side of the carrier 58% (was 19%); Rovers have it 63 s a match (was 75), shots 7.2
  (was 10.2), won back 4.3 a match (was 3.5).

## Area control (spacing)

Both teams keep their shape instead of bunching up:

- **Spots make room.** After every player picks his spot, spots that are too close get pushed apart: 6 m when defending, 8 m when attacking. Deliberate jobs stay put (the presser, the cover man, markers, the runs in Rovers' attacking moves, the man on the ball, the man a pass is going to) and everyone else makes room around them.
- **Lines stay lines.** Defending deep, the back line, the midfield and the forwards keep a few metres between them instead of all dropping onto one line next to the ball.
- **One marker per opponent.** Their striker used to get two of your defenders.
- **Personal space.** Teammates who drift within about 3.5 m of each other ease apart instead of running through each other. Players contesting the ball and the man a pass is going to don't, and your own player is never pushed.

`npm run spacing` measures it over full matches (set `WHY=1` to see what bunched players were doing):

| | Before | Now |
|---|---|---|
| TFC: 3 teammates within 3 m | 1.8% of the time | 0.2% |
| TFC: two closer than 2 m | 0.15 pairs at a time | 0.05 |
| Rovers: 3 teammates within 3 m | 2.5% | 1.4% |
| Rovers: two closer than 2 m | 0.13 pairs at a time | 0.04 |

## Defending fundamentals (`npm run defending`)

Both teams' defenders now follow what every coaching manual teaches, plus the patterns that dominate 2025–26 football.

**The first defender contains.**
- He closes down fast, then slows as he arrives (so he isn't sold at full speed).
- He holds a jockeying distance goal side: about 1 m off a slow man, up to 3 m off a quick, tricky one. He gives more ground the faster the man runs at him.
- He shows him away from danger. Out wide he takes the inside line and shows him down the touchline. In the middle he stands across the stronger foot and shows him onto the weaker one.
- He goes in only when there's a moment: a heavy touch, the man's back to goal, cover behind him (after about a second), the man stopping, or a press trigger. On his own he waits about two seconds for help.
- In the box he stops giving ground, gets tight and stays on his feet to block. A lunge there is a penalty.
- A sharp change of direction right in front of him can wrong-foot him (agility against agility).
- If he's beaten he chases back and can still stick a leg in from behind.

**The second defender covers.** He stands 5–7 m behind the first at an angle, on the inside, ready to step in. A man who's marking someone stays with him unless nobody else can cover. Centre-backs only cover near their box.

**Markers set their distance by the man.**
- Touch tight (under 1 m) on a target man, so he can't hold it up or turn.
- About 2 m off a quick runner, and goal side so he isn't turned in behind.
- Tighter in the box.
- When a pass is played to the man, his marker gets tight before it arrives.
- Rovers' back line and holding midfielder pick up whoever comes into their zone, one each: centre-backs on the strikers, the holding man on whoever drops in front.
- Markers run with their man and read where he's going.

**The back line keeps its line.** A centre-back only steps out to a man near his box, and a full-back only on his flank. Somebody from midfield steps out instead.

**Interceptions need a reaction.** A defender starts stepping across to a pass after 0.14–0.32 s (sooner for a good reader of the game), and goes straight there.

| `npm run defending` | Before | Now |
|---|---|---|
| 1v1: distance off a slow / quick attacker | (runs at the ball) | 1.9 m / 3.1 m |
| Second defender covering (3–9 m behind) | 0% of the time | 100% |
| Marker's distance from a target man / quick runner | 2.2 m / 2.2 m | 0.8 m / 2.2 m |
| Stands across a right-footer's stronger foot | 0% | 100% |

The CPU playing for you takes on a man who's standing off (a cut to the side he's left open, sometimes a feint first). It also shoots inside the box even through bodies, and passes with more room around defenders. Against this defending it creates fewer chances: about 1.9 shots a match, down from about 2.9.

What the research found for 2025–26: man-oriented pressing high up (zonal to man-to-man on a trigger), alternating with deep low blocks; hybrid zonal and man marking at set pieces; more direct play, long throws and set pieces; and rest defence behind attacks. Rovers' four systems already cover the pressing and block patterns.

## Compared with real football (`npm run realstats`)

`npm run realstats` plays 10 CPU vs CPU matches against each Rovers system (`MATCHES=25` for more) and prints the numbers to compare with Premier League averages. A match is 90 minutes on the clock but 5 real minutes, so counts (shots, passes, throw-ins) can't match a real match; rates and shares should.

What the realism pass changed:

- **Shooting.** A struck shot is never perfect: the scuff grows with the square of the distance (small from 11 m, big from 25 m), with power and on the run; free kicks and penalties are cleaner. Rovers take two in three shots in the box and only shoot from range when the lane's clear and nothing better is on; their aim isn't always the corner.
- **Keepers.** A diving keeper reaches high shots too. He holds his near post when the ball's on a tight angle (attackers used to dribble along the byline behind him), smothers at the feet of a dribbler who gets right up to him, and guesses a side at penalties. Nobody may stand on a keeper holding the ball (attackers were taking it off him as he rolled it out). Full-stretch saves are turned round the post or tipped over the bar for corners.
- **Blocks and deflections.** Defenders block more shots, and about 40% of blocks go behind for a corner. Crosses into the box are attacked by defenders (a header duel before your header), and some clearances are glanced behind.
- **Headers.** Crosses arrive at head height, and the CPU attacks them.
- **Duels.** Won tackles often poke the ball loose instead of taking it clean (by the touchline, usually out for a throw-in). High balls in midfield are contested in the air. Rushed passes under pressure are less accurate. Your AI presser can give away fouls.
- **Width.** Full-backs and wingers hold the touchline in possession, and wide men in midfield carry it down the line.
- **Interceptions.** A defender gets one go at each pass, judged where the ball passes closest to him (not the first frame it comes into range). He can reach about 1.15 m (a stretched leg). Right at him he almost always gets it; at full stretch it's a toe-poke that's often only deflected. `npm run interceptions` passes past one defender at different distances: a pass straight at him is cut out 96–100% of the time (it was 42%), one a metre away 96% (was 26%), and one two metres away 44% (he can step across to a slow pass). The CPU's own passing gives defenders more room.
- **Facing up a winger.** When you run at them down a wing, the nearest Rovers man goal side of you steps out, takes the inside line and shows you down the touchline. He does this even when it isn't strictly his zone, or when the man whose zone it is has been left behind or is level with you. Defenders within 15 m of the ball drop off side-on, still facing it, instead of turning their backs and running.

| 100 CPU vs CPU matches | Before | Now | Premier League |
|---|---|---|---|
| Goals per match | 2.77 | 2.02 | 2.93 |
| Goals from outside the box | 21% | 8% | 12–14% |
| Shots from inside the box | 59% | 69% | 68% |
| Headed goals | 0% | 6% | 15.6% |
| Goals vs xG | 2.3× | 1.9× | ~1× |
| Shots blocked | 3% | 7% | (higher) |
| Corners per match | 0.0–0.2 | ~0.5 | 10.4 |

Still off: goals per shot are about twice the real rate, and throw-ins and corners are far rarer. Both come mostly from cramming a match into 5 minutes.

## Pass and move (passing options)

When a team has the ball, the man on it gets options around him (both teams, `supportSpots` in `world.ts`):

- **Give-and-go.** Whoever just passed doesn't stand and watch: for about 2.5 s he runs into open space beyond the receiver, ready for the return.
- **Three support runners.** The three nearest teammates take up open spots 10–20 m from where the ball is going: one forward, one square or behind (the safe ball), one further on. A spot has to be free of defenders, with a clear passing lane from the ball, and away from other teammates.
- **They don't get in his way.** Nobody runs into the dribbler's path or past him to get there. A man already beside him stays on his own side and drops off instead of racing him upfield. And a man already in a good, open spot stays there and shows for it.
- **Long balls are harder.** A lofted pass over about 18 m gets less accurate the longer it is, and Rovers only go long when it's a real chance (a runner, a switch of play), not as a hopeful punt.

`npm run passing` measures it over full matches:

| | Before | Now |
|---|---|---|
| Rovers: passes over 30 m | 17% (83% of them landed) | 5–8% (76–90% land) |
| Rovers: average pass | 18–19 m | 16 m |
| TFC (CPU) passes completed | 91% | 95% |
| Passing options when he looks up | about 2.2 | 2.3–2.4 |

## Goalkeepers and the Laws

Both keepers follow Law 12:

- **Hands only inside his own penalty area.** Outside it, a sweeper keeper can still come out to beat an attacker to a through ball, but he clears it with his feet.
- **No hands from his own team's deliberate pass (the back-pass rule) or throw-in.** If a striker is chasing it, or it's rolling towards goal, he comes and kicks it clear.
- **No hands again after releasing it** until another player has touched it.
- **He leaves his own team's ball alone:** a teammate dribbling near the box, or the pass he just rolled out.

`npm run keepers` checks all of this, plus full matches (no keeper ever handles outside his area or grabs it straight back). Against the previous version the same test found the keeper taking back 6 of 6 roll-outs, coming 15–19 m out after his own team's ball, and grabbing the ball 127 times in 4 matches; now it's 8.

## Where each position plays (`npm run heatmaps`)

Every outfield position has a zone, set from real heat maps: where its touches fall by third and in each box (FBref season totals). Every position has a zone for when the team has the ball and one for when it hasn't. The zone sets how far back and forward he goes, how close to the touchline, and, for the wide men, the lane on their own flank. With the ball the team also stays compact: nobody is further behind it than his position allows, and the striker stays ahead of it.

| Position | Real touches (def / mid / att, their box) | Where he lives | Where he rarely goes |
|---|---|---|---|
| Centre-back | 43 / 53 / 4, 0 (Van Dijk 2023-24) | own half and up to 12 m past halfway, inside the lanes | the attacking third, the touchline |
| Full-back | 35 / 38 / 27, 3 (Alexander-Arnold, Robertson; Opta 26.8% att third) | his own flank, up to 24 m into their half (wing-backs behind a back three: to the edge of the box) | the opposition box |
| Holding midfielder | 16 / 59 / 26, 2 (Rodri 2023-24) | in front of the back line, between the centre-backs in the build-up | the opposition box, wide areas |
| Central midfielder | 22 / 54 / 24, 2 (Rice 2023-24) | the middle third, up to the edge of their box | his own box when defending |
| No. 10 | 16 / 47 / 38, 4 (Bruno Fernandes 2024-25) | between their lines | deep in his own half |
| Winger | 10 / 27 / 63, 13 (Saka 2023-24) | his own flank, from halfway up | his own box |
| Striker | 5 / 32 / 64, 30 (Haaland 2023-24) | their half, on their last line, ahead of the ball | his own third, dropping deep to fetch it |

Only positional spots are held to the zone (shape, support, width, depth, overlaps). Pressing, marking, covering, chasing a loose ball, meeting a pass, runs into the box, set pieces, the build-up from the keeper (including the first seconds after he plays it out) and Rovers' planned attacking moves are what they are. A man on the ball at the far end of his zone (a centre-back past halfway, a full-back near the box) passes it on instead of carrying it further. Rovers now decide to cross every half second rather than every frame, so only crossing sides cross a lot.

Measured over 16 CPU vs CPU matches, share of each position's touches in the attacking third, before → after (real): centre-backs 11% → 0% (4%), full-backs 50% → 34% (27%), holding midfielder 20% → 33% (26%), wingers 50% → 62% (63%), strikers 12% → 29% (64%). Strikers used to spend 17% of the time in their own third; now 2%. Strikers still get the ball in midfield more than real ones do: they wait on the defenders' line to stay onside, and crosses (where real strikers get most of their box touches) are rarer in this game. `npm run heatmaps` prints the table and checks the rarely-goes rules.

**Centre-backs on the ball (update 46).** With the ball the centre-backs stay within 16 m of it (was 24 m), so they step up into midfield as the team moves up. In their own third they move it on to a midfielder or full-back rather than dribbling out themselves; in midfield, with nobody within 9 m ahead, they carry it towards halfway. When a midfielder is closed down with nothing on, a free centre-back stepping up in midfield is the outlet: he plays it back and the attack starts again (both sides). Over 32 CPU vs CPU matches, your centre-backs' touches by third went from 69 / 31 / 0 to 47 / 52 / 1 (Van Dijk 43 / 53 / 4); Rovers' from 89 / 11 / 0 to 72 / 28 / 0 (most of the rest is their build-up from the keeper and defending their own box). Goals: you 54 → 54, Rovers 34 → 46 (Rovers keep the ball better instead of forcing it; total goals per 8-minute match 2.8 → 3.1).

**Getting the striker on the ball where it matters (update 45).** Both sides' build-up now looks for the striker first: a free striker in or near the box is the preferred pass (less so for crossing sides, who go wide), the cut-back and the cross go to him when he's free, and he's the one who makes the run in behind (a winger only if he can't). Outside the final third he lays it off and goes again instead of dribbling through midfield. He keeps his zone in the build-up (only the back line and midfield use the build-up spots), and out of possession he stays up near halfway as the outlet for the counter (he used to drop 14 m into his own half).

The table now counts touches the way the real data does (every reception, a touch every 0.35 s on the ball, every pass and shot), not time on the ball, which was biased against the box (a striker takes one touch and shoots). Over 32 CPU vs CPU matches, strikers' touches, before → after (Haaland): their box 9% → 13% for you, 8% → 8% for Rovers (30%); final third 24% → 31% for you, 35% → 34% for Rovers (64%). Your strikers now receive in their own half half as often (27 times in 12 matches, was 58). Goals stayed in balance: you 54 → 62, Rovers 34 → 34. Real strikers' numbers come mostly from crosses and from long spells pinning a side in its box, which this game has much less of; a cross only when the striker himself is free in the box was tried and never fired (deep down he's always marked within 2.5 m), so it was taken out.

## Teammates off the ball (`npm run offball`)

When your team has the ball, your teammates split up the jobs, the way a real attack is spaced:

- **The box.** With the ball wide from about 38 m out, the striker heads for the near post, the far winger for the far post and a midfielder for the far side of the penalty spot (out of the way of a winger cutting inside to shoot). Once the ball reaches the byline a second midfielder arrives late at the edge of the box. Until then he stays near the ball as a passing option. They sprint there but stay level with the last defender until the ball is played in, so they're not offside.
- **The overlap.** A winger on the ball in midfield or their half gets his full-back running round the outside of him.
- **Width.** In their half a winger holds each touchline, especially the far one, ready for a switch of play.
- **Depth.** If nobody's running in behind, someone, usually the striker, stands on their last line to pin it back and be ready to go.
- **The rest defence.** The centre-backs, the holding midfielder and one full-back always stay back. Only one full-back goes forward at a time (on the overlap), so a lost ball doesn't leave two defenders against a counter.
- The short options round the ball (the one-two run, a safe one, one further on) are as before.

The CPU (C) uses them: it pulls the ball back to the man at the spot when it gets to the byline and crosses only as a last resort, from right on the line with a man clearly free.

Measured over 64 CPU vs CPU matches (8 minutes), with your man on the ball in their half, before → after:

| | Before | After |
|---|---|---|
| Far touchline held when the ball's wide | 0% | 32% |
| Someone on their last line | 10% | 27% |
| A short pass with a clear lane | 35% | 47% |
| Someone going round a wide man on the ball | 17% | 24% |
| Men in the box (or level with their line), ball wide in the final third | 0.4 | 2.0 |
| Cut-backs per match | 0.2 | 0.8 |
| Goals (you–Rovers) | 84–95 | 65–75 |

Matches are tighter (fewer goals both ways, same goal difference). Your side scores fewer goals but concedes fewer too. Your teammates used to sit wide open while the CPU cut inside and shot, so 41% of your shots were goals. Now 29% are, which is closer to real football (about 10%).

## Offside, cards and match length

- **Match length:** press **L** for 5, 8 or 12-minute matches (2½, 4 or 6 minutes a half). It works mid-match too: the clock keeps the same match minute. The choice is remembered. Over test matches the goals per match came out at about 1.7 (5 min), 2.8 (8 min) and 3.2 (12 min).
- **Offside (Law 11)**, the way IFAB writes it:
  - **When it's judged.** At the moment a team-mate plays or touches the ball. That includes passes, crosses, shots, headers, volleys, first touches and a man dribbling.
  - **Offside position.** A player is in an offside position if he is in the other half (the halfway line itself is onside), beyond the ball, and beyond the second-last opponent. The keeper counts as one of the last two, wherever he is. Level, within 10 cm, is onside. Being there is not an offence by itself.
  - **The offence.** He's flagged only if he then becomes involved:
    - he plays or touches the ball (a deflection off him counts);
    - he challenges a defender who is playing it;
    - he plays a rebound off the post, the bar, a keeper's save or a defender's block (gaining an advantage);
    - he stands in the keeper's line of sight when a team-mate scores (the goal is ruled out).
  - **When it resets.** Everyone is judged afresh when a team-mate touches the ball again, or when a defender plays it deliberately (controls it, passes, clears, intercepts or tackles, even if it goes wrong). A save, a block of a shot or a deflection doesn't reset it.
  - **Restarts.** No offside straight from a throw-in, a goal kick or a corner. Free kicks and penalties: yes.
  - **The free kick.** It's an indirect free kick to the defending side, where he became involved.
  - **On screen.** The message says who and by how much (for example "OFFSIDE · #9 by 0.7 m", or "by a toe" under 30 cm). A red line across the pitch shows for 2.6 s where he had to be level with.
  - **Runners.** On both sides they hold the line while the ball is at someone's feet and go when the pass is played. Your through-ball runner breaks the moment it's on.
- **Yellow and red cards (Law 12):** after a foul the referee books by how bad it was. Denying an obvious goal-scoring chance outside the box is a red; in the box a genuine attempt at the ball is a yellow (a slide from behind there is still a red). Stopping a promising attack is a yellow about half the time, a slide from behind 40% (3% red), an ordinary foul rarely. A second yellow is a red. A sent-off man leaves the pitch and his side plays a man short (never below seven); if it's your man, control moves to a teammate. Everyone is back, with a clean sheet, next match. A man already on a yellow stays on his feet and picks his moment (Rovers, and your teammates when the computer controls them), so second yellows are rare. Over 24 test matches about one foul in six got a yellow and there were about 0.1 reds a match, close to real football. Cards show in the full-time stats.

`npm run features` plays 24 CPU vs CPU matches at all three lengths and counts offsides, cards, send-offs and the CPU's moves, checking nothing hangs and every offside and new match restarts properly. `npm run offside` goes through 22 cases of Law 11: position, level, the halfway line, a pull-back, the keeper as one of the last two, saves, posts and blocks, a defender's deliberate play, challenging a defender, corners, throw-ins, free kicks, the keeper's line of sight, and Rovers the other way. `npm run laws` sets up each case (offside both ways, onside level with the line, a red for a last-man foul, a second yellow, playing with ten, the reset next match).

## CPU vs CPU

Press **C** (or the **CPU** button) and the computer plays your team too; press it again to take over. The CPU uses the same stick and button you do (`src/sim/autopilot.ts`), so it plays by the same rules:
- On the ball, in order: plays a **one-two** (gives it straight back to the man who just passed to him if he's gone past and is free), slides a **through ball** to a teammate making a **run in behind** (once he's clear and the lane is open), **cuts it back** from the byline to a man arriving at the penalty spot, crosses from wide, passes when it's closed down, otherwise carries it at goal round defenders. It shoots with a clear sight of goal inside about 20 m, or from close in when pressed. Aim and power vary like a person's, so it sometimes misses. A one-two is only played to get past a defender (the passer has run beyond the man between them), never two in a row, so it doesn't ping-pong. In 8-minute test matches it plays about 5 one-twos and 1 through ball a match.
- Off the ball: chases and tackles.
- Restarts: it takes every throw-in, free kick (shooting from 26 m and in), penalty, corner and kick-off; your keeper plays out goal kicks on his own timer.

It's tuned to be a fair match for Rovers: over 12 CPU vs CPU matches, TFC 23–18 Rovers, shots 69–77. `npm run cpu` checks matches finish, nothing hangs, every restart gets taken and both sides make chances.

## Free kicks, penalties, corners, goal kicks, kick-offs

Every dead ball follows the Laws of the Game, for both teams.

- **The ball stands still and must be kicked.** You aim with the stick and tap or hold; you can't dribble off with it (that used to be possible from free kicks, corners, penalties and kick-offs). Wait 14 s and the referee makes you take it.
- **The kicker can't touch it again** until another player has.
- **An own goal straight from a set piece doesn't count**: it's a corner to the other side.
- **Free kicks (Law 13)**
  - Taken where the foul happened.
  - Opponents 9.15 m away until it's kicked.
  - Within 35 m and in front of goal the defending side builds a **wall** 9.15 m from the ball (4 players inside 20 m, 3 to 26 m, 2 beyond), covering the near half of the goal, with the keeper shading the far half. Attackers stay at least 1 m from a wall of three or more.
  - The wall blocks anything that hits it below jumping height. Hold to shoot, then aftertouch: pull back to lift it over, sideways to curl.
  - The specialist takes it: the best shooter for one in range, the best crosser for a wide one.
  - Rovers shoot (over the wall into the near half, or round it into the keeper's half), cross it into the box, play it short, or launch it if they're the direct side. They wait for your wall if they're going for goal.
- **Penalties (Law 14)**: everyone else outside the area and the arc and behind the ball, the keeper on his line, the best finisher takes it. Yours is always a shot (tap placed, hold harder).
- **Corners (Law 17)**
  - From the corner arc.
  - The best headers go to the near post, the penalty spot and the far post, someone waits on the edge of the box, and there's a short option up the line. One centre-back and the holding midfielder stay back.
  - The defenders mark the runners goal-side, with one on the near post and one zonal in the six-yard box.
  - Rovers set up before they deliver.
- **Goal kicks (Law 16)**: kicked off the ground from the goal area, not thrown. The opponents stay out of the penalty area until it's taken.
- **Kick-offs (Law 8)**: everyone in his own half, the other team outside the centre circle; the ball must be kicked.
- **Advantage (Law 5)**: if you're fouled when you're through in their half with nobody in front of you, the referee lets play go on (ADVANTAGE!). The same goes for Rovers.

`npm run setpieces` checks every one of these. In 24 Rovers free kicks from 22–25 m: they shot from about 10, some hit the wall, some tested your keeper.

## Throw-ins

Throw-ins follow the Laws of the Game (Law 15):

- **Where:** from the exact spot the ball crossed the touchline, worked out from its path, not where it stopped rolling.
- **Who:** the full-back on that side in your own half; in the other half whichever of the full-back or winger is closer. The two full-backs with the **Long Throw** trait (Okafor for you, Ibarra for Rovers) reach about 30 m; everyone else 18–25 m, depending on Strength.
- **How:** feet behind the line, both hands on the ball over his head. The pose winds back further the longer you hold.
- **Taking yours:** aim with the stick (it always goes into the pitch); **tap** throws it to the feet of the teammate you're aiming at, **hold** is a long throw that looks for the far man and arrives at head height. A marker shows who you're aiming at, and control switches to the receiver. Wait 12 s and the referee makes you take it.
- **Movement:** while you aim, teammates come to offer options: one down the line, one square, one back, one who runs away and checks back short. Near the opponents' box your two best headers go up for a long throw (only as far as the thrower can reach).
- **Opponents:** at least 2 m from the thrower, and they pick up the runners goal-side.
- **Rovers:** they look up, then throw to the freest man. The direct side, or a Long Throw specialist, sends their big men up and throws it into your box when near it.
- **Rules after the throw:**
  - No goal straight from a throw-in: into the opponents' net is a goal kick, into your own is a corner.
  - The thrower can't touch it again until someone else has.
  - His own keeper can't pick it up.
  - A throw-in isn't counted as a pass. The full-time stats show throw-ins and how many kept the ball.

`npm run throws` checks every one of these, plus Rovers' decisions and full matches.

## Radar

A small map of the whole pitch, bottom right (top right on touch; tap it to make it bigger). **M** shows / hides it.
Your attack goes up the radar like the main view. Blue = your players (gold ring = the one you control), orange = Rovers (white ring = pressing you), purple = your keeper, lime = theirs, white = the ball (bigger, with a shadow when it's in the air). A dashed line shows where your pass is going.

## How the teams play (modern football)

Grounded in current elite-game patterns: most passes are short, keepers now play more short than long, and pressing is set off by specific cues rather than everyone chasing.

- **Build-up from the back.** When a keeper has it, his team takes a build-up shape: Rovers' two centre-backs split to the edges of the box and the Destroyer drops into the pocket; your wide men split, Reyna shows in the middle, your striker pins their last man. Keepers wait for the shape, then play it short to a man who's free (≥ 6 m clear, lane open) and only go long when nobody is.
- **Possession play.** Their man on the ball takes a touch, looks up, and: plays a line-breaking pass if one is on; carries it into free space if there is some; otherwise keeps it moving with a safe pass, sideways or back (circulation). A pass is only "safe" if none of your players can reach its line in time; lofted balls are judged where they come down. Off the ball, every player looks for a gap near his spot with a clear lane from the ball, and re-thinks it every ~0.4 s.
- **Mid-block + pressing triggers.** Out of possession Rovers hold a compact zonal block that shifts with the ball; only the man whose zone you enter steps out. Their striker stands in your passing lane back to your deepest man (cover shadow). The **whole press** comes on when a trigger fires: **a back pass, a heavy touch, a player receiving with his back to goal, the ball by the touchline, or losing the ball (counter-press, 3 s)**. Then the two nearest go at you and the line steps up. The HUD shows "ROVERS PRESS · BACK PASS" etc.
- **Your team does the same:** a zonal line in front of your box, their striker always picked up, the nearest free man shows their carrier inside, and on a trigger (their back pass, receiving facing their own goal, touchline, you just lost it) he goes in for the ball himself (blue PRESS chip).
- **Possession %** is on the scoreboard.

`npm run match` reports passes per spell of possession, possession %, how often keepers go short vs long and how often a keeper's pass is lost within 4 s, and which triggers set off Rovers' presses.

## Opponents: the Rovers back three

Three defenders in orange (in a match, plus their striker), each built from a profile like your players and each defending the way his style says:

| # | Name | Style | How he defends |
|---|---|---|---|
| 4 | Dario Mancuso | Stopper | Marks your striker tight. Steps out early to attack you near his box. Big and strong (Bruiser, Blocker): wins a lot, fouls a lot, throws himself in front of shots |
| 5 | Kwame Osei | Cover Defender | Sits deepest and holds the line. Fast and reads the game (Interceptor+, Jockey): cuts out passes near him, waits for a heavy touch before tackling, almost never fouls |
| 6 | Iker Roldán | Destroyer | Screens in front of the defence and presses you all over midfield (Engine). Slides in from 2 m (Slide Tackler), wins it often, gives away fouls |

- **Tackles** are a duel: his Tackling and Strength against your Ball Control, Agility and Strength, adjusted for timing (ball off your foot, you shielding it, your speed). Lose the duel and he either **fouls** you (free kick; in the box it's a **penalty**) or is left **off balance** for a moment while you go past.
- **Interceptions and blocks:** each defender gets one go at every pass or shot that comes near him. Positioning and the Interceptor / Blocker traits decide how often.
- When they win it they carry it a moment, then **clear it long**. Run into their man to **win it back**.
- Bodies don't overlap; heavier players push lighter ones aside.
- Three defenders against your four attackers: there's always a free man. Dribbling straight at the Stopper is a bad idea; pass around him.

`npm run opponents` checks the styles and ratings: who fouls, who intercepts, who blocks, who presses, who sits deepest, and that higher Tackling / Ball Control / Strength / Positioning each move the numbers the right way. The older test tools run without opponents (set `TDFC_OPPONENTS=1` to include them).

## How the code is laid out

```
src/
  sim/constants.ts   every number that decides the feel (also live-editable with G); a rating-11 player uses exactly these
  sim/profile.ts     player profiles, styles, traits, and physicsFor() turning a profile into per-player physics
  sim/world.ts       the game itself: a 2D pitch plus ball height, fixed 60 Hz step
  sim/autopilot.ts   the CPU playing your team (CPU vs CPU)
  sim/stats.ts       match statistics, xG, player ratings (watches the world after each step)
  render/scene.ts    three.js: pitch, goals, ad boards, camera, lights, ball trail
  render/playerModel.ts  low-poly footballer + procedural run/kick animation
  input.ts           keyboard, gamepad, touch
  hud.ts             score, messages, shot-power bar, touch controls
  statsView.ts       the full-time stats screen (xG race, shot map, ratings)
  main.ts            wires it together, fixed-step loop, tuning panel
```

The simulation knows nothing about three.js. That keeps it deterministic (replays and online play later) and means the look can change without touching the gameplay.

## Next steps

1. A league (everyone plays everyone) beside the cup, and fitness and bans carried through a season.
2. An interactive penalty shootout (now it's worked out from the takers and the keepers).
3. The cup with two players (both on TFC, or one each side).
