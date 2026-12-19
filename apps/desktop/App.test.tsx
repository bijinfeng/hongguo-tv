import {
  registerApplicationTests,
  registerBrowsingTests,
  registerTargetShellTests,
} from '../../packages/app/test/index';

/**
 * The desktop entry's product-specific run.
 *
 * Shared fixture behavior belongs to `cargo xtask ui test`'s headless suites. This entry keeps the
 * product assembly's remaining contracts and also runs headless by default. Real window and
 * system presentation acceptance uses the explicit host suites rather than this entire file.
 */
const mode = 'native';

registerApplicationTests('desktop', './HttpFixture.tsx', undefined, mode);
registerBrowsingTests('desktop', './HttpFixture.tsx', './Preview.tsx', mode);
registerTargetShellTests('desktop', './HttpFixture.tsx', mode);
