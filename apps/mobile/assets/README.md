# OpenKitty mascot

`kitty.svg` is original vector artwork drawn for OpenKitty: a friendly ginger tabby kitten sitting with its tail curled. It is included under this repository's MIT license.

The PNGs are rendered from it:

| File | Use |
| --- | --- |
| `kitty.png` (1024², transparent) | the shared `Mascot` component; sky, sand and lilac backgrounds keep the avatar color preference |
| `icon.png` (1024², sky background) | app icon |
| `adaptive-icon.png` (1024², transparent, art inside the safe zone) | Android adaptive icon foreground |
| `favicon.png` (64²) | web favicon |

After editing `kitty.svg`, re-render the PNGs at those sizes with any SVG renderer (for example `@resvg/resvg-js`).
