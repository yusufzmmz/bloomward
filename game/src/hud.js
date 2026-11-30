// VINEWARD — witnessed rewrite.
// The page's overlays: title, pause, the small in-game HUD and the six-slot hotbar. The markup
// lives in index.html; this module only shows and updates the DOM, so the game loop never touches it.
//
// Role in VINEWARD: this module owns every on-screen text element — title screen, pause overlay,
// hotbar slots, the Sunfruit score and Blight percentage readouts, and the in-game message line.

const byId = (id) => document.getElementById(id);

export function createHud() {
  const title = byId('title-screen');
  const pause = byId('pause-screen');
  const hud = byId('hud');
  const hint = hud.querySelector('.hint');
  const hotbar = byId('hotbar');
  let slotNodes = [];

  function buildSlots(items) {
    if (!hotbar) return;
    hotbar.innerHTML = '';
    slotNodes = items.map((item, index) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.innerHTML = `
        <span class="slot-key">${index + 1}</span>
        <span class="slot-swatch" style="background:${item.color}"></span>
        <span class="slot-name">${item.name}</span>
        <span class="slot-count">0</span>
      `;
      hotbar.appendChild(slot);
      return slot;
    });
  }

  function renderHotbar(items, selected) {
    if (!hotbar) return;
    if (slotNodes.length !== items.length) buildSlots(items);
    items.forEach((item, index) => {
      const slot = slotNodes[index];
      if (!slot) return;
      slot.classList.toggle('selected', index === selected);
      const swatch = slot.querySelector('.slot-swatch');
      const name = slot.querySelector('.slot-name');
      const count = slot.querySelector('.slot-count');
      if (swatch) swatch.style.background = item.color;
      if (name) name.textContent = item.name;
      if (count) count.textContent = String(item.count);
    });
  }

  return {
    /**
     * Update the sunfruit score display. Reads the live element id "sunfruit-count".
     */
    updateSunfruitScore(score) {
      const element = byId('sunfruit-count');
      if (element) element.textContent = String(score);
    },

    /**
     * Update the blight progress display (%). Reads the live element id "blight-percent".
     */
    updateBlightProgress(percent) {
      const element = byId('blight-percent');
      if (element) element.textContent = String(Math.round(percent));
    },

    /**
     * Show a temporary on-screen message inside the HUD.
     */
    setMessage(text, duration = 2000) {
      const hud = byId('hud');
      const existing = byId('hud-message');
      if (existing) existing.remove();
      const el = document.createElement('div');
      el.id = 'hud-message';
      el.className = 'hint';
      el.textContent = text;
      hud.insertBefore(el, hotbar);
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, duration);
    },

    /**
     * Show the win screen with message and final time.
     */
    showWinScreen(message, time) {
      const hud = byId('hud');
      let overlay = byId('win-screen');
      if (!overlay) {
        const el = document.createElement('div');
        el.id = 'win-screen';
        el.className = 'overlay';
        el.innerHTML = `
          <h2>${message}</h2>
          <p>Final time: ${time} seconds</p>
          <button id="restart-button" class="start" type="button">Restart</button>
          <p class="controls">WASD move · mouse look · space jump · LMB break · RMB place</p>
        `;
        document.body.appendChild(el);
        overlay = el;
      }
      overlay.classList.remove('hidden');
      hud.classList.add('hidden');
    },

    /**
     * Show the lose screen with message.
     */
    showLoseScreen(message) {
      const hud = byId('hud');
      let overlay = byId('lose-screen');
      if (!overlay) {
        const el = document.createElement('div');
        el.id = 'lose-screen';
        el.className = 'overlay';
        el.innerHTML = `
          <h2>Game Over</h2>
          <p>${message}</p>
          <button id="restart-button" class="start" type="button">Restart</button>
          <p class="controls">WASD move · mouse look · space jump · LMB break · RMB place</p>
        `;
        hud.appendChild(el);
        overlay = el;
      }
      overlay.classList.remove('hidden');
      hud.classList.add('hidden');
    },

    /**
     * The title screen's Start button.
     */
    onStart(handler) {
      byId('start-button').addEventListener('click', handler);
    },

    /**
     * The pause card.
     */
    onResume(handler) {
      pause.addEventListener('click', handler);
    },

    /**
     * Restart the game from the win/lose screen.
     */
    onRestart(handler) {
      const button = byId('restart-button');
      if (button) button.addEventListener('click', handler);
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
      if (hotbar) hotbar.classList.remove('hidden');
    },

    hideGame() {
      hud.classList.add('hidden');
      if (hotbar) hotbar.classList.add('hidden');
    },

    setHint(text) {
      if (hint) hint.textContent = text;
    },

    /**
     * Rebuild or refresh the six inventory slots.
     */
    setHotbar(items, selected) {
      renderHotbar(items, selected);
    },

    /**
     * In battle shot ONLY: hide all slot elements except the Sunblade slot,
     * and centre that slot in the hotbar.
     */
    showSunbladeOnly() {
      if (!hotbar) return;
      // Hide all slot elements.
      slotNodes.forEach((slot) => {
        if (slot) slot.style.display = 'none';
      });
      // Show only the Sunblade slot (last slot, index 6) and centre it.
      const sunbladeSlot = slotNodes[6];
      if (sunbladeSlot) {
        sunbladeSlot.style.display = '';
        // Centre by removing padding/margin offsets — set hotbar justify-content.
        hotbar.style.justifyContent = 'center';
      }
    },

    /**
     * Show a shot caption pill (screenshot sheets only, never in normal play).
     * Fills + shows the hidden #shotCaption element with the given text.
     */
    showShotCaption(text) {
      const el = byId('shotCaption');
      if (!el) return;
      el.textContent = text;
      el.style.display = 'block';
    },

    /**
     * Show the shot objective panel (top-left, screenshot sheets only, never in normal play).
     * Fills + shows the hidden #shotObjective element with the given text.
     */
    showShotObjective(text) {
      const el = byId('shotObjective');
      if (!el) return;
      el.textContent = text;
      el.style.display = 'block';
    },
  };
}