import { runProvisioningCli } from './lib/instance-runner.mjs';

await runProvisioningCli(process.argv.slice(2));
