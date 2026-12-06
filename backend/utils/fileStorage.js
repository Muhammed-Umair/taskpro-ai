const path = require('path');
const fs = require('fs');

const uploadsRoot = path.resolve(__dirname, '../uploads');

function getDriverName() {
  return (process.env.STORAGE_DRIVER || 'local').toLowerCase();
}

function getUploadsRoot() {
  return uploadsRoot;
}

function ensureUploadsDir() {
  if (!fs.existsSync(uploadsRoot)) {
    fs.mkdirSync(uploadsRoot, { recursive: true });
  }
  return uploadsRoot;
}

function sanitizeStoredFilename(storedUrlOrName) {
  if (!storedUrlOrName || typeof storedUrlOrName !== 'string') return '';
  return path.basename(storedUrlOrName);
}

function resolveLocalUpload(storedUrlOrName) {
  const filename = sanitizeStoredFilename(storedUrlOrName);
  if (!filename) return null;
  const resolved = path.resolve(uploadsRoot, filename);
  if (!resolved.startsWith(uploadsRoot)) return null;
  return { filename, resolved };
}

function deleteStoredFile(storedUrlOrName) {
  if (!storedUrlOrName) return false;
  if (getDriverName() === 's3') {
    // Cloud storage hook: integrate AWS SDK DeleteObjectCommand when S3 bucket credentials are configured.
    return false;
  }
  const target = resolveLocalUpload(storedUrlOrName);
  if (!target || !fs.existsSync(target.resolved)) return false;
  try {
    fs.unlinkSync(target.resolved);
    return true;
  } catch (_) {
    return false;
  }
}

function listLocalUploads() {
  if (!fs.existsSync(uploadsRoot)) return [];
  return fs.readdirSync(uploadsRoot)
    .map((filename) => {
      const full = path.resolve(uploadsRoot, filename);
      if (!full.startsWith(uploadsRoot)) return null;
      const stat = fs.statSync(full);
      if (!stat.isFile()) return null;
      return { filename, sizeBytes: stat.size, modifiedAt: stat.mtime };
    })
    .filter(Boolean);
}

function pruneAllStoredFiles() {
  const files = listLocalUploads();
  let removed = 0;
  for (const file of files) {
    if (deleteStoredFile(file.filename)) removed++;
  }
  return removed;
}

module.exports = {
  getDriverName,
  getUploadsRoot,
  ensureUploadsDir,
  resolveLocalUpload,
  deleteStoredFile,
  listLocalUploads,
  pruneAllStoredFiles,
};
