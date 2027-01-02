/* eslint-disable no-console */
import { packageOptions } from './common.js';
import { execSync } from 'child_process';

const buildType = (packageName: string) => {
  console.log(`Building types for ${packageName}`);
  try {
    // Examples import shared test support outside their published source root.
    // Check every source and test before emitting only the public declarations.
    const config = packageName === 'examples' ? 'tsconfig.build.json' : 'tsconfig.json';
    if (packageName === 'examples') {
      execSync(`tsc -p ./packages/${packageName}/tsconfig.json --noEmit`);
    }
    const out = execSync(`tsc -p ./packages/${packageName}/${config} --emitDeclarationOnly`);
    if (out.length > 0) {
      console.log(out.toString());
    }
  } catch (e) {
    if (e.stdout.length > 0) {
      console.error(e.stdout.toString());
    }
    if (e.stderr.length > 0) {
      console.error(e.stderr.toString());
    }
    // Exit the build process if we are in CI
    if (process.env.CI) {
      throw new Error(`Failed to build types for ${packageName}`);
    }
  }
};

for (const { packageName } of Object.values(packageOptions)) {
  buildType(packageName);
}
