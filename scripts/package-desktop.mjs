#!/usr/bin/env node
/**
 * Packages CNC Slice into a true standalone native desktop application (CNC Slice.app on macOS,
 * or CNC Slice.exe on Windows when passed --platform=win32) with its own window, Dock icon,
 * embedded production build, and zero need for a browser or terminal!
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const isWin = process.argv.includes('--win');
const platform = isWin ? 'win32' : process.platform;
const arch = isWin ? 'x64' : process.arch;

function run(cmd) {
  console.log(`> ${cmd}`);
  execSync(cmd, { cwd: repoRoot, stdio: 'inherit' });
}

async function main() {
  // 1. Build fresh Vite production bundle
  console.log('\n[1/4] Building CNC Slice web bundle (dist/)...');
  run('npm run build');

  // 2. Ensure high-res icon + macOS .icns exist
  const iconPng = path.join(repoRoot, 'public', 'icon-1024.png');
  const icnsPath = path.join(repoRoot, 'build-assets', 'AppIcon.icns');
  fs.mkdirSync(path.join(repoRoot, 'build-assets'), { recursive: true });

  if (!fs.existsSync(iconPng)) {
    console.log('\n[2/4] Generating custom CNC Slice icon...');
    run('python3 scripts/generate-icon.py public/icon-1024.png public/favicon.png');
  }

  if (platform === 'darwin') {
    console.log('\n[2/4] Building Retina macOS AppIcon.icns...');
    const iconsetDir = path.join(repoRoot, '.iconset-build.iconset');
    fs.rmSync(iconsetDir, { recursive: true, force: true });
    fs.mkdirSync(iconsetDir, { recursive: true });
    const sizes = [
      [16, 'icon_16x16.png'],
      [32, 'icon_16x16@2x.png'],
      [32, 'icon_32x32.png'],
      [64, 'icon_32x32@2x.png'],
      [128, 'icon_128x128.png'],
      [256, 'icon_128x128@2x.png'],
      [256, 'icon_256x256.png'],
      [512, 'icon_256x256@2x.png'],
      [512, 'icon_512x512.png'],
    ];
    for (const [sz, fname] of sizes) {
      execSync(`sips -z ${sz} ${sz} "${iconPng}" --out "${path.join(iconsetDir, fname)}"`, {
        stdio: 'ignore',
      });
    }
    fs.copyFileSync(iconPng, path.join(iconsetDir, 'icon_512x512@2x.png'));
    execSync(`iconutil -c icns "${iconsetDir}" -o "${icnsPath}"`, { stdio: 'inherit' });
    fs.rmSync(iconsetDir, { recursive: true, force: true });
  }

  // 3. Create minimal staging dir so the packaged .app only bundles dist/, electron/, public/icon & minimal package.json (super fast & clean!)
  console.log('\n[3/4] Staging standalone desktop app contents...');
  const stageDir = path.join(repoRoot, '.desktop-stage');
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(stageDir, { recursive: true });

  fs.cpSync(path.join(repoRoot, 'dist'), path.join(stageDir, 'dist'), { recursive: true });
  fs.cpSync(path.join(repoRoot, 'electron'), path.join(stageDir, 'electron'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'public'), { recursive: true });
  fs.copyFileSync(iconPng, path.join(stageDir, 'public', 'icon-1024.png'));

  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf-8'));
  const stagePkg = {
    name: 'cnc-slice',
    productName: 'CNC Slice',
    version: pkg.version || '0.8.0',
    main: 'electron/main.cjs',
  };
  fs.writeFileSync(
    path.join(stageDir, 'package.json'),
    JSON.stringify(stagePkg, null, 2)
  );

  // 4. Package native standalone app bundle!
  console.log(`\n[4/4] Packaging standalone native CNC Slice app (${platform}-${arch})...`);
  const outDir = path.join(repoRoot, 'release');
  const appPaths = await packager({
    dir: stageDir,
    out: outDir,
    name: 'CNC Slice',
    appBundleId: 'com.jacobhansson.cncslice',
    appCategoryType: 'public.app-category.graphics-design',
    platform,
    arch,
    overwrite: true,
    asar: false,
    icon: platform === 'darwin' ? icnsPath : undefined,
  });

  fs.rmSync(stageDir, { recursive: true, force: true });

  // On macOS, place the real standalone "CNC Slice.app" right in the repo root for instant double-clicking or dragging to Dock / Applications!
  if (platform === 'darwin' && appPaths.length > 0) {
    const builtApp = path.join(appPaths[0], 'CNC Slice.app');
    const rootApp = path.join(repoRoot, 'CNC Slice.app');
    fs.rmSync(rootApp, { recursive: true, force: true });
    // Use macOS cp -R / ditto to preserve symlinks & framework bundles cleanly!
    execSync(`ditto "${builtApp}" "${rootApp}"`, { stdio: 'inherit' });
    execSync(`touch "${rootApp}"`);
    console.log(`\n✅ Standalone macOS desktop app ready at:\n   ${rootApp}`);
    console.log('   Double-click "CNC Slice.app" or drag it to /Applications or your Dock!');
  } else {
    console.log(`\n✅ Standalone desktop app ready at:\n   ${appPaths.join(', ')}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
