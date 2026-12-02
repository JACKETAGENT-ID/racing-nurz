// Keyboard and mouse, nothing else. Keys are read as a held set each frame;
// clicks are delivered as the canvas point where the press landed, so the
// caller can hit-test its own buttons.
export function createInput(canvas) {
  const keys = new Set();
  const clicks = [];
  const keyMap = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Enter: 'confirm', Space: 'confirm',
    KeyP: 'pause', Escape: 'pause',
    KeyM: 'mute', KeyR: 'restart',
  };
  const pressed = new Set();

  function onKeyDown(event) {
    const action = keyMap[event.code];
    if (!action) return;
    if (['up', 'down', 'left', 'right', 'confirm'].includes(action)) event.preventDefault();
    if (!event.repeat) pressed.add(action);
    keys.add(action);
  }
  function onKeyUp(event) {
    const action = keyMap[event.code];
    if (!action) return;
    keys.delete(action);
  }
  function onClick(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    clicks.push({ x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY });
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onClick);

  /** Driving input for this frame: throttle -1..1, steer -1..1. */
  function drive() {
    const throttle = (keys.has('up') ? 1 : 0) + (keys.has('down') ? -1 : 0);
    const steer = (keys.has('left') ? -1 : 0) + (keys.has('right') ? 1 : 0);
    return { throttle, steer };
  }

  /** Actions pressed since the last call; each is reported once. */
  function consumePressed() {
    const out = [...pressed];
    pressed.clear();
    return out;
  }

  function consumeClicks() {
    const out = clicks.splice(0, clicks.length);
    return out;
  }

  function inside(point, rect) {
    return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
  }

  return { drive, consumePressed, consumeClicks, inside, keys };
}
