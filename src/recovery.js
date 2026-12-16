// Intentional disposal may dispatch contextlost asynchronously, after a circuit swap.
const retired = new WeakSet();
export function retireCanvas(canvas) {
  retired.add(canvas);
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
    // Intercept input before the race, pause screen and Photo mode can handle it.
    window.addEventListener('keydown', e => {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!e.repeat && ['Enter','Space','NumpadEnter'].includes(e.code)) home();
    }, true);
    canvas.addEventListener('webglcontextrestored', () => {
      message.textContent = 'Graphics restored. Return home to start a fresh session.';
    }, {once:true});
    const held = () => Array.from(navigator.getGamepads?.() || []).some(pad =>
      pad?.connected && pad.mapping === 'standard' && pad.buttons[nintendo() ? 1 : 0]?.pressed);
    let wasDown = true;
    function checkPad() {
      const down = held();
      if (!wasDown && down) home();
      wasDown = down;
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
