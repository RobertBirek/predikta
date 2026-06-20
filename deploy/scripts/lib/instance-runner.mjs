import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { loadInstanceManifest } from './instance-manifest.mjs';
import { renderInstanceEnv } from './instance-env.mjs';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(moduleDir, '../../..');
const deployDir = path.join(repoRoot, 'deploy');
const defaultEnvPath = path.join(deployDir, '.env');
const defaultTemplatePath = path.join(deployDir, '.env.template');

const runProcess = (command, args, cwd = repoRoot) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { cwd, stdio: 'inherit', env: process.env });
  child.once('error', reject);
  child.once('exit', (code) => {
    if (code === 0) {
      resolve();
      return;
    }
    reject(new Error(`${command} ${args.join(' ')} failed with exit code ${code}`));
  });
});

const defaultReadTemplate = async () => readFile(defaultTemplatePath, 'utf8');
const defaultWriteEnv = async (renderedEnv, outputEnvPath = defaultEnvPath) => writeFile(outputEnvPath, renderedEnv, 'utf8');

const defaultRunStage = async (stage, context) => {
  const { outputEnvPath = defaultEnvPath } = context;

  if (stage === 'init-instance') {
    await runProcess('bash', [path.join(deployDir, 'scripts', 'init-instance.sh')]);
    return;
  }

  if (stage === 'generate-secrets') {
    await runProcess('bash', [path.join(deployDir, 'scripts', 'generate-secrets.sh')]);
    return;
  }

  if (stage === 'compose-up') {
    await runProcess('docker', ['compose', '--env-file', outputEnvPath, '-f', path.join(deployDir, 'compose.yaml'), '-f', path.join(deployDir, 'compose.override.yaml'), 'up', '-d', '--build']);
    return;
  }

  if (stage === 'apply-migrations') {
    await runProcess('bash', [path.join(deployDir, 'scripts', 'apply-migrations.sh')]);
    return;
  }

  if (stage === 'smoke-test') {
    await runProcess('bash', [path.join(deployDir, 'scripts', 'smoke-test.sh')]);
    return;
  }
};

const defaultCheckBootstrap = async ({ manifest }) => {
  const statusUrl = new URL('/api/bootstrap/status', manifest.app.baseUrl);
  const response = await fetch(statusUrl);
  const body = await response.json();
  return body;
};

export const parseProvisionArgs = (argv) => {
  let manifestPath = null;
  let dryRun = false;
  let skipSmoke = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--manifest') {
      manifestPath = argv[++i] ?? null;
      continue;
    }
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (arg === '--skip-smoke') {
      skipSmoke = true;
    }
  }

  if (!manifestPath) {
    throw new Error('Missing required --manifest <path>');
  }

  return { manifestPath, dryRun, skipSmoke };
};

export const createProvisionRunner = (deps = {}) => {
  const loadManifest = deps.loadManifest ?? loadInstanceManifest;
  const readTemplate = deps.readTemplate ?? defaultReadTemplate;
  const writeEnv = deps.writeEnv ?? defaultWriteEnv;
  const runStage = deps.runStage ?? defaultRunStage;
  const checkBootstrap = deps.checkBootstrap ?? defaultCheckBootstrap;

  return {
    async provision({ manifestPath, dryRun = false, skipSmoke = false }) {
      const manifest = await loadManifest(manifestPath);
      const templateText = await readTemplate({ manifestPath, manifest });
      const renderedEnv = renderInstanceEnv(templateText, manifest);

      const executeStage = async (stage, context) => {
        try {
          await runStage(stage, context);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          throw new Error(`provision stage ${stage} failed: ${message}`);
        }
      };

      await executeStage('render-env', { manifest, templateText, renderedEnv, outputEnvPath: defaultEnvPath, dryRun });

      if (dryRun) {
        return {
          status: 'completed',
          manifestPath,
          manifest,
          bootstrap: null,
          dryRun,
          skipSmoke,
        };
      }

      await writeEnv(renderedEnv, defaultEnvPath, { manifest, renderedEnv });

      const stageContext = { manifest, renderedEnv, outputEnvPath: defaultEnvPath, dryRun };

      await executeStage('init-instance', stageContext);
      await executeStage('generate-secrets', stageContext);
      await executeStage('compose-up', stageContext);
      await executeStage('apply-migrations', stageContext);
      await executeStage('bootstrap-check', stageContext);

      const bootstrap = await checkBootstrap({ manifest, renderedEnv, outputEnvPath: defaultEnvPath });

      if (!skipSmoke && !dryRun) {
        await executeStage('smoke-test', stageContext);
      }

      return {
        status: 'completed',
        manifestPath,
        manifest,
        bootstrap,
        dryRun,
        skipSmoke,
      };
    },
  };
};

export const runProvisioningCli = async (argv = process.argv.slice(2)) => {
  const args = parseProvisionArgs(argv);
  const runner = createProvisionRunner();
  const result = await runner.provision(args);
  console.log(JSON.stringify(result, null, 2));
  return result;
};
