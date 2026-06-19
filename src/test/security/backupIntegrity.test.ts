import { readFileSync } from 'node:fs';
import path from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

describe('backup integrity contracts', () => {
  const backupScriptPath = path.resolve(
    process.cwd(),
    'deploy/scripts/backup-instance.sh',
  );
  const restoreScriptPath = path.resolve(
    process.cwd(),
    'deploy/scripts/restore-instance.sh',
  );

  let backupScript: string;
  let restoreScript: string;

  beforeAll(() => {
    backupScript = readFileSync(backupScriptPath, 'utf8');
    restoreScript = readFileSync(restoreScriptPath, 'utf8');
  });

  describe('backup-instance.sh — checksum generation', () => {
    it('contains checksums.json SHA-256 generation', () => {
      expect(backupScript).toContain('checksums.json');
      expect(backupScript).toContain('sha256sum');
      expect(backupScript).toContain('sort -k2');
    });

    it('generates checksums in the work directory', () => {
      expect(backupScript).toContain('cd "${WORK_DIR}"');
      expect(backupScript).toContain('checksums.json');
    });

    it('excludes checksums.json and signature.json from checksum listing', () => {
      expect(backupScript).toContain('! -name checksums.json');
      expect(backupScript).toContain('! -name signature.json');
    });

    it('rebuilds the archive after adding checksum files', () => {
      expect(backupScript).toContain('rm -f "${ARCHIVE_PATH}"');
      const afterChecksums = backupScript.substring(
        backupScript.indexOf('checksums.json'),
      );
      expect(afterChecksums).toContain('tar -czf "${ARCHIVE_PATH}"');
    });

    it('uses sha256sum -c compatible format (two spaces between hash and path)', () => {
      expect(backupScript).toContain('find . -type f');
      expect(backupScript).toContain('-exec sha256sum');
    });
  });

  describe('backup-instance.sh — signature generation', () => {
    it('contains signature.json HMAC-SHA256 generation', () => {
      expect(backupScript).toContain('signature.json');
      expect(backupScript).toContain('openssl dgst -sha256 -mac HMAC');
      expect(backupScript).toContain('BACKUP_SIGNING_KEY');
    });

    it('falls back signing key through BACKUP_ENCRYPTION_KEY and BOOTSTRAP_CONFIG_ENCRYPTION_KEY', () => {
      const signingKeyLine =
        'BACKUP_SIGNING_KEY="${BACKUP_SIGNING_KEY:-${BACKUP_ENCRYPTION_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"';
      expect(backupScript).toContain(signingKeyLine);
    });

    it('writes the signing key to a temp file with chmod 600 and cleans up', () => {
      expect(backupScript).toContain('SIGNING_KEY_FILE=');
      expect(backupScript).toContain('mktemp');
      expect(backupScript).toContain('chmod 600');
      expect(backupScript).toContain('rm -f "${SIGNING_KEY_FILE}"');
    });

    it('uses HMAC-SHA256 with hexkey derived from temp keyfile', () => {
      expect(backupScript).toContain('xxd -p -c 256 "${SIGNING_KEY_FILE}"');
      expect(backupScript).toContain('-macopt "hexkey:');
      expect(backupScript).toContain('-binary');
    });

    it('outputs hex digest with no newlines to signature.json', () => {
      expect(backupScript).toContain('xxd -p -c 256');
      expect(backupScript).toContain("tr -d '\\n'");
      expect(backupScript).toContain('> "${WORK_DIR}/signature.json"');
    });

    it('only signs when BACKUP_SIGNING_KEY is non-empty', () => {
      expect(backupScript).toContain(
        '[ -n "${BACKUP_SIGNING_KEY}" ]',
      );
    });
  });

  describe('restore-instance.sh — signature verification', () => {
    it('resolves BACKUP_SIGNING_KEY with fallback chain', () => {
      const signingKeyLine =
        'BACKUP_SIGNING_KEY="${BACKUP_SIGNING_KEY:-${BACKUP_ENCRYPTION_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}"';
      expect(restoreScript).toContain(signingKeyLine);
    });

    it('verifies signature.json when present', () => {
      expect(restoreScript).toContain('[ -f "${RESTORE_DIR}/signature.json" ]');
      expect(restoreScript).toContain('openssl dgst -sha256 -mac HMAC');
      expect(restoreScript).toContain('EXPECTED_SIGN=');
      expect(restoreScript).toContain('ACTUAL_SIGN=');
    });

    it('compares expected vs actual signature', () => {
      expect(restoreScript).toContain(
        '[ "${EXPECTED_SIGN}" != "${ACTUAL_SIGN}" ]',
      );
    });

    it('uses temp file with chmod 600 for signing key on restore', () => {
      const afterSignatureCheck = restoreScript.substring(
        restoreScript.indexOf('RESTORE_DIR="$(find'),
      );
      expect(afterSignatureCheck).toContain('SIGNING_KEY_FILE=');
      expect(afterSignatureCheck).toContain('chmod 600');
      expect(afterSignatureCheck).toContain(
        'rm -f "${SIGNING_KEY_FILE}"',
      );
    });

    it('refuses restore when signature.json is missing and BACKUP_ALLOW_UNSIGNED_RESTORE is not true', () => {
      expect(restoreScript).toContain(
        'Archiwum nie zawiera podpisu (signature.json). Odrzucono restore.',
      );
      expect(restoreScript).toContain(
        'BACKUP_ALLOW_UNSIGNED_RESTORE:-}',
      );
      expect(restoreScript).toContain('!= "true"');
    });

    it('allows restore with missing signature when BACKUP_ALLOW_UNSIGNED_RESTORE=true', () => {
      expect(restoreScript).toContain('BACKUP_ALLOW_UNSIGNED_RESTORE');
      expect(restoreScript).toContain('Kontynuuję mimo');
    });

    it('prints error and exits with code 1 on signature mismatch without override', () => {
      expect(restoreScript).toContain(
        'Weryfikacja podpisu archiwum NIE POWIODŁA SIĘ',
      );
      expect(restoreScript).toContain('exit 1');
    });
  });

  describe('restore-instance.sh — checksum verification', () => {
    it('verifies checksums.json with sha256sum -c from RESTORE_DIR', () => {
      expect(restoreScript).toContain('cd "${RESTORE_DIR}"');
      expect(restoreScript).toContain('sha256sum -c checksums.json');
    });

    it('refuses restore on checksum failure when override is not set', () => {
      const afterChecksumCheck = restoreScript.substring(
        restoreScript.indexOf('checksums.json'),
      );
      expect(afterChecksumCheck).toContain(
        'Weryfikacja sum kontrolnych (checksums.json) NIE POWIODŁA SIĘ',
      );
      expect(afterChecksumCheck).toContain('exit 1');
    });

    it('allows restore on checksum failure when BACKUP_ALLOW_UNSIGNED_RESTORE=true', () => {
      expect(restoreScript).toContain(
        'Kontynuuję mimo błędów sum kontrolnych',
      );
    });

    it('checks for checksums.json existence before verifying', () => {
      expect(restoreScript).toContain(
        '[ -f "${RESTORE_DIR}/checksums.json" ]',
      );
    });

    it('captures exit code from sha256sum -c for error reporting', () => {
      expect(restoreScript).toContain('RC=$?');
      expect(restoreScript).toContain('exit code %d');
    });
  });

  describe('cross-script consistency', () => {
    it('both scripts use the same HMAC algorithm and hex output', () => {
      expect(backupScript).toContain('openssl dgst -sha256 -mac HMAC');
      expect(restoreScript).toContain('openssl dgst -sha256 -mac HMAC');
      expect(backupScript).toContain('xxd -p -c 256');
      expect(restoreScript).toContain('xxd -p -c 256');
    });

    it('both scripts use the same signing key fallback chain', () => {
      const fallback =
        '${BACKUP_SIGNING_KEY:-${BACKUP_ENCRYPTION_KEY:-${BOOTSTRAP_CONFIG_ENCRYPTION_KEY:-}}}';
      expect(backupScript).toContain(fallback);
      expect(restoreScript).toContain(fallback);
    });

    it('both scripts write signing key to temp file and clean up', () => {
      expect(backupScript).toContain('SIGNING_KEY_FILE="$(mktemp)"');
      expect(restoreScript).toContain('SIGNING_KEY_FILE="$(mktemp)"');
      expect(backupScript).toContain('rm -f "${SIGNING_KEY_FILE}"');
      expect(restoreScript).toContain('rm -f "${SIGNING_KEY_FILE}"');
    });
  });
});
