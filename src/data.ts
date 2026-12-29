import incidentsJson from '../data/incidents.json';
import metadataJson from '../data/metadata.json';
import type { Incident } from './types';

const excludedHibpCollection =
  /stealer\s*logs?|combolists?|spam\s*lists?|credential\s*stuffing\s+threat\s+data/i;

const shouldDisplayIncident = (incident: Incident) => {
  if (incident.sourceKind !== 'hibp' && incident.recordsCertainty !== 'hibp') {
    return true;
  }
  const searchableText = [
    incident.id,
    incident.company,
    ...incident.dataTypes,
    incident.recordsNote ?? '',
  ].join(' ');
  return !excludedHibpCollection.test(searchableText);
};

export const incidents: Incident[] = (incidentsJson as Incident[]).filter(
  shouldDisplayIncident,
);
export const dataLastUpdated: string = metadataJson.lastUpdated;
