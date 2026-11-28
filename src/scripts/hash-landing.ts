/**
 * Old addresses of the single-page site keep working. It answered dbenger.com/#experience, #projects,
 * #collaboration and #contact (the resume prints #projects); those four land on the page that replaced the view.
 * #home and #ebook leave the address and the visitor stays on /. Every other fragment is left alone, so a
 * fragment on the new home page still scrolls to its section. It runs on load and on every change of fragment.
 *
 * The top of /'s body carries HASH_LANDING_SCRIPT inline, after the page's policy, so it runs before the page
 * paints. The function is written to stand alone: its source text is the script, so it may not reach for anything
 * outside its own body.
 */

interface LandingLocation {
  hash: string;
  pathname: string;
  search: string;
  replace(url: string): void;
}

interface LandingHistory {
  state: unknown;
  replaceState(data: unknown, unused: string, url: string): void;
}

export function landFromHash(location: LandingLocation, history: LandingHistory): void {
  const view = location.hash.slice(1);
  if (view === 'experience' || view === 'projects' || view === 'collaboration' || view === 'contact') {
    location.replace('/' + view);
  } else if (view === 'home' || view === 'ebook') {
    history.replaceState(history.state, '', location.pathname + location.search);
  }
}

/** The inline script: the function above, called on the page's own location and history as the page loads, and again
 * on each change of fragment, so an old address followed from / itself (a link to /#projects, the address typed with
 * the page open) lands too. */
export const HASH_LANDING_SCRIPT = `(function(land){land(location,history);addEventListener('hashchange',function(){land(location,history)})})(${landFromHash.toString()});`;
