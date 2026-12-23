// Intentional disposal may dispatch contextlost asynchronously, after a circuit swap.
const retired = new WeakSet();
export function retireCanvas(canvas) {
  retired.add(canvas);
}

// Context restoration keeps the canvas and GL object, but Three replaces
// the program table. Disposal can retire a canvas even without context loss.
export function sceneCurrent(renderer, current = () => true) {
  const programs = renderer.info.programs;
  return () => current() && !retired.has(renderer.domElement) &&
    renderer.info.programs === programs && !renderer.getContext().isContextLost();
}

// A fresh document recreates WebGL and the input loop together. Never continue
// an interrupted race against a clock that ran while the driver had no picture.
export function watchGraphics({stop, nintendo, restart = () => location.reload()}) {
  let interrupted = false;
  document.addEventListener('webglcontextlost', event => {
    const canvas = event.target;
    if (interrupted || retired.has(canvas) || canvas !== document.getElementById('world')) return;
    event.preventDefault();
    interrupted = true;
    const notice = document.getElementById('recovery');
    const button = notice.querySelector('button');
    const message = notice.querySelector('p');
    if (!document.body.classList.contains('driving')) {
      message.textContent = 'Return home to reload the graphics. Your saved progress will be kept.';
    }
    let leaving = false;
    const home = () => {
      if (leaving) return;
      leaving = true;
      button.disabled = true;
      restart();
    };
    notice.addEventListener('cancel', e => e.preventDefault());
    button.onclick = home;
    const active = () => !document.hidden && document.hasFocus();
    // Intercept input before the race, pause screen and Photo mode can handle it.
    window.addEventListener('keydown', e => {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (active() && !e.repeat && ['Enter','Space','NumpadEnter'].includes(e.code)) home();
    }, true);
    canvas.addEventListener('webglcontextrestored', () => {
      message.textContent = 'Graphics restored. Return home to start a fresh session.';
    }, {once:true});
    // A pad must be seen released here before it can confirm. Never
    // borrow a neutral sample from another pad or a previous connection.
    let released = new Map();
    const reset = () => released.clear();
    window.addEventListener('blur',reset);
    window.addEventListener('focus',reset);
    document.addEventListener('visibilitychange',reset);
    const forget = e => released.delete(e.gamepad.index);
    window.addEventListener('gamepadconnected',forget);
    window.addEventListener('gamepaddisconnected',forget);
    function checkPad() {
      const next = new Map();
      if (active()) {
        const pads = navigator.getGamepads?.() || [];
        for (let i = 0; i < pads.length; i++) {
          const pad = pads[i];
          if (!pad?.connected || pad.mapping !== 'standard') continue;
          const confirm = pad.buttons[nintendo() ? 1 : 0];
          if (!confirm) continue;
          const index = pad.index ?? i;
          if (!confirm.pressed) next.set(index,pad.id);
          else if (released.has(index) && released.get(index) === pad.id) home();
        }
      }
      released = next;
      if (!leaving) requestAnimationFrame(checkPad);
    }
    try {
      stop();
    } finally {
      document.body.classList.remove('driving');
      notice.showModal();
      button.focus();
      requestAnimationFrame(checkPad);
    }
  }, true);
  return () => interrupted;
}
