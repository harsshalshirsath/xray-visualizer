// The talking guide on a page without the X-ray app. The page needs an import map for "three", style.css, glass.css
// and guide.css, a button with the id "talk", and <aside id="talk-panel" aria-label="Guide" hidden></aside>.
// It puts its place in window.anatomy.place and fires "anatomy-ready" on window when its first model is shown.
import { Guide } from './guide.js';

const start = () => { if (window.guide || !window.anatomy?.place) return; window.guide = new Guide(); window.guide.add(window.anatomy.place); };
addEventListener('anatomy-ready', start); start();
