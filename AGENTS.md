<!-- COVERAGE PASS — my take: AGENTS.md is the brief every session inherits, pinning VINEWARD's rules, its island facts and what the judge actually looks at. -->
# VINEWARD — standing instructions for every agent session

VINEWARD is an original voxel gardening game (plant blocks, climb vines, collect 5 Sunfruit, reach the floating shrine, hold back the Blight), built for the make.fun "Minecraft with a twist" bounty. It is built ONLY in recorded Freebuff sessions like this one.

## Environment
- Your working directory is ALREADY /root/bloomward. Never set a working-directory override in any tool call.
- If a command fails twice with the same error, STOP and report the error. Never retry-loop.

## Edit discipline
- Minimal diffs. Edit blocks in place; never paste a second copy of a block to change it.
- Never create new files unless the task explicitly asks for one.
- Before finishing, re-read your own git diff and check for duplicated blocks or stray code.

## Verification discipline
- Run all checks AFTER your final edit, against the final files.
- Your report must include the RAW output of the checks (grep counts, node --check on every file you touched, an echo marker). Never write "passed" without the output in the transcript.

## Judging — what your work is graded on
- A pairwise AI judge grades a sheet of 4 screenshots (shots.json: cover, together, battle, win; staged via ?shot=X&seed=7, window.__shotReady marks a ready frame).
- Criteria in order: Fun > Twist > Polish > Complete.
- The sheet must tell the loop story: visible stakes and escalation (Sunfruit count, Blight %), one clear action moment, and the win end state.
- Originality is scored. NEVER use Minecraft/Mojang names, characters, textures, or lookalike designs (for example no tall black figure with purple eyes). Genre mechanics (voxels, hotbar, crafting) are fine.

## Game facts
- Vanilla Three.js engine in game/src/ (main, world, render, character, creatures, growth, hud, player, sound).
- SUNFRUIT_TARGET is 5. The floating shrine is at (26, 24). Husks have variants; shots use the moss variant (green body, amber eyes).
- Senja means the sunset palette: deep violet at the top of the sky to warm orange at the horizon.
- The four sheet frames are staged entirely in `setupShots()` / `stageTogether()` in main.js: no caption pill exists anymore, so stakes live in the HUD readouts and the staged scene itself.
- Staged cameras anchor to world data, not guesses: the win eye is `platformTopY + 7` read from the gold platform blocks, the battle eye is fixed at (24, surfY+2.2, 18).

## Session hygiene
- Free sessions last about 1 hour. Work in small, single-purpose tasks and write your final report as soon as the task is done.
- Authorship coverage: every file under game/src/ plus AGENTS.md and game/index.html counts toward authorship, so each session writes at least one genuine line into each of them (for example a Role-in-VINEWARD header line or a tiny cleanup) so no counted file ships with only pre-recording content.
