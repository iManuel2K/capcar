# Sound Studio

Find sound recordings and move between the listening desk and recording library.

## Sub-features

- Listening desk navigation.
- Recording search and recovery from an empty result.

## How to get to it (user POV)

Open `/sound-studio` from the public site. The section navigation also links directly to the listening desk.

## Driving it with a browser

Preconditions are a verified local instance and a signed-out browser.

1. Follow the link in the section navigation with `href="#compare"`. Confirm the URL fragment is `#compare` and **Your listening desk** is available.
2. Fill the **Search make, model or engine** search box with `__no_capcar_recording__`. Confirm the page announces **No recordings match those filters.**
3. Clear the query and confirm recording cards return. If testing playback, play a known recording and wait for playback to advance before recording a pass.

## Gotchas

- A visible recording card verifies discovery. Playback needs a reachable audio source and a browser that permits audio.
