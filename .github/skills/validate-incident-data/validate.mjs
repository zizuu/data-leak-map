import { readFileSync } from 'node:fs';

const incidentUrl = new URL('../../../data/incidents.json', import.meta.url);
const incidents = JSON.parse(readFileSync(incidentUrl, 'utf8'));
const validUnits = new Set(['accounts', 'people', 'records', 'households', 'companies', 'email-addresses']);
const validCertainties = new Set(['confirmed', 'possible', 'maximum', 'reported', 'hibp']);
const validQualifiers = new Set(['at-least']);
const errors = [];
const ids = new Set();

if (!Array.isArray(incidents)) {
  throw new TypeError('data/incidents.json must contain an array.');
}

for (const [index, incident] of incidents.entries()) {
  const label = `Incident ${index + 1} (${incident?.id ?? 'missing id'})`;

  if (!incident || typeof incident !== 'object') {
    errors.push(`${label}: must be an object.`);
    continue;
  }

  if (typeof incident.id !== 'string' || !incident.id.trim()) {
    errors.push(`${label}: id is required.`);
  } else if (ids.has(incident.id)) {
    errors.push(`${label}: duplicate id.`);
  } else {
    ids.add(incident.id);
  }

  for (const field of ['company', 'country', 'city', 'cause', 'causeEn']) {
    if (typeof incident[field] !== 'string' || !incident[field].trim()) {
      errors.push(`${label}: ${field} is required.`);
    }
  }

  if (!Number.isInteger(incident.announcedYear) || incident.announcedYear < 1900) {
    errors.push(`${label}: announcedYear must be a valid year.`);
  }
  if (!Number.isSafeInteger(incident.records) || incident.records <= 0) {
    errors.push(`${label}: records must be a positive safe integer.`);
  }
  if (!validUnits.has(incident.recordsUnit)) {
    errors.push(`${label}: unsupported recordsUnit "${incident.recordsUnit}".`);
  }
  if (!validCertainties.has(incident.recordsCertainty)) {
    errors.push(`${label}: unsupported or missing recordsCertainty.`);
  }
  if (incident.recordsQualifier !== undefined &&
      !validQualifiers.has(incident.recordsQualifier)) {
    errors.push(`${label}: unsupported recordsQualifier "${incident.recordsQualifier}".`);
  }
  for (const field of ['recordsDisplayJa', 'recordsDisplayEn', 'recordsNote', 'recordsNoteEn']) {
    if (incident[field] !== undefined &&
        (typeof incident[field] !== 'string' || !incident[field].trim())) {
      errors.push(`${label}: ${field} must be a non-empty string when provided.`);
    }
  }
  if ((incident.recordsDisplayJa === undefined) !==
      (incident.recordsDisplayEn === undefined)) {
    errors.push(`${label}: recordsDisplayJa and recordsDisplayEn must be provided together.`);
  }
  if ((incident.recordsNote === undefined) !==
      (incident.recordsNoteEn === undefined)) {
    errors.push(`${label}: recordsNote and recordsNoteEn must be provided together.`);
  }
  if (incident.attribution !== undefined &&
      (typeof incident.attribution !== 'string' || !incident.attribution.trim())) {
    errors.push(`${label}: attribution must be a non-empty string when provided.`);
  }
  if (!Array.isArray(incident.dataTypes) || incident.dataTypes.length === 0 ||
      incident.dataTypes.some((type) => typeof type !== 'string' || !type.trim())) {
    errors.push(`${label}: at least one valid data type is required.`);
  }
  if (!Number.isInteger(incident.level) || incident.level < 1 || incident.level > 5) {
    errors.push(`${label}: level must be an integer from 1 to 5.`);
  }
  if (incident.sourceKind !== undefined &&
      !['manual', 'hibp'].includes(incident.sourceKind)) {
    errors.push(`${label}: unsupported sourceKind "${incident.sourceKind}".`);
  }
  if (incident.recordsCertainty === 'hibp' && incident.sourceKind !== 'hibp') {
    errors.push(`${label}: HIBP certainty requires sourceKind "hibp".`);
  }
  if (incident.sourceKind === 'hibp') {
    if (incident.recordsUnit !== 'accounts' || incident.recordsCertainty !== 'hibp') {
      errors.push(`${label}: HIBP incidents must use accounts and hibp certainty.`);
    }
    if (typeof incident.recordsNote !== 'string' ||
        !incident.recordsNote.trim() ||
        typeof incident.recordsNoteEn !== 'string' ||
        !incident.recordsNoteEn.trim()) {
      errors.push(`${label}: HIBP incidents must explain in both languages that PwnCount is an HIBP account count.`);
    }
    if (typeof incident.sourceUrl !== 'string' ||
        !/^https:\/\/haveibeenpwned\.com\/breach\/[^/?#]+$/i.test(incident.sourceUrl)) {
      errors.push(`${label}: HIBP incidents must link to their HIBP breach entry.`);
    }
  }

  const hasLatitude = incident.lat !== null && incident.lat !== undefined;
  const hasLongitude = incident.lng !== null && incident.lng !== undefined;
  if (hasLatitude !== hasLongitude) {
    errors.push(`${label}: latitude and longitude must both be provided or both be null.`);
  } else if (incident.sourceKind === 'hibp' && !hasLatitude) {
    errors.push(`${label}: HIBP incidents must have manually verified headquarters coordinates.`);
  } else if (hasLatitude &&
      (!Number.isFinite(incident.lat) || incident.lat < -90 || incident.lat > 90 ||
       !Number.isFinite(incident.lng) || incident.lng < -180 || incident.lng > 180)) {
    errors.push(`${label}: coordinates are outside valid bounds.`);
  }

  try {
    if (new URL(incident.sourceUrl).protocol !== 'https:') {
      errors.push(`${label}: sourceUrl must use HTTPS.`);
    }
  } catch {
    errors.push(`${label}: sourceUrl must be a valid HTTPS URL.`);
  }
}

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Validated ${incidents.length} incidents; no errors found.`);
}
