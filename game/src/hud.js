// The page's overlays: the title card, the pause card and the small in-game HUD. The markup lives
// in index.html; this module only shows, hides and updates it, so the game loop never touches the DOM.

const byId = (id) => document.getElementById(id);

export function createHud() {
  const title = byId('title-screen');
  const pause = byId('pause-screen');
  const hud = byId('hud');
  const hint = hud.querySelector('.hint');

  return {
    /** Run `fn` when the title screen's Start button is pressed. */
    onStart(fn) {
      byId('start-button').addEventListener('click', fn);
    },

    /** Run `fn` when the pause card is clicked. */
    onResume(fn) {
      pause.addEventListener('click', fn);
    },

    showTitle() {
      title.classList.remove('hidden');
      pause.classList.add('hidden');
      hud.classList.add('hidden');
    },

    hideTitle() {
      title.classList.add('hidden');
    },

    showPause() {
      pause.classList.remove('hidden');
    },

    hidePause() {
      pause.classList.add('hidden');
    },

    showGame() {
      hud.classList.remove('hidden');
    },

    hideGame() {
      hud.classList.add('hidden');
    },

    setHint(text) {
      if (hint) hint.textContent = text;
    },
  };
}
