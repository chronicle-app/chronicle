import type { Item } from './data/types.js';

/** The pictures on cards. Each is fetched once it's on the screen, and nothing waits for it. */

const MOST = 300;
const held = new Map<string, HTMLImageElement>();

export const hasPicture = (item: Item) => item.picture !== undefined;

/** The picture, if it's here. If it isn't, it's asked for, and `came` is called when it is. */
export function pictureOf({ picture }: Item, came: () => void): HTMLImageElement | undefined {
  if (!picture) return undefined;
  let image = held.get(picture);
  if (!image) {
    image = new Image();
    image.addEventListener('load', came, { once: true });
    image.src = picture;
    held.set(picture, image);
    if (held.size > MOST) held.delete(held.keys().next().value!);
  }
  return image.complete && image.naturalWidth > 0 ? image : undefined;
}
