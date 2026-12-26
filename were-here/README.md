# We're Here!

A single-player 3D browser game about camping by a lake. See the [main README](../README.md) for how to run and deploy it.

## What is at the camp

- **Motorhome.** Open the door and walk in. Working inside: tap (drink water), two-burner stove, fridge with ingredients and cold beer, cupboards, light, radio, bathroom with a toilet and a shower, wardrobe, dinette, and a bed where you can sleep until the next time of day. Driving is first person with a working rear-view mirror; `V` switches to the chase camera.
- **Burgers.** Take a bun, a patty and cheese from the cooler or the fridge. Fry both sides of the patty on the grill or the stove until the gauges are green. Stack everything on a table and put the top bun on.
- **Beer.** Take cans from the trays and bottles from the crates. Too much of it makes walking and driving harder; water and a shower help.
- **Black ball.** Hold the left button to charge a throw. Toss it up, run under it and press `E` before it lands to catch it. If it lands on you, it knocks you down.
- **Cherkeska.** Five tricks on keys `1`–`5`; different tricks in a row build a combo. `C` puts it on.

## Controls

| Key | Action |
| --- | --- |
| `W A S D`, `Shift`, `Space` | walk or drive, run, jump or handbrake |
| `E` | take, put down, sit, cook, open, switch on |
| `F` | pick up furniture, second action |
| Left button | drink, eat, throw the ball, spin the cherkeska |
| Right button | hold and release to throw what you hold |
| `G` | drop |
| `1`–`5`, `C` | tricks or gestures, put the cherkeska on |
| `V` | first or third person |
| `H`, `L`, hold `R` | horn, headlights, put the motorhome back on the road |
| `Tab` | pause: controls, settings, time of day, bring everything back to camp |

## Code

- `game/sim.js` – the world: physics (Rapier, 60 steps per second), items, cooking, motorhome. The page calls `act()` and reads messages from `drain()`
- `game/world.js`, `game/defs.js` – terrain, item and motorhome definitions
- `main.js` – input, camera, aiming, interface; `mover.js` – walking
- `world.js`, `models.js`, `avatar.js`, `cloth.js`, `gfx.js`, `fx.js`, `audio.js` – models, textures, effects and sounds, all generated in code

Add `?debug` to the address to get the game state as `G` in the console.
