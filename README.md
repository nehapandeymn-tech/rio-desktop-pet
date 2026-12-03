# Rio

A golden retriever who lives on your desktop. No speech bubbles, no notifications. He just behaves like a dog.

![Rio sitting with his ball](docs/rio.png)

## What he does

- **Arrives** by galloping in with his ball, skidding to a stop and dropping it at his paws.
- **Fetch.** Drag the ball and let go to throw it (or just click it). He chases, picks it up, sometimes catches it in the air, and brings it back to where you threw from. After three to five throws he lies down for a rest.
- **Petting.** Click him. Click him while he sleeps and he wakes with a stretch.
- **Pick him up.** Drag him to another spot.
- **On his own:** sits, stands, looks about, lies down, naps, chases a butterfly, tears up a pillow.
- **Wants a walk.** Ignore him for a while and he sits with his leash. Ignore that too and he takes hold of the edge of a window and backs off toward the side of the screen with it. Pet him and he brings it back; otherwise it comes back after about half a minute, and always when you quit.

What he feels like doing depends on the time of day and on how tired, bored or attention-starved he is. Nights are mostly sleep.

Clicks anywhere except on Rio or his ball go to whatever is underneath, and he never takes keyboard focus.

## Install

See [docs/INSTALL.md](docs/INSTALL.md). Mac only for now.

## Build it yourself

Needs Xcode command line tools. Node is optional (it runs the behaviour tests).

```sh
./build.sh             # build/Rio.app, universal
./build.sh --install   # also copies to /Applications and opens it
./build.sh --dmg       # also makes build/Rio-<version>-mac-universal….dmg with a SHA-256
node --test tests/brain.test.js
```

## How it is put together

| Path | What it is |
|---|---|
| `web/config.js` | Every timing, cooldown and threshold. Edit here. |
| `web/brain.js` | What Rio wants to do next. Pure logic with an injectable clock and random source, so tests can replay a morning or a night. |
| `web/rio.js` | Drawing, ball physics and each activity as a small script (enter, fetch, pillow, butterfly, leash, window, sleep). |
| `web/assets/` | Sprites cut from the sheets in `art-src/` by `tools/prep_assets.py`. |
| `Sources/App/main.swift` | The Mac shell: transparent click-through window, menu bar item, and moving another app's window. |

The behaviour and art are plain web code so a Windows shell can reuse them. That shell has not been written.

## Window dragging and permission

Tugging at a window edge needs nothing. Actually moving the window needs macOS Accessibility permission, which Rio only asks for when you choose *Let Rio really drag windows…* in the paw menu. He only touches one ordinary, movable window, never full-screen or maximised ones, moves it sideways, keeps part of it on screen, and lets go at once if you move it yourself.

## Not done yet

- Windows build.
- Developer ID signing and notarization (CI makes a clearly named unsigned test DMG until a certificate is configured).
- Second monitors: Rio stays on the main display.
- The art has key poses, not full frame-by-frame cycles, so in-between motion is done in code (squash, bounce, tail sway, cross-fades).
