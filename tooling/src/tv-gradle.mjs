import { run } from './process.mjs';

const STRICT_VERIFICATION = '--dependency-verification=strict';
const WRITER_PREFIX = '--write-verification-';
const VERIFICATION_PREFIX = '--dependency-verification=';

/**
 * Add the repository's non-negotiable Gradle dependency verification mode to every TV build.
 *
 * This is an argument builder rather than a Gradle-specific environment variable so the same
 * policy covers normal tooling runners and the cancellable acceptance-command wrapper.
 */
export function tvGradleArgs(args = []) {
  if (!Array.isArray(args)) throw new TypeError('Gradle arguments must be an array');
  const values = args.map((arg) => String(arg));
  const passthrough = [];
  for (let index = 0; index < values.length; index += 1) {
    const arg = values[index];
    if (arg.startsWith(WRITER_PREFIX))
      throw new Error('TV Gradle builds cannot modify dependency verification metadata');
    if (arg === '--dependency-verification') {
      if (values[index + 1] !== 'strict')
        throw new Error('TV Gradle builds require strict dependency verification');
      index += 1;
      continue;
    }
    if (arg.startsWith(VERIFICATION_PREFIX)) {
      if (arg !== STRICT_VERIFICATION)
        throw new Error('TV Gradle builds require strict dependency verification');
      continue;
    }
    passthrough.push(arg);
  }
  return [STRICT_VERIFICATION, ...passthrough];
}

/** Run one TV Gradle invocation with strict dependency verification. */
export async function runTvGradle(command, args = [], options = {}) {
  await run(command, tvGradleArgs(args), options);
}
