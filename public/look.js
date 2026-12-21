'use strict';
// Motion only. It watches the page and animates what changed; it never changes data, text or behaviour.
// Without this file the app works the same, just without these animations.
{
  const still = matchMedia('(prefers-reduced-motion: reduce)'),
    out = 'cubic-bezier(.2,.8,.2,1)';
  const before = new Map(),
    ticked = new Map(); // what was last shown, and when a box was ticked
  const swap = (k, v) => {
    const o = before.get(k);
    before.set(k, v);
    return o;
  };
  const CHECK = [
    { offset: 0, clipPath: 'polygon(14% 44%,0 60%,0 60%,14% 44%,14% 44%,14% 44%)' },
    { offset: 0.4, clipPath: 'polygon(14% 44%,0 60%,42% 96%,42% 96%,40% 68%,40% 68%)' },
    { offset: 1, clipPath: 'polygon(14% 44%,0 60%,42% 96%,100% 22%,84% 8%,40% 68%)' },
  ];
  function drawCheck(box, since) {
    // the row is rebuilt after saving, so the new box picks up where the old one was
    box.animate(CHECK, { duration: 320, easing: 'ease-out', pseudoElement: '::before' }).currentTime = since;
    box.animate([{ transform: 'scale(.82)' }, { transform: 'scale(1.1)', offset: 0.5 }, { transform: 'none' }], {
      duration: 320,
    }).currentTime = since;
  }
  function look(root) {
    const find = s => [...(root.matches(s) ? [root] : []), ...root.querySelectorAll(s)];
    for (const i of find('.bar i')) {
      // progress runs on from where it was
      const wrap = i.closest('.prog'),
        k = wrap.id + [...wrap.children].indexOf(i.closest('.prog>div')),
        now = i.style.width,
        old = swap(k, now) ?? '0%';
      if (old !== now) i.animate([{ width: old }, { width: now }], { duration: 700, easing: out });
    }
    for (const seg of find('#skills .seg')) {
      // only newly won levels fill up
      const li = seg.closest('li'),
        on = seg.querySelectorAll('.on'),
        old = swap(`${li.dataset.k}-${[...li.querySelectorAll('.seg')].indexOf(seg)}`, on.length) ?? 0;
      for (let n = old; n < on.length; n++)
        on[n].animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], {
          duration: 260,
          delay: (n - old) * 90,
          easing: out,
          fill: 'backwards',
          pseudoElement: '::before',
        });
    }
    for (const c of find('.tick input:checked')) {
      const t = performance.now() - ticked.get(c.id);
      if (t < 320) drawCheck(c, t);
    }
    for (const li of find('#lists li[data-k]')) {
      // the strike is drawn once both speakers are done
      const done = li.classList.contains('done'),
        old = swap(li.parentNode.id + li.dataset.k, done);
      if (done && old === false)
        li.querySelector('b').animate([{ backgroundSize: '0 2px' }, { backgroundSize: '100% 2px' }], {
          duration: 520,
          delay: 160,
          easing: out,
          fill: 'backwards',
        });
    }
  }
  document.addEventListener('change', e => {
    if (!still.matches && e.target.matches('.tick input')) {
      if (e.target.checked) {
        ticked.set(e.target.id, performance.now());
        drawCheck(e.target, 0);
      } else ticked.delete(e.target.id);
    }
  });
  new MutationObserver(list => {
    if (!still.matches)
      for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && n.isConnected) look(n);
  }).observe(document.getElementById('view'), { childList: true, subtree: true });
  new MutationObserver(() => {
    if (!still.matches)
      document
        .getElementById('toast')
        .animate([{ transform: 'none' }, { transform: 'scaleX(0)' }], { duration: 8000, pseudoElement: '::after' });
  }).observe(document.getElementById('tmsg'), { childList: true });
  // The theme switch: the new sun turns in, the new moon swings in. The class is set again on each click, so a quick second click starts it over.
  document.addEventListener('click', e => {
    if (still.matches || !e.target.closest('.theme')) return;
    for (const b of document.querySelectorAll('.theme')) {
      b.classList.remove('turn');
      void b.offsetWidth;
      b.classList.add('turn');
      b.addEventListener('animationend', () => b.classList.remove('turn'), { once: true });
    }
  });
}
