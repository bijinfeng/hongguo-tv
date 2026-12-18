import { pathToFileURL } from 'node:url';
import { uiWeb } from './ui-web.mjs';

/** Targets are product layouts; tests are headless, previews and captures use Web. */
export function uiComponentsOptions(argv) {
  const [command, ...rest] = argv;
  if (!['preview', 'test', 'capture'].includes(command))
    throw new Error('Expected preview|test|capture');
  const options = {
    command,
    target: command === 'preview' ? 'desktop' : 'all',
    port: 8798,
  };
  for (let index = 0; index < rest.length; index += 2) {
    const flag = rest[index];
    const value = rest[index + 1];
    if (!value) throw new Error(`Expected a value after ${flag}`);
    if (flag === '--target' && ['desktop', 'tv', 'all'].includes(value)) {
      if (command === 'preview' && value === 'all') throw new Error('Preview needs desktop|tv');
      options.target = value;
    } else if (flag === '--browser' && command === 'capture') {
      options.browser = value;
    } else if (flag === '--filter' && command !== 'preview') {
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
