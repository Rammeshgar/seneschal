/* One bounded appearance timeline. No layout animation or persistent clock. */
(function (root) {
  'use strict';
  const doc = root.document, duration = 2100;
  let active = null, revision = 0;
  const emit = detail => root.dispatchEvent(new CustomEvent('seneschal-appearance', { detail }));
  function settle() {
    if (!active) return;
    const previous = active; active = null;
    previous.apply();
    root.cancelAnimationFrame(previous.frame); previous.transition?.skipTransition();
    doc.documentElement.classList.remove('theme-changing');
    doc.getElementById('appearance-motion-style')?.remove();
    emit({ type: 'finish', from: previous.from, to: previous.to, progress: 1 });
  }
  function run({ from, to, apply }) {
    settle(); const id = ++revision;
    if (doc.hidden || root.matchMedia('(prefers-reduced-motion: reduce)').matches) { emit({type:'start',from,to,duration:0,progress:0});apply();emit({type:'finish',from,to,progress:1});return; }
    let applied = false;
    const commit = () => { if (!applied) { applied = true; apply(); } };
    const record = active = { id, from, to, apply: commit, frame: 0, transition: null, start: root.performance.now() };
    emit({ type: 'start', from, to, duration, progress: 0 });
    doc.documentElement.classList.add('theme-changing');
    // Capture geometry once. A stepped frontier crosses each still snapshot;
    // text never translates, scales, or reflows during the lighting change.
    const style=doc.createElement('style');style.id='appearance-motion-style';
    const surfaces=[['topbar','.topbar'],['sidebar','.sidebar'],['inspector','.inspector'],['composer','.composer'],['history','.conversation-history'],['welcome','.welcome'],['heading','.session-header']];
    const rightward=to==='day';
    const rules=[];
    for(let i=0;i<surfaces.length;i++) {
      const [name,selector]=surfaces[i],rect=doc.querySelector(selector)?.getBoundingClientRect();if(!rect?.width||!rect.height)continue;
      const x=rightward?rect.left/root.innerWidth:1-rect.right/root.innerWidth;
      const delay=Math.round((Math.max(0,x)*.34+Math.max(0,rect.top/root.innerHeight)*.10)*duration);
      function shape(end) {
        const points=['0% 0%'];
        for(let row=0;row<12;row++) {const offset=((row*17+i*11)%23)-11,edge=(end?130:-30)+offset;points.push(`${edge}% ${row*100/12}%`,`${edge}% ${(row+1)*100/12}%`);}
        points.push('0% 100%');return `polygon(${points.join(',')})`;
      }
      const key='appearance-pixels-'+name;
      // The reverse direction mirrors the clipping frontier, not the content.
      const mirror=shapeValue=>rightward?shapeValue:shapeValue.replace(/(-?[\d.]+)% ([\d.]+)%/g,(_,x,y)=>`${100-Number(x)}% ${y}%`);
      rules.push(`@keyframes ${key}{from{clip-path:${mirror(shape(false))}}to{clip-path:${mirror(shape(true))}}}`);
      rules.push(`html.theme-changing::view-transition-new(appearance-${name}){animation:${key} ${duration-delay-100}ms ${delay}ms cubic-bezier(.25,.1,.25,1) both;mix-blend-mode:normal}html.theme-changing::view-transition-old(appearance-${name}){animation:none;opacity:1;mix-blend-mode:normal}`);
    }
    style.textContent=rules.join('\n');doc.head.append(style);
    try {
      if (typeof doc.startViewTransition === 'function') {
        record.transition = doc.startViewTransition(() => { if (id === revision) commit(); });
        record.transition.ready.catch(() => {});
        record.transition.finished.catch(() => {});
      } else commit();
    } catch { commit(); }
    function tick(now) {
      if (active !== record) return;
      const progress = Math.min(1, (now - record.start) / duration);
      emit({ type: 'frame', from, to, duration, progress });
      if (progress === 1) settle(); else record.frame = root.requestAnimationFrame(tick);
    }
    record.frame = root.requestAnimationFrame(tick);
  }
  // Actual work always takes priority. Theme controls may reverse the sequence.
  function interrupt(event) {
    if (!event.target?.closest?.('#themeSwitch, #settingsThemeButton')) settle();
  }
  doc.addEventListener('pointerdown', interrupt, true);
  doc.addEventListener('keydown', interrupt, true);
  doc.addEventListener('wheel', interrupt, { passive: true, capture: true });
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) settle(); });
  root.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', settle);
  root.addEventListener('pagehide', settle);
  root.SeneschalAppearance = Object.freeze({ run, settle, active: () => Boolean(active), target: () => active?.to });
})(window);
