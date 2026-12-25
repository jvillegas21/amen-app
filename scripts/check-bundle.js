/**
 * Proves the app bundles for iOS and Android. Needs no Xcode or Android SDK.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkEnv, expoExport } = require('./expoExport');

const main = async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'amen-bundle-'));
  try {
    await expoExport(['ios', 'android'], outDir, checkEnv());
    console.log('check:bundle passed (ios, android)');
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
};

main().catch((error) => {
  console.error(`check:bundle failed: ${error.message}`);
  process.exit(1);
});
