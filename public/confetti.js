/* Confetti for reaching the big-order discount. Used by the laundry basket (commerce.js) and the checkout page.
   window.CosmicConfetti() fires one burst over the whole screen, then cleans up after itself.
   window.CosmicConfetti(dialog) keeps the burst inside that open dialog, which sits above everything else on the page. */
(function () {
  'use strict';

  const COLORS = ['#0b0b0b', '#1d6b3a', '#3fa564', '#e2b23c', '#c9c9c9', '#ffffff'];
  const DURATION = 3200;
  let running = false;

  window.CosmicConfetti = function (container) {
    if (running || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) return;
    running = true;
    canvas.setAttribute('aria-hidden', 'true');
    // Inside a dialog (the basket): fill the part of it that's on screen. Otherwise: fill the window.
    const width = container ? container.clientWidth : window.innerWidth;
    const height = container ? container.clientHeight : window.innerHeight;
    canvas.style.cssText = `position:${container ? 'absolute' : 'fixed'};left:0;top:${container ? container.scrollTop : 0}px;width:${width}px;height:${height}px;max-width:none;max-height:none;margin:0;pointer-events:none;z-index:2147483647`;
    (container || document.body).append(canvas);

    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.scale(ratio, ratio);

    const pieces = [];
    const perSide = width < 700 ? 60 : 100;
    // Two cannons, from the bottom corners towards the middle.
    [0, 1].forEach((side) => {
      for (let i = 0; i < perSide; i += 1) {
        const angle = (55 + Math.random() * 30) * (Math.PI / 180);
        const speed = Math.sqrt(height) * (0.6 + Math.random() * 0.75);
        pieces.push({
          x: side ? width : 0,
          y: height * 0.95,
          vx: Math.cos(angle) * speed * (side ? -1 : 1),
          vy: -Math.sin(angle) * speed,
          size: 6 + Math.random() * 6,
          color: COLORS[i % COLORS.length],
          turn: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.3,
          round: i % 5 === 0,
        });
      }
    });

    const start = performance.now();
    let last = start;
    function frame(now) {
      const step = Math.min(3, (now - last) / (1000 / 60)); // same speed on 60 Hz and 120 Hz screens
      last = now;
      const age = now - start;
      context.clearRect(0, 0, width, height);
      context.globalAlpha = Math.max(0, Math.min(1, (DURATION - age) / 700));
      pieces.forEach((piece) => {
        piece.vx *= 0.985 ** step;
        piece.vy = piece.vy * 0.985 ** step + 0.42 * step;
        piece.x += piece.vx * step;
        piece.y += piece.vy * step;
        piece.turn += piece.spin * step;
        context.save();
        context.translate(piece.x, piece.y);
        context.rotate(piece.turn);
        context.fillStyle = piece.color;
        if (piece.round) { context.beginPath(); context.arc(0, 0, piece.size / 2.4, 0, Math.PI * 2); context.fill(); }
        else { context.scale(1, Math.cos(piece.turn * 2)); context.fillRect(-piece.size / 2, -piece.size / 3.2, piece.size, piece.size / 1.6); }
        context.restore();
      });
      if (age < DURATION) { requestAnimationFrame(frame); return; }
      canvas.remove();
      running = false;
    }
    requestAnimationFrame(frame);
  };
})();
