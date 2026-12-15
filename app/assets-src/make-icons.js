// Renders the Ustad icon set from one SVG. Run: node assets-src/make-icons.js
const sharp = require('sharp');
const path = require('path');

const out = (f) => path.join(__dirname, '..', 'assets', f);
const ORANGE = '#E8730C';

// Chef hat over a bread roll, drawn on a 100x100 grid centred at 50,50.
const mark = (fill) => `
  <g fill="${fill}">
    <circle cx="35" cy="34" r="12"/>
    <circle cx="50" cy="27" r="14"/>
    <circle cx="65" cy="34" r="12"/>
    <rect x="30" y="34" width="40" height="18" rx="3"/>
    <rect x="31" y="54" width="38" height="7" rx="3.5"/>
    <path d="M22 72 Q50 58 78 72 Q80 80 72 82 L28 82 Q20 80 22 72 Z"/>
  </g>
  <g stroke="${fill === '#FFFFFF' ? ORANGE : '#FFFFFF'}" stroke-width="2.2" stroke-linecap="round" fill="none">
    <path d="M38 70 L42 76"/><path d="M48 68 L52 75"/><path d="M58 70 L62 76"/>
  </g>`;

const svg = ({ bg, fill, scale }) => {
  const s = scale, o = (100 - 100 * s) / 2;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="1024" height="1024">
    ${bg ? `<rect width="100" height="100" fill="${bg}"/>` : ''}
    <g transform="translate(${o} ${o}) scale(${s})">${mark(fill)}</g></svg>`);
};

(async () => {
  // Legacy/full icon: orange square, white mark
  await sharp(svg({ bg: ORANGE, fill: '#FFFFFF', scale: 0.78 })).png().toFile(out('icon.png'));
  // Adaptive foreground: transparent, mark inside the 66% safe zone
  await sharp(svg({ fill: '#FFFFFF', scale: 0.58 })).png().toFile(out('android-icon-foreground.png'));
  await sharp(svg({ bg: ORANGE, fill: '#FFFFFF', scale: 0 })).png().toFile(out('android-icon-background.png'));
  // Monochrome (Android 13 themed icons): single colour on transparent
  await sharp(svg({ fill: '#FFFFFF', scale: 0.58 })).png().toFile(out('android-icon-monochrome.png'));
  // Splash: orange mark on white
  await sharp(svg({ fill: ORANGE, scale: 0.9 })).png().toFile(out('splash-icon.png'));
  await sharp(svg({ bg: ORANGE, fill: '#FFFFFF', scale: 0.78 })).resize(48, 48).png().toFile(out('favicon.png'));
  console.log('icons written');
})();
