import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";
import { resolve } from "node:path";

const MAX_MANIFEST_BYTES = 64 * 1024;
const TRUSTED_OWNER_UID = 0;
const descriptorFlags = constants.O_RDONLY | constants.O_NOFOLLOW;
const directoryFlags = descriptorFlags | constants.O_DIRECTORY;

class VerificationFailure extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function fail(code) {
  throw new VerificationFailure(code);
}

function close(descriptor) {
  if (descriptor !== -1) closeSync(descriptor);
}

function assertTrustedDirectory(stat) {
  if (!stat.isDirectory() || stat.uid !== TRUSTED_OWNER_UID || (stat.mode & 0o022) !== 0) fail("unsafe_parent");
}

function openRelative(parent, component, flags) {
  return openSync(`/proc/self/fd/${parent}/${component}`, flags);
}

function pathComponents(value) {
  if (!value || value.startsWith("/") || value.split("/").some((part) => !part || part === "." || part === "..")) {
    fail("invalid_path");
  }
  return value.split("/");
}

function openTrustedBundleRoot(root) {
  const components = resolve(root).split("/").filter(Boolean);
  let descriptor = -1;
  try {
    descriptor = openSync("/", directoryFlags);
    assertTrustedDirectory(fstatSync(descriptor));
    for (const component of components) {
      const child = openRelative(descriptor, component, directoryFlags);
      assertTrustedDirectory(fstatSync(child));
      close(descriptor);
      descriptor = child;
    }
    return descriptor;
  } catch (error) {
    close(descriptor);
    if (error instanceof VerificationFailure) throw error;
    fail("unsafe_parent");
  }
}

function openTrustedFile(rootDescriptor, path, maxBytes) {
  const components = pathComponents(path);
  let parent = -1;
  let descriptor = -1;
  try {
    parent = rootDescriptor;
    for (const component of components.slice(0, -1)) {
      const child = openRelative(parent, component, directoryFlags);
      if (parent !== rootDescriptor) close(parent);
      parent = child;
      assertTrustedDirectory(fstatSync(parent));
    }
    descriptor = openRelative(parent, components.at(-1), descriptorFlags);
    const stat = fstatSync(descriptor);
    if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== TRUSTED_OWNER_UID || (stat.mode & 0o022) !== 0 || stat.size > maxBytes) {
      fail("unsafe_file");
    }
    return { descriptor, size: stat.size };
  } catch (error) {
    close(descriptor);
    if (error instanceof VerificationFailure) throw error;
    fail("unsafe_path");
  } finally {
    if (parent !== rootDescriptor) close(parent);
  }
}

function readTrustedFile(rootDescriptor, path, maxBytes) {
  const { descriptor, size } = openTrustedFile(rootDescriptor, path, maxBytes);
  try {
    const buffer = Buffer.alloc(size);
    let offset = 0;
    while (offset < size) {
      try {
        const count = readSync(descriptor, buffer, offset, size - offset, offset);
        if (count <= 0) fail("short_read");
        offset += count;
      } catch (error) {
        if (error?.code !== "EINTR") throw error;
      }
    }
    const after = fstatSync(descriptor);
    if (after.size !== size || after.nlink !== 1 || !after.isFile()) fail("changed_file");
    return buffer;
  } finally {
    close(descriptor);
  }
}

function parseManifest(buffer) {
  let manifest;
  try {
    manifest = JSON.parse(buffer.toString("utf8"));
  } catch {
    fail("invalid_manifest");
  }
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest) || Object.keys(manifest).length !== 2 || manifest.version !== 1 || !Array.isArray(manifest.files) || manifest.files.length === 0) {
    fail("invalid_manifest");
  }
  const paths = new Set();
  for (const entry of manifest.files) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || Object.keys(entry).length !== 3 || typeof entry.path !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(entry.path) || entry.path.includes("//") || entry.path.split("/").includes("..") || !/^[a-f0-9]{64}$/.test(entry.sha256) || !Number.isSafeInteger(entry.max_bytes) || entry.max_bytes < 1 || entry.max_bytes > 16 * 1024 * 1024 || paths.has(entry.path)) {
      fail("invalid_manifest");
    }
    paths.add(entry.path);
  }
  return manifest;
}

function verify(root, manifestPath) {
  const rootDescriptor = openTrustedBundleRoot(root);
  try {
    const manifest = parseManifest(readTrustedFile(rootDescriptor, manifestPath, MAX_MANIFEST_BYTES));
    for (const entry of manifest.files) {
      const content = readTrustedFile(rootDescriptor, entry.path, entry.max_bytes);
      const digest = createHash("sha256").update(content).digest("hex");
      if (digest !== entry.sha256) fail("hash_mismatch");
    }
  } finally {
    close(rootDescriptor);
  }
}

const root = process.env.RESTORE_DRILL_BUNDLE_ROOT ?? process.cwd();
try {
  verify(root, "deploy/scripts/lib/restore-drill-bundle.manifest.json");
} catch (error) {
  const code = error instanceof VerificationFailure ? error.code : "verification_failed";
  process.stderr.write(`restore_drill_bundle_verifier=${code}\n`);
  process.exitCode = 1;
}
