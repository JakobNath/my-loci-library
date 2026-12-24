// Filling in cover pictures after a screen is drawn: each <img data-image>
// gets its picture from this device's storage, through main.js. Drawing
// never waits for pictures; they appear as they load.

/**
 * @param {HTMLElement} root
 * @param {(key: string) => Promise<string|null>} imageUrl from main.js actions
 */
export function fillImages(root, imageUrl) {
  const asked = performance.now();
  for (const img of root.querySelectorAll('img[data-image]:not([src])')) {
    imageUrl(img.dataset.image).then(url => {
      // One that took a moment fades in; one held in memory is there at once, so scrolling back does not flicker.
      if (url && performance.now() - asked > 80) img.classList.add('is-late');
      if (url) img.src = url;
      else img.remove(); // not on this device yet: the cover's color stays
    });
  }
}
