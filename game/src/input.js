// input.js — keyboard + mouse, nothing else. Keys are read as a held-state
// object the race step consumes; clicks are delivered as named actions so the
// game logic never touches DOM events directly.

function makeInput(canvas, actions) {
  const input = {
    up: false, down: false, left: false, right: false,
    handbrake: false,
  };
  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'handbrake',
  };

  window.addEventListener('keydown', (e) => {
    if (e.code in KEYMAP) {
      input[KEYMAP[e.code]] = true;
      e.preventDefault();
    } else if (e.code === 'Enter') {
      actions.onEnter();
      e.preventDefault();
    } else if (e.code === 'KeyP') {
      actions.onPause();
    } else if (e.code === 'KeyR') {
      actions.onRestart();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code in KEYMAP) input[KEYMAP[e.code]] = false;
  });
  // Losing the window must not leave a key stuck down.
  window.addEventListener('blur', () => {
    input.up = input.down = input.left = input.right = input.handbrake = false;
  });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (canvas.height / rect.height);
    actions.onClick(x, y);
  });

  return input;
}
