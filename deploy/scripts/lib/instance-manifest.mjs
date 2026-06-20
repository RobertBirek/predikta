import { readFile } from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import { z } from 'zod';

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const composeProjectPattern = /^[a-z0-9][a-z0-9_-]*$/;

const isSafeRelativePath = (value) => {
  if (typeof value !== 'string' || value.trim() === '') return false;
  if (path.isAbsolute(value)) return false;

  const normalized = path.posix.normalize(value.replaceAll('\\', '/'));
  if (normalized === '.' || normalized === './') return true;
  if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) return false;
  return !normalized.startsWith('/');
};

const looksLikeSecretKey = (key) => /secret|password|token|private|serviceRoleKey|clientSecret/i.test(key);

const rejectSecretKeys = (value, trail = []) => {
  if (!value || typeof value !== 'object') return;

  for (const [key, child] of Object.entries(value)) {
    if (looksLikeSecretKey(key)) {
      throw new Error(`Manifest cannot contain secret field: ${[...trail, key].join('.')}`);
    }
    rejectSecretKeys(child, [...trail, key]);
  }
};

const urlSchema = z.string().url();

const manifestSchema = z.object({
  app: z.object({
    slug: z.string().regex(slugPattern, 'app.slug must use lowercase kebab-case'),
    name: z.string().min(1),
    baseUrl: urlSchema,
    additionalRedirectUrls: z.array(urlSchema).default([]),
  }).strict(),
  supabase: z.object({
    baseUrl: urlSchema,
    projectId: z.string().min(1),
  }).strict(),
  deploy: z.object({
    composeProjectName: z.string().regex(composeProjectPattern, 'deploy.composeProjectName must be Docker-safe'),
    dataRoot: z.string().refine(isSafeRelativePath, 'deploy.dataRoot must be a safe relative path'),
    bindIp: z.string().min(1),
    webPort: z.number().int().positive(),
    kongPort: z.number().int().positive(),
    studioPort: z.number().int().positive(),
    metaPort: z.number().int().positive(),
  }).strict(),
  version: z.object({
    app: z.string().min(1),
    gitSha: z.string().min(1),
  }).strict(),
  images: z.object({
    web: z.string().min(1),
    api: z.string().min(1),
    functions: z.string().min(1),
  }).strict(),
  modules: z.object({
    disabled: z.array(z.string().min(1)).default([]),
  }).strict(),
}).strict();

export const validateInstanceManifest = (input) => {
  rejectSecretKeys(input);
  return manifestSchema.parse(input);
};

export const loadInstanceManifest = async (manifestPath) => {
  const raw = await readFile(manifestPath, 'utf8');
  const parsed = YAML.parse(raw);
  return validateInstanceManifest(parsed);
};
