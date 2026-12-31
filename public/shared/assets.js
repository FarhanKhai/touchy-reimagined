// Lightweight asset preloader for bundled CC0 pixel sprites.
// Works seamlessly in browser and safely no-ops in headless Node tests.

const SPRITE_MANIFEST = {
  // Optional CC0 sprite sheets loaded when present in /assets/sprites/
  characters: '/assets/sprites/characters.png',
  enemies: '/assets/sprites/enemies.png',
  props: '/assets/sprites/props.png',
};

class AssetStore {
  constructor() {
    this.images = new Map();
    this.loaded = false;
  }

  preload() {
    if (this.loaded || typeof Image === 'undefined') return;
    this.loaded = true;
    for (const [key, src] of Object.entries(SPRITE_MANIFEST)) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.images.set(key, img);
      };
      img.onerror = () => {
        // Fallback to procedural pixel rendering if sprite sheet is absent
      };
      img.src = src;
    }
  }

  get(key) {
    const img = this.images.get(key);
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }
}

export const assets = new AssetStore();
