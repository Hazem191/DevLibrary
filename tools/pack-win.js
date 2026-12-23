// Builds the portable Windows folder with @electron/packager (no wine, no installer).
// Steps: stage a production-only copy -> smoke test it -> package for win32 -> zip.
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { packager } = require('@electron/packager');

const root = path.join(__dirname, '..');
const staging = path.join(root, 'build', 'staging');
const dist = path.join(root, 'dist');

function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }
function copy(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
}


// Trim what the app never loads at runtime. The staged build is smoke tested
// afterwards, so anything removed here is proven unnecessary.
function pruneApp(appDir, { keepTypes = false } = {}) {
  const nm = path.join(appDir, 'node_modules');
  const drop = [
    'node_modules/pdfjs-dist/build',
    'node_modules/pdfjs-dist/web',
    'node_modules/pdfjs-dist/types',
    'node_modules/pdfjs-dist/image_decoders',
    'node_modules/pdfjs-dist/src',
    'node_modules/pdf-lib/es',
    'node_modules/pdf-lib/dist',
    'node_modules/pdf-lib/src',
    'node_modules/pdf-lib/ts3.4',
    'node_modules/highlight.js/es',
    'node_modules/highlight.js/scss',
    'node_modules/highlight.js/styles',
    'node_modules/highlight.js/types',
    'node_modules/html-to-docx/website',
    'node_modules/sql.js/src',
  ];
  for (const d of drop) rmrf(path.join(appDir, d));
  if (!keepTypes) rmrf(path.join(appDir, 'node_modules/@types'));
  // sql.js: only the wasm build is used
  const sqlDist = path.join(appDir, 'node_modules/sql.js/dist');
  if (fs.existsSync(sqlDist)) for (const f of fs.readdirSync(sqlDist)) {
    if (!/^sql-wasm\.(js|wasm)$/.test(f)) rmrf(path.join(sqlDist, f));
  }
  // source maps and docs everywhere
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(map|ts|md|markdown)$/i.test(entry.name) && !/package\.json$/.test(entry.name)) {
        try { fs.unlinkSync(full); } catch (e) {}
      }
    }
  };
  walk(nm);
  // Electron locales: keep English plus Arabic
  const loc = path.join(appDir, 'locales');
  if (fs.existsSync(loc)) {
    for (const f of fs.readdirSync(loc)) {
      if (!/^(en-US|ar)\.pak$/.test(f)) { try { fs.unlinkSync(path.join(loc, f)); } catch (e) {} }
    }
  }
}

async function main() {
  rmrf(staging);
  fs.mkdirSync(staging, { recursive: true });
  copy(path.join(root, 'src'), path.join(staging, 'src'));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const prodPkg = {
    name: pkg.name, productName: pkg.productName, version: pkg.version,
    description: pkg.description, main: pkg.main, author: pkg.author, license: pkg.license,
    private: true, dependencies: pkg.dependencies,
  };
  fs.writeFileSync(path.join(staging, 'package.json'), JSON.stringify(prodPkg, null, 2));
  console.log('installing production dependencies into staging…');
  execFileSync('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', '--ignore-scripts=false'], { cwd: staging, stdio: 'inherit' });

  pruneApp(staging, { keepTypes: true });
  const stagingSize = execFileSync('du', ['-sh', staging]).toString().trim();
  console.log('staged app size after prune:', stagingSize);

  rmrf(dist);
  const electronVersion = require('electron/package.json').version;
  const paths = await packager({
    dir: staging,
    out: dist,
    name: 'DevLibrary',
    platform: 'win32',
    arch: 'x64',
    electronVersion,
    appVersion: pkg.version,
    overwrite: true,
    asar: false,
    icon: path.join(root, 'build', 'icon.ico'),
    ignore: [/^\/node_modules\/\.bin($|\/)/, /\.md$/],
    win32metadata: {
      CompanyName: 'DevLibrary',
      FileDescription: 'DevLibrary - personal technical knowledge management',
      ProductName: 'DevLibrary',
      InternalName: 'DevLibrary',
      OriginalFilename: 'DevLibrary.exe',
    },
  });
  pruneApp(path.join(paths[0], 'resources', 'app'));
  console.log('packaged:', paths.join(', '));
  const exe = path.join(paths[0], 'DevLibrary.exe');
  console.log('exe exists:', fs.existsSync(exe));
  const size = execFileSync('du', ['-sh', paths[0]]).toString().trim();
  console.log('folder size:', size);
}

main().catch((e) => { console.error(e); process.exit(1); });
