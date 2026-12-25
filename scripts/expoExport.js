const { spawn } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

/**
 * Environment for checks: .env is not loaded and every public variable is set
 * here, so a check can never reach a real backend.
 */
const checkEnv = ({ supabaseUrl = 'http://127.0.0.1:54321', anonKey = 'placeholder-anon-key' } = {}) => ({
  ...process.env,
  EXPO_NO_DOTENV: '1',
  EXPO_NO_TELEMETRY: '1',
  EXPO_OFFLINE: '1',
  CI: '1',
  EXPO_PUBLIC_SUPABASE_URL: supabaseUrl,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: anonKey,
  EXPO_PUBLIC_OPENAI_API_KEY: '',
});

/** Run `expo export` for the given platforms into outDir. */
const expoExport = (platforms, outDir, env) =>
  new Promise((resolve, reject) => {
    const args = ['export', '--clear', '--output-dir', outDir];
    platforms.forEach((platform) => args.push('--platform', platform));

    const child = spawn(path.join(ROOT, 'node_modules/.bin/expo'), args, {
      cwd: ROOT,
      env,
      stdio: 'inherit',
    });

    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`expo export exited with code ${code}`))
    );
  });

module.exports = { ROOT, checkEnv, expoExport };
