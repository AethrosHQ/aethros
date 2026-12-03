export const INTRO_KEY = "aethros.intro";

/**
 * Inline, render-blocking boot script for <head>. It turns motion on unless reduced motion is
 * asked for and, on the first visit of a session, runs the loader by itself: the counter goes
 * 0 → 100 in about 1.1 s from the first paint (no waiting for hydration), then the curtain lifts
 * and the entrance animations start. Any key or click skips it. Later visits never see it.
 */
export const MOTION_BOOT = `(function(){try{var d=document.documentElement;if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;d.classList.add('motion');if(sessionStorage.getItem('${INTRO_KEY}'))return;sessionStorage.setItem('${INTRO_KEY}','1');d.setAttribute('data-loading','');var t0=performance.now(),D=1100,done=false;function end(){if(done)return;done=true;var l=document.getElementById('loader');if(l)l.classList.add('is-out');setTimeout(function(){d.removeAttribute('data-loading')},140);removeEventListener('keydown',end);removeEventListener('pointerdown',end)}addEventListener('keydown',end);addEventListener('pointerdown',end);(function tick(){if(done)return;var p=Math.min(1,(performance.now()-t0)/D),e=p<.5?2*p*p:1-Math.pow(-2*p+2,2)/2,n=document.getElementById('loader-num');if(n)n.textContent=('00'+Math.round(e*100)).slice(-3);if(p<1)requestAnimationFrame(tick);else end()})();setTimeout(end,2500)}catch(e){}})();`;

/**
 * First-visit loader markup: the obol mark draws in while the counter runs (driven by MOTION_BOOT),
 * then the curtain lifts upward. Hidden unless html[data-loading] is set or it is leaving.
 */
export function Loader() {
  return (
    <div id="loader" suppressHydrationWarning className="loader fixed inset-0 z-[90] cursor-pointer flex-col items-center justify-center gap-7 bg-canvas" aria-hidden>
      <svg viewBox="0 0 32 32" className="loader-mark h-16 w-16" fill="none">
        <path
          pathLength={1}
          d="M16.8 1.6C23.3 1.8 28.9 6 30.4 12C30.7 12.7 30.8 13.4 30.8 14.1C31.4 21.1 27.4 28.2 20.4 30.4C13.8 32.4 6.3 29.7 2.9 23.4C-0.1 17.6 1.6 9.5 6.9 5.2C9.6 3 13 1.5 16.8 1.6Z"
          stroke="#E6EDF3"
          strokeWidth="1"
        />
        <path
          pathLength={1}
          className="d2"
          d="M16.5 5.2C22.1 5.1 26.8 9.3 27.3 14.9C27.8 20.7 23.9 26.5 17.9 27.5C12.1 28.5 6.4 25 5.3 19.2C4.3 13.9 6.8 8.5 11.6 6.3C13.1 5.6 14.8 5.25 16.5 5.2Z"
          stroke="#5B6573"
          strokeWidth="0.8"
        />
        <path
          pathLength={1}
          className="d3"
          d="M15.8 8.6C19.5 8.6 21.7 11.3 21.7 14.9C21.7 18.5 21.4 21.1 22.2 23.6C19.4 24.1 16.3 23.9 13.8 22.8C11.3 21.7 10 19.6 10 16.9V14.6C10 11.1 12.3 8.6 15.8 8.6Z"
          stroke="#7FE7F2"
          strokeWidth="0.9"
        />
      </svg>
      <div className="flex w-40 flex-col items-center gap-3">
        <span id="loader-num" suppressHydrationWarning className="font-mono text-[12px] tracking-[0.2em] text-fg-muted tabular-nums">
          000
        </span>
        <span className="block h-px w-full overflow-hidden bg-line">
          <span className="loader-bar block h-full w-full origin-left bg-fg/70" />
        </span>
      </div>
    </div>
  );
}
