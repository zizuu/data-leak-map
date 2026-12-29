import { createHash } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const incidentsPath = resolve(root, 'data/incidents.json');
const metadataPath = resolve(root, 'data/metadata.json');

const getTokyoDate = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const dateParts = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
};

const readMetadata = async () => {
  try {
    const metadata = JSON.parse(await readFile(metadataPath, 'utf8'));
    if (
      typeof metadata.lastUpdated !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(metadata.lastUpdated) ||
      typeof metadata.incidentsSha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(metadata.incidentsSha256)
    ) {
      throw new Error('data/metadata.json has invalid metadata.');
    }
    return metadata;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

export const updateDataMetadata = async ({ force = false } = {}) => {
  const incidents = await readFile(incidentsPath);
  const incidentsSha256 = createHash('sha256').update(incidents).digest('hex');
  const previous = await readMetadata();
  if (!force && previous?.incidentsSha256 === incidentsSha256) {
    return previous;
  }

  const metadata = {
    lastUpdated: getTokyoDate(),
    incidentsSha256,
  };
  const temporaryPath = `${metadataPath}.${process.pid}.tmp`;
  try {
    await writeFile(temporaryPath, `${JSON.stringify(metadata, null, 2)}\n`, {
      flag: 'wx',
    });
    await rename(temporaryPath, metadataPath);
  } catch (error) {
    await rm(temporaryPath, { force: true });
    throw error;
  }

  console.log(`Data metadata updated: ${metadata.lastUpdated}`);
  return metadata;
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  updateDataMetadata({ force: process.argv.includes('--force') }).catch((error) => {
    console.error('Unable to update data metadata:', error);
    process.exitCode = 1;
  });
}
