# @chronicle.app/design

Chronicle's shared themes, for chronicle.app and the schema site. It holds
colours and how to switch between them, not components: the sites are built
with different frameworks and keep their own.

## Themes

Slate (the default), Charcoal, Oxide, Olive, and Umber, and five richer
grounds chosen to go with the brand red: Walnut, Tobacco, Moss, Spruce, and
Petrol. Each is a dark ground colour with text to match; all share the paper
and ink colours and #E35051, the brand colour. Pick one with
`data-chronicle-theme` on `<html>`:

```html
<html data-chronicle-theme="oxide"></html>
```

Style against the `--ch-*` variables in [themes.css](themes.css), never against
a theme's colours, so every theme works everywhere. Add a theme by giving it a
block in `themes.css` and an entry in `THEMES` in [themes.js](themes.js).

## Switching themes

```js
import { setTheme, themeScript } from '@chronicle.app/design/themes.js';
import { mountThemeSwitcher, wantsThemeSwitcher } from '@chronicle.app/design/switcher.js';
```

- Inline `themeScript` in `<head>` so a remembered theme, or a `?theme=oxide`
  link, applies before the page paints.
- `mountThemeSwitcher()` shows a floating picker, and Shift+T cycles themes.
  `wantsThemeSwitcher(isDevelopment)` says whether to show it: always in
  development, and in production after a `?themes` link (`?themes=off` hides it
  again).
- `setTheme(id)` switches and remembers the choice.
