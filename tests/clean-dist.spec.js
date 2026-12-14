const { test, expect } = require('@playwright/test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { cleanDist, extractArtifactVersion } = require('../scripts/clean-dist');

function makeTempDist() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'theysay-clean-dist-'));
}

function writeFile(filePath, content = 'x') {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function writeMacUnpacked(distDir, dirName, version) {
  const plistPath = path.join(distDir, dirName, 'TheySay.app', 'Contents', 'Info.plist');
  writeFile(
    plistPath,
    `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>`
  );
}

function writeRawUnpacked(distDir, dirName, version) {
  const pkgPath = path.join(distDir, dirName, 'resources', 'app', 'package.json');
  writeFile(pkgPath, JSON.stringify({ name: 'theysay', version }));
}

test.describe('scripts/clean-dist.js', () => {
  test('extractArtifactVersion parses all release artifact patterns and ignores non-artifacts', () => {
    expect(extractArtifactVersion('TheySay-1.1.2-arm64.dmg')).toBe('1.1.2');
    expect(extractArtifactVersion('TheySay-1.1.2-x64.dmg')).toBe('1.1.2');
    expect(extractArtifactVersion('TheySay-1.1.2-arm64.dmg.blockmap')).toBe('1.1.2');
    expect(extractArtifactVersion('TheySay-Setup-1.1.2.exe')).toBe('1.1.2');
    expect(extractArtifactVersion('TheySay-Setup-1.1.2.exe.blockmap')).toBe('1.1.2');
    expect(extractArtifactVersion('TheySay-Portable-1.1.2.exe')).toBe('1.1.2');
    expect(extractArtifactVersion('TheySay-1.1.2.AppImage')).toBe('1.1.2');
    expect(extractArtifactVersion('theysay_1.1.2_amd64.deb')).toBe('1.1.2');
    expect(extractArtifactVersion('TheySay-1.2.0-beta.1-arm64.dmg')).toBe('1.2.0-beta.1');
    expect(extractArtifactVersion('TheySay-1.2.0-rc.2-arm64-mac.zip')).toBe('1.2.0-rc.2');
    expect(extractArtifactVersion('latest.yml')).toBeNull();
    expect(extractArtifactVersion('builder-debug.yml')).toBeNull();
    expect(extractArtifactVersion('notes.txt')).toBeNull();
  });

  test('prune mode removes older versions while preserving current version artifacts and manifests', () => {
    const distDir = makeTempDist();
    try {
      // Old release artifacts
      writeFile(path.join(distDir, 'TheySay-1.0.0-arm64.dmg'), 'old-dmg');
      writeFile(path.join(distDir, 'TheySay-1.1.1-x64.dmg'), 'old-dmg');
      writeFile(path.join(distDir, 'TheySay-Setup-1.1.1.exe'), 'old-exe');
      writeFile(path.join(distDir, 'TheySay-Portable-1.1.1.exe'), 'old-portable');
      writeFile(path.join(distDir, 'TheySay-1.1.1.AppImage'), 'old-appimage');
      writeFile(path.join(distDir, 'theysay_1.1.1_amd64.deb'), 'old-deb');
      writeFile(path.join(distDir, 'latest-linux.yml'), 'version: 1.1.1\n');
      writeMacUnpacked(distDir, 'mac', '1.1.1');
      writeRawUnpacked(distDir, 'linux-unpacked', '1.1.1');

      // Current release artifacts
      writeFile(path.join(distDir, 'TheySay-1.1.2-arm64.dmg'), 'new-dmg');
      writeFile(path.join(distDir, 'TheySay-Setup-1.1.2.exe'), 'new-exe');
      writeFile(path.join(distDir, 'latest.yml'), 'version: 1.1.2\n');
      writeMacUnpacked(distDir, 'mac-arm64', '1.1.2');
      writeRawUnpacked(distDir, 'win-unpacked', '1.1.2');
      writeFile(path.join(distDir, 'builder-debug.yml'), 'debug: true\n');

      const result = cleanDist({ distDir, currentVersion: '1.1.2' });

      expect(result.removed.sort()).toEqual([
        'TheySay-1.0.0-arm64.dmg',
        'TheySay-1.1.1-x64.dmg',
        'TheySay-1.1.1.AppImage',
        'TheySay-Portable-1.1.1.exe',
        'TheySay-Setup-1.1.1.exe',
        'latest-linux.yml',
        'linux-unpacked',
        'mac',
        'theysay_1.1.1_amd64.deb'
      ]);

      expect(fs.readdirSync(distDir).sort()).toEqual([
        'TheySay-1.1.2-arm64.dmg',
        'TheySay-Setup-1.1.2.exe',
        'builder-debug.yml',
        'latest.yml',
        'mac-arm64',
        'win-unpacked'
      ]);
    } finally {
      fs.rmSync(distDir, { recursive: true, force: true });
    }
  });

  test('prune mode cleans all stale builder files when version is bumped with no current artifacts yet', () => {
    const distDir = makeTempDist();
    try {
      writeFile(path.join(distDir, 'TheySay-1.1.2-arm64.dmg'), 'old-dmg');
      writeFile(path.join(distDir, 'TheySay-Setup-1.1.2.exe'), 'old-exe');
      writeFile(path.join(distDir, 'latest.yml'), 'version: 1.1.2\n');
      writeFile(path.join(distDir, 'builder-debug.yml'), 'debug: true\n');
      writeFile(path.join(distDir, 'builder-effective-config.yaml'), 'appId: test\n');
      writeFile(path.join(distDir, '.icon-ico', 'icon.ico'), 'ico');
      writeFile(path.join(distDir, 'win-unpacked', 'TheySay.exe'), 'bin');
      writeFile(path.join(distDir, 'custom-note.txt'), 'keep');

      const result = cleanDist({ distDir, currentVersion: '1.1.3' });

      expect(result.removed.sort()).toEqual([
        '.icon-ico',
        'TheySay-1.1.2-arm64.dmg',
        'TheySay-Setup-1.1.2.exe',
        'builder-debug.yml',
        'builder-effective-config.yaml',
        'latest.yml',
        'win-unpacked'
      ]);
      expect(fs.readdirSync(distDir)).toEqual(['custom-note.txt']);
    } finally {
      fs.rmSync(distDir, { recursive: true, force: true });
    }
  });

  test('--all mode removes the entire dist directory and handles missing directories safely', () => {
    const distDir = makeTempDist();
    writeFile(path.join(distDir, 'TheySay-1.1.2-arm64.dmg'), 'dmg');
    writeFile(path.join(distDir, 'custom-note.txt'), 'note');

    const first = cleanDist({ distDir, all: true, currentVersion: '1.1.2' });
    expect(first.removed.sort()).toEqual(['TheySay-1.1.2-arm64.dmg', 'custom-note.txt']);
    expect(fs.existsSync(distDir)).toBe(false);

    // Calling again on missing directory should be a clean no-op
    const second = cleanDist({ distDir, all: true, currentVersion: '1.1.2' });
    expect(second.removed).toEqual([]);
    expect(second.freedBytes).toBe(0);
  });
});
