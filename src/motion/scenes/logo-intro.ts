/**
 * The logo intro (logos/rising in the design workspace, NOTES.md "Motion"): on every page load the header's mark plays
 * its 600 ms climb (shell.css), then rests: the hairline grid in 150 ms, the four ink cells up the stair at 90, 170, 245
 * and 315 ms, the emerald at 380 ms over 220 ms. The climb is CSS, as the logo workspace ships it: it runs on the
 * compositor while the page is still loading.
 *
 * LOGO_INTRO_SCRIPT decides it and must run before the mark is painted, so it goes inline at the top of the page's body,
 * after the policy at the end of the head and ahead of the header, with its hash added to the page's content security
 * policy from a frontmatter that runs before the head is written (Base.astro; a component in the body cannot add one,
 * since the static build has already written the head by then). It marks the
 * document `data-logo-intro` unless the visitor's system asks for reduced motion. It keeps no flag and stores nothing
 * on the device (ruling 117b). Without the script the mark simply rests.
 *
 * A piece stops while its tab is hidden (ruling 111). A hidden tab draws nothing but its animation clock keeps
 * running, so a climb left alone would be over, unseen, when the visitor came back. The script holds the climb's
 * animations when the tab is hidden and lets them go on when it is shown; a page opened in a background tab starts
 * its climb the first time it is shown. Once the climb is over it stops listening.
 *
 * Once the climb is over, or if reduced motion is switched on during it, the script takes the mark off the document,
 * so a later switch of the motion setting cannot start the climb again without a page load (ruling 117b: once per
 * load).
 *
 * The function is written to stand alone: its source text is the script, so it may not reach outside its own body.
 */
export function logoIntro(win: Window): void {
  const reduce = win.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches) return;
  const doc = win.document;
  let started = false;
  const climbing = () =>
    [...doc.querySelectorAll('.mark')]
      .flatMap((mark) => (mark.getAnimations ? mark.getAnimations({ subtree: true }) : []))
      .filter((part) => part.playState !== 'finished');
  const end = () => {
    doc.documentElement.removeAttribute('data-logo-intro');
    doc.removeEventListener('animationend', onEnd);
    doc.removeEventListener('visibilitychange', onVisibility);
    if (reduce.removeEventListener) reduce.removeEventListener('change', onReduce);
  };
  const onEnd = () => {
    if (climbing().length === 0) end();
  };
  const onReduce = () => {
    if (reduce.matches) end();
  };
  const start = () => {
    started = true;
    doc.documentElement.setAttribute('data-logo-intro', '');
    doc.addEventListener('animationend', onEnd);
    if (reduce.addEventListener) reduce.addEventListener('change', onReduce);
  };
  const onVisibility = () => {
    if (!started) {
      if (doc.hidden) return;
      // a page opened in the background climbs when first shown, unless reduced motion is on by then (Astra, round
      // 25): then it never climbs on this load
      if (reduce.matches) doc.removeEventListener('visibilitychange', onVisibility);
      else start();
      return;
    }
    const climb = climbing();
    if (climb.length === 0) {
      doc.removeEventListener('visibilitychange', onVisibility);
      return;
    }
    for (const part of climb) {
      if (doc.hidden && part.playState === 'running') part.pause();
      else if (!doc.hidden && part.playState === 'paused') part.play();
    }
  };
  if (!doc.hidden) start();
  doc.addEventListener('visibilitychange', onVisibility);
}

/** The inline script: the function above, called on the page's own window. */
export const LOGO_INTRO_SCRIPT = `(${logoIntro.toString()})(window);`;
