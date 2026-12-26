# Wild Camping

A single-player 3D browser game. It needs a browser with WebGL 2. See the [main README](../README.md) for how to run and deploy it. The camp lasts while the page is open: there are no saves.

## Controls

| Key | Action |
| --- | --- |
| `W A S D`, `Shift` | walk, run |
| Mouse or arrow keys | look around. Click the game to capture the mouse. If the browser cannot capture it, hold a mouse button |
| `E` | take an item, use the grill or table, catch the ball, open a door, sit, get up, exit |
| `F`, then `E` | choose an item in an open compartment or fold empty furniture, then take or place it |
| `Q` | put an item down, return a folded set to the trunk, or close an open compartment with empty hands |
| `1`, `2`, `3` | take out a cigarette, take a drag, throw it away |
| Left button or `R` | throw the ball, eat, drink, spin the sword |
| Right button or `T` | second sword trick |
| `W`/`S`, `A`/`D`, `Space` | accelerate and reverse, steer, brake |
| `Esc` | free the cursor and open the menu. The game is paused while the menu is open |

On a touch screen, walk with the left joystick and drag on the scene to look around. The L and R buttons replace the mouse buttons, the button with a bar is the brake.

## Motorhome

The door is on the right side. Press `E`, then walk through or press `E` again. `F` closes it. You can carry food and drinks in and out, large items stay outside.

- **Cab.** Press `E` on the front left seat to drive in first person. Stop, then press `E` to get up. The door and trunk close when you take the wheel. The right seat is for a passenger.
- **Kitchen.** `E` opens the fridge, `F` chooses food, `E` takes it or puts it back. An empty shelf is restocked after 30 seconds. `E` turns on the tap, `F` takes a drink from it. Press `E` on the stove with a patty to cook it.
- **Living area.** `E` works the light switch by the door, the shower and the counter. `Q` leaves an item on the free counter. `E` on the bed or toilet sits you down, `E` again gets you up and flushes the toilet.

## Camp

1. Open the trunk at the back with `E`. `F` switches between two tables, six chairs and the campfire kit, `E` takes the selected one.
2. Turn to a free spot. A green outline means `E` will place the item, a red one means the slope or another object is in the way. `E` sits you in a chair and gets you up; you can eat and drink sitting. `F` folds empty furniture, `Q` returns it to the trunk.
3. For a campfire, place the stones, then press `E` to stack the wood and `E` again to light it. Put it out with `E` before packing it up with `F`.
4. Carry buns, a patty and cheese from the fridge one at a time. Cook the patty for 6 seconds on the grill or stove. With all three on one table, the cheeseburger is ready: take it with `E`, eat it with the left button. Until then `E` takes back the raw patty first, then the other ingredients.
5. Cans and bottles come in two packs of six. An empty pack is refilled after 20 seconds. The ball and the sword are by the crate next to the motorhome.

## Code

- `sim.js` – runs the camp inside the tab, 60 steps per second: actions, cooking, restocking, the ball
- `camp.js` – motorhome, furniture and seats; `world.js` – collisions, aiming and movement
- `app.js` – menu, input and sound
- `game.js`, `models.js`, `scenery.js` – three.js, models and surroundings
- `terrain.js` – ground height for the land, the motorhome and the player. Collisions use a flat map, slopes only tilt the body
- `vehicle.js`, `interior.js` – the motorhome outside and inside

On High and Ultra quality the reflections capture the surroundings while parked and refresh after the motorhome has moved at least 15 m and stopped. Low quality has thinner grass and lower water reflection resolution. Shadow and lake reflection resolution is set when the scene first loads.

Add `?debug` to the address to get the game state as `G` in the console.

## Materials

The panorama and textures in `assets` come from [Poly Haven](https://polyhaven.com/license) under CC0.

- [Hilly Terrain 01 (Pure Sky)](https://polyhaven.com/a/hilly_terrain_01_puresky) – 2K HDR panorama
- [Sparse Grass](https://polyhaven.com/a/sparse_grass) and [Gravelly Sand](https://polyhaven.com/a/gravelly_sand) – clearing, road and shore
- [Rock Face 03](https://polyhaven.com/a/rock_face_03) and [Weathered Planks](https://polyhaven.com/a/weathered_planks) – cliffs, stones, pier and crates
- [Fir Tree 01](https://polyhaven.com/a/fir_tree_01) – bark and needles for the generated trees
