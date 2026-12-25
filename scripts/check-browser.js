/**
 * Boots the web build in Chrome against a local mock backend and runs every
 * flow in scripts/browser/flows/, in light and dark, at phone size.
 *
 * Fails on a page error or on any request that leaves this machine.
 * Screenshots go to test-results/browser/.
 *
 * A flow is one file exporting:
 *   name         used in output and screenshot names
 *   signedIn     optional: start with a stored session
 *   configured   optional: false uses the build without Supabase variables
 *   setup(mock)  optional: prepare mock data before the page loads
 *   run({ page, mock, screenshot })
 */
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright-core');
const { ROOT, checkEnv, expoExport } = require('./expoExport');
const { createMockServer } = require('./browser/mockServer');

const FLOWS_DIR = path.join(__dirname, 'browser/flows');
const SCREENSHOTS = path.join(ROOT, 'test-results/browser');
const LOCAL_HOSTS = ['127.0.0.1', 'localhost'];
const TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
};

const serve = async (dir) => {
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://127.0.0.1');
    let file = path.join(dir, decodeURIComponent(pathname));
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(dir, 'index.html');
    }
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
};

const runFlow = async ({ browser, flow, colorScheme, appUrl, mock }) => {
  mock.reset();
  flow.setup?.(mock);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme });
  const problems = [];

  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (LOCAL_HOSTS.includes(url.hostname) || url.protocol === 'data:') return route.continue();
    problems.push(`non-local request: ${url.href}`);
    return route.abort();
  });

  if (flow.signedIn) {
    // supabase-js names the stored session after the first label of the API host
    const key = `sb-${new URL(mock.url).hostname.split('.')[0]}-auth-token`;
    await context.addInitScript(
      ([storageKey, value]) => window.localStorage.setItem(storageKey, value),
      [key, JSON.stringify(mock.session())]
    );
  }

  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  page.on('websocket', (socket) => {
    if (!LOCAL_HOSTS.includes(new URL(socket.url()).hostname)) {
      problems.push(`non-local websocket: ${socket.url()}`);
    }
  });

  const screenshot = (step) =>
    page.screenshot({ path: path.join(SCREENSHOTS, `${flow.name}-${step}-${colorScheme}.png`) });

  try {
    await page.goto(appUrl);
    await flow.run({ page, mock, screenshot });
  } catch (error) {
    problems.push(error.message);
    await screenshot('failure');
  } finally {
    await context.close();
  }

  return problems;
};

const main = async () => {
  const flows = fs
    .readdirSync(FLOWS_DIR)
    .filter((file) => file.endsWith('.js'))
    .sort()
    .map((file) => require(path.join(FLOWS_DIR, file)));

  fs.rmSync(SCREENSHOTS, { recursive: true, force: true });
  fs.mkdirSync(SCREENSHOTS, { recursive: true });
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'amen-browser-'));

  const cleanup = [() => fs.rmSync(workDir, { recursive: true, force: true })];
  let failures = 0;

  try {
    const mock = await createMockServer();
    cleanup.push(mock.close);

    const builds = {
      configured: checkEnv({ supabaseUrl: mock.url }),
      unconfigured: checkEnv({ supabaseUrl: '', anonKey: '' }),
    };
    const apps = {};
    for (const [name, env] of Object.entries(builds)) {
      const outDir = path.join(workDir, name);
      await expoExport(['web'], outDir, env);
      apps[name] = await serve(outDir);
      cleanup.push(apps[name].close);
    }

    const browser = await chromium.launch({ channel: 'chrome' });
    cleanup.push(() => browser.close());

    for (const flow of flows) {
      const appUrl = apps[flow.configured === false ? 'unconfigured' : 'configured'].url;
      for (const colorScheme of ['light', 'dark']) {
        const problems = await runFlow({ browser, flow, colorScheme, appUrl, mock });
        console.log(`${problems.length ? 'FAIL' : 'PASS'} ${flow.name} (${colorScheme})`);
        problems.forEach((problem) => console.log(`  ${problem}`));
        failures += problems.length ? 1 : 0;
      }
    }
  } finally {
    for (const close of cleanup.reverse()) await close();
  }

  if (failures) throw new Error(`${failures} flow run(s) failed`);
  console.log(`check:browser passed (${flows.length} flows, light and dark)`);
};

main().catch((error) => {
  console.error(`check:browser failed: ${error.message}`);
  process.exit(1);
});
