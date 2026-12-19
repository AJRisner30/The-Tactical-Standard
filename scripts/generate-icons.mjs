import fs from 'fs';
import path from 'path';
import { Resvg } from '@resvg/resvg-js';

const LOGO_SOURCE_PATH = path.resolve(
  'public/assets/aistudio/Gemini_Generated_Image_cc4d6aa13841777c_9bb6981d.png'
);

/**
 * Wraps the official Tactical Standard hexagonal crest PNG inside a 512x512
 * dark obsidian square icon canvas suitable for App Store, Google Play,
 * iOS Home Screen (apple-touch-icon), Android adaptive maskable icons, and favicons.
 *
 * The source 2048x2048 PNG has ~10% transparent padding around the crest
 * (content bounding box ~1384x1649), so:
 * - Standard / App Store icons use scale ~1.10 (crest fills ~88% height)
 * - Android maskable icons use scale ~0.86 (crest fits cleanly inside the 75-80% safe zone)
 */
function createAppIconSvg(logoDataUri, { scale = 1.1, yOffset = 0 } = {}) {
  const size = 512 * scale;
  const x = (512 - size) / 2;
  const y = (512 - size) / 2 + yOffset;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <radialGradient id="tacticalBgGlow" cx="50%" cy="46%" r="58%">
      <stop offset="0%" stop-color="#272013" />
      <stop offset="48%" stop-color="#12151B" />
      <stop offset="100%" stop-color="#090B0D" />
    </radialGradient>
  </defs>
  <rect width="512" height="512" fill="#090B0D" />
  <rect width="512" height="512" fill="url(#tacticalBgGlow)" />
  <image href="${logoDataUri}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${size.toFixed(2)}" height="${size.toFixed(2)}" preserveAspectRatio="xMidYMid meet" />
</svg>`;
}

function renderPng(svg, size) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: size },
  });
  return resvg.render().asPng();
}

async function main() {
  console.log('Building high-resolution The Tactical Standard PWA and App Store icons...');

  if (!fs.existsSync(LOGO_SOURCE_PATH)) {
    throw new Error(`Official logo asset not found at ${LOGO_SOURCE_PATH}`);
  }

  const logoBuffer = fs.readFileSync(LOGO_SOURCE_PATH);
  const logoDataUri = `data:image/png;base64,${logoBuffer.toString('base64')}`;

  const standardSvg = createAppIconSvg(logoDataUri, { scale: 1.1, yOffset: 0 });
  const maskableSvg = createAppIconSvg(logoDataUri, { scale: 0.86, yOffset: 0 });
  const appleSvg = createAppIconSvg(logoDataUri, { scale: 1.08, yOffset: 0 });

  const pwa192 = renderPng(standardSvg, 192);
  fs.writeFileSync('public/pwa-192x192.png', pwa192);
  console.log('✓ public/pwa-192x192.png (192x192)');

  const pwa512 = renderPng(standardSvg, 512);
  fs.writeFileSync('public/pwa-512x512.png', pwa512);
  console.log('✓ public/pwa-512x512.png (512x512)');

  const maskable512 = renderPng(maskableSvg, 512);
  fs.writeFileSync('public/pwa-maskable-512x512.png', maskable512);
  console.log('✓ public/pwa-maskable-512x512.png (512x512 maskable safe-zone)');

  const appleTouch = renderPng(appleSvg, 180);
  fs.writeFileSync('public/apple-touch-icon.png', appleTouch);
  console.log('✓ public/apple-touch-icon.png (180x180)');

  const appStore1024 = renderPng(standardSvg, 1024);
  fs.writeFileSync('public/app-store-icon-1024x1024.png', appStore1024);
  console.log('✓ public/app-store-icon-1024x1024.png (1024x1024 App Store / Play Store icon)');

  // Compact favicon SVG referencing the 192px rendered PNG so browser tabs load fast
  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192" width="192" height="192">
  <image href="data:image/png;base64,${Buffer.from(pwa192).toString('base64')}" x="0" y="0" width="192" height="192" />
</svg>`;
  fs.writeFileSync('public/favicon.svg', faviconSvg);
  console.log('✓ public/favicon.svg');

  if (fs.existsSync('dist')) {
    fs.writeFileSync('dist/favicon.svg', faviconSvg);
    fs.writeFileSync('dist/pwa-192x192.png', pwa192);
    fs.writeFileSync('dist/pwa-512x512.png', pwa512);
    fs.writeFileSync('dist/pwa-maskable-512x512.png', maskable512);
    fs.writeFileSync('dist/apple-touch-icon.png', appleTouch);
    fs.writeFileSync('dist/app-store-icon-1024x1024.png', appStore1024);
    console.log('✓ Synced to dist/');
  }

  console.log('All Tactical Standard icons generated successfully!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
