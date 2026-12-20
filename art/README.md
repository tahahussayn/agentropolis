# Art

All images are drawn by the game's own map and sprite code (`web/src/city/`), so they match the app.

| File | Use |
|---|---|
| `banner.png` | README header |
| `social-preview.png` | GitHub social preview, 1280×640 |
| `cast.png` | The six agent roles |
| `city.png` | The full town map |

Regenerate after changing sprites or the map (needs `npm ci` in `web/`, and Chromium):

```bash
node art/render.mjs
```
