import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { updateDataMetadata } from './update-data-metadata.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDirectory = resolve(root, 'data');
const incidentsPath = resolve(dataDirectory, 'incidents.json');
const candidatesPath = resolve(dataDirectory, 'hibp-candidates.json');
const statePath = resolve(dataDirectory, 'hibp-import-state.json');
const catalogUrl = 'https://haveibeenpwned.com/api/v3/breaches';
const minimumPwnCount = 100_000;
const exclusionFlags = [
  'IsFabricated',
  'IsRetired',
  'IsSpamList',
  'IsMalware',
  'IsStealerLog',
];

const normalizeName = (value) =>
  value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const normalizeDomain = (value) =>
  value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split(/[/?#]/, 1)[0]
    .replace(/^www\./, '')
    .replace(/:\d+$/, '')
    .replace(/\.$/, '');

const getIncidentDomains = (incident) => {
  const domains = [];
  if (typeof incident.domain === 'string' && incident.domain.trim()) {
    domains.push(normalizeDomain(incident.domain));
  }
  if (typeof incident.sourceUrl === 'string') {
    try {
      domains.push(normalizeDomain(new URL(incident.sourceUrl).hostname));
    } catch {
      // The incident validator reports malformed source URLs separately.
    }
  }
  return new Set(domains.filter(Boolean));
};

const findExistingMatches = (entry, incidents) => {
  const candidateNames = new Set(
    [entry.Name, entry.Title].map(normalizeName).filter(Boolean),
  );
  const candidateDomain = normalizeDomain(entry.Domain);

  return incidents.flatMap((incident) => {
    const names = [incident.company, incident.id, incident.companyEn]
      .filter((name) => typeof name === 'string')
      .map(normalizeName);
    const nameMatch = names.some((name) => candidateNames.has(name));
    const domainMatch =
      candidateDomain.length > 0 &&
      getIncidentDomains(incident).has(candidateDomain);

    if (!nameMatch && !domainMatch) return [];
    return [{
      id: incident.id,
      match: nameMatch && domainMatch ? 'name-and-domain' : nameMatch ? 'name' : 'domain',
    }];
  });
};

const hasValidCatalogShape = (entry) =>
  typeof entry === 'object' &&
  entry !== null &&
  typeof entry.Name === 'string' &&
  typeof entry.Title === 'string' &&
  typeof entry.Domain === 'string' &&
  typeof entry.BreachDate === 'string' &&
  Number.isFinite(Date.parse(entry.BreachDate)) &&
  typeof entry.AddedDate === 'string' &&
  Number.isFinite(Date.parse(entry.AddedDate)) &&
  typeof entry.ModifiedDate === 'string' &&
  Number.isFinite(Date.parse(entry.ModifiedDate)) &&
  Number.isSafeInteger(entry.PwnCount) &&
  Array.isArray(entry.DataClasses) &&
  entry.DataClasses.every((value) => typeof value === 'string') &&
  typeof entry.IsVerified === 'boolean' &&
  exclusionFlags.every((flag) => typeof entry[flag] === 'boolean');

const readPreviousImportAt = async () => {
  try {
    const state = JSON.parse(await readFile(statePath, 'utf8'));
    if (
      typeof state.lastImportedAt !== 'string' ||
      !Number.isFinite(Date.parse(state.lastImportedAt))
    ) {
      throw new Error('HIBP import state has an invalid lastImportedAt value.');
    }
    return state.lastImportedAt;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

const writeJsonAtomically = async (path, value) => {
  const temporaryPath = `${path}.${process.pid}.tmp`;
  try {
    await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, {
      flag: 'wx',
    });
    await rename(temporaryPath, path);
  } catch (error) {
    await rm(temporaryPath, { force: true });
    throw error;
  }
};

const run = async () => {
  const [previousImportAt, existingIncidents] = await Promise.all([
    readPreviousImportAt(),
    readFile(incidentsPath, 'utf8').then(JSON.parse),
  ]);
  if (!Array.isArray(existingIncidents)) {
    throw new TypeError('data/incidents.json must contain an array.');
  }

  const response = await fetch(catalogUrl, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'LeakMapWorld-HIBP-Catalog-Importer/1.0',
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`HIBP catalog request failed with HTTP ${response.status}.`);
  }

  const catalog = await response.json();
  if (!Array.isArray(catalog)) {
    throw new TypeError('HIBP catalog response must be an array.');
  }

  const importedAt = new Date().toISOString();
  const previousTimestamp = previousImportAt ? Date.parse(previousImportAt) : null;
  const validEntries = catalog.filter(hasValidCatalogShape);
  const invalidEntryCount = catalog.length - validEntries.length;
  const qualifyingEntries = validEntries.filter(
    (entry) =>
      entry.PwnCount >= minimumPwnCount &&
      exclusionFlags.every((flag) => entry[flag] === false),
  );
  const reviewedEntries = qualifyingEntries.map((entry) => {
    const existingMatches = findExistingMatches(entry, existingIncidents);
    const addedTimestamp = Date.parse(entry.AddedDate);
    const modifiedTimestamp = Date.parse(entry.ModifiedDate);
    let changeStatus = 'unchanged';

    if (previousTimestamp === null) {
      changeStatus = 'initial';
    } else if (addedTimestamp >= previousTimestamp) {
      changeStatus = 'new';
    } else if (modifiedTimestamp >= previousTimestamp) {
      changeStatus = 'updated';
    }

    return {
      Name: entry.Name,
      Title: entry.Title,
      Domain: entry.Domain,
      BreachDate: entry.BreachDate,
      AddedDate: entry.AddedDate,
      ModifiedDate: entry.ModifiedDate,
      PwnCount: entry.PwnCount,
      DataClasses: entry.DataClasses,
      IsVerified: entry.IsVerified,
      Attribution: entry.Attribution ?? null,
      IsUnverified: !entry.IsVerified,
      IsDuplicate: existingMatches.length > 0,
      DuplicateMatches: existingMatches,
      ChangeStatus: changeStatus,
    };
  });

  const duplicates = reviewedEntries.filter((entry) => entry.IsDuplicate);
  const candidates = reviewedEntries.filter((entry) => !entry.IsDuplicate);
  const changedCount = reviewedEntries.filter(
    (entry) => entry.ChangeStatus !== 'unchanged',
  ).length;
  const unverifiedCount = reviewedEntries.filter((entry) => entry.IsUnverified).length;
  const candidateFile = {
    source: catalogUrl,
    importedAt,
    previousImportAt,
    minimumPwnCount,
    summary: {
      totalCandidates: reviewedEntries.length,
      newOrUpdated: changedCount,
      existingDuplicates: duplicates.length,
      unverified: unverifiedCount,
      invalidCatalogEntries: invalidEntryCount,
    },
    candidates,
    existingDuplicates: duplicates,
  };

  await writeJsonAtomically(candidatesPath, candidateFile);
  await writeJsonAtomically(statePath, {
    lastImportedAt: importedAt,
    totalCandidates: reviewedEntries.length,
  });
  await updateDataMetadata({ force: true });

  console.log(`HIBP candidates written to ${candidatesPath}`);
  console.log(`First import: ${previousImportAt === null ? 'yes' : 'no'}`);
  console.log(`Candidate total: ${reviewedEntries.length}`);
  console.log(`New or updated: ${changedCount}`);
  console.log(`Existing duplicates: ${duplicates.length}`);
  console.log(`Unverified: ${unverifiedCount}`);
  if (invalidEntryCount > 0) {
    console.warn(`Skipped catalog entries failing required-field checks: ${invalidEntryCount}`);
  }
};

run().catch((error) => {
  console.error('HIBP catalog import failed:', error);
  process.exitCode = 1;
});
