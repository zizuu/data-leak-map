import incidentsJson from '../data/incidents.json';
import type { Incident } from './types';

export const incidents: Incident[] = incidentsJson as Incident[];
