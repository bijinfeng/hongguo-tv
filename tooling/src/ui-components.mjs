import { uiComponentsOptions } from './ui-components-options.mjs';
import { uiWeb } from './ui-web.mjs';

await uiWeb(uiComponentsOptions(process.argv.slice(2)));
