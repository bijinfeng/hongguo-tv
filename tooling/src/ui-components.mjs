import { pathToFileURL } from 'node:url';
import { uiWeb } from './ui-web.mjs';

/** Targets are product layouts; the rendering host is always Web. */
export function uiComponentsOptions(argv) {
  const [command, ...rest] = argv;
  if (!['preview', 'test'].includes(command)) throw new Error('Expected preview|test');
  const options = {
    command,
    target: command === 'test' ? 'all' : 'desktop',
    port: 8798,
    // The preview is a product view: it always reads the real Rust API. The test runner sets
    // synthetic HTTP fixtures for `ui:test` itself.
    data: command === 'test' ? 'fixture' : 'live',
  };
  for (let index = 0; index < rest.length; index += 2) {
    const flag = rest[index];
    const value = rest[index + 1];
    if (!value) throw new Error(`Expected a value after ${flag}`);
    if (flag === '--target' && ['desktop', 'tv', 'all'].includes(value)) {
      if (command === 'preview' && value === 'all') throw new Error('Preview needs desktop|tv');
      options.target = value;
    } else if (flag === '--browser' && command === 'test') {
      options.browser = value;
    } else if (flag === '--filter' && command === 'test') {
      // A local iteration runs the suites that can be affected, not the whole matrix: the Web
      // host is quicker cold but slower per test than the native runner, so a full pass is a
      // batch gate, not the edit loop.
      options.filter = value;
    } else if (flag === '--port' && command === 'preview') {
      const port = Number(value);
      if (!Number.isInteger(port) || port < 1 || port > 65535)
        throw new Error('Expected --port 1-65535');
      options.port = port;
    } else throw new Error(`Unknown option ${flag} ${value} for ${command}`);
  }
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await uiWeb(uiComponentsOptions(process.argv.slice(2)));
