// Netlify (free plan) inserts a line break and a promotional HTML comment ("This site is hosted on Netlify…") into
// <head> of every page it serves. React hydrates the whole document, finds nodes it never rendered and throws away
// the server HTML, then rebuilds the page in the browser (React error #418). Visitors see that as a flash: the page
// redraws, images reload and an early click can be lost. Netlify has no setting to turn the comment off, so this runs
// first in <head>, before React starts, and removes comments and blank text from <head>. Next and React put neither
// there, so nothing of ours is touched. Keep it tiny and dependency-free.
export const headCleanupScript = `(function(){try{var h=document.head,n=h&&h.firstChild;while(n){var x=n.nextSibling;if(n.nodeType===8||(n.nodeType===3&&!/\\S/.test(n.nodeValue)))h.removeChild(n);n=x}}catch(e){}})()`
