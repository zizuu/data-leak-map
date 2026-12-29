export type RecordsUnit =
  | 'accounts'
  | 'people'
  | 'records'
  | 'households'
  | 'companies'
  | 'email-addresses';
export type RecordsCertainty = 'confirmed' | 'possible' | 'maximum' | 'reported' | 'hibp';
export type RecordsQualifier = 'at-least';

export type IncidentLevel = 1 | 2 | 3 | 4 | 5;

export interface Incident {
  id: string;
  company: string;
  country: string;
  city: string;
  lat: number | null;
  lng: number | null;
  announcedYear: number;
  yearLabel?: string;
  records: number;
  recordsUnit: RecordsUnit;
  recordsCertainty: RecordsCertainty;
  recordsQualifier?: RecordsQualifier;
  recordsDisplayJa?: string;
  recordsDisplayEn?: string;
  recordsNote?: string;
  recordsNoteEn?: string;
  dataTypes: string[];
  level: IncidentLevel;
  cause: string;
  causeEn?: string;
  sourceUrl: string;
  sourceKind?: 'manual' | 'hibp';
  attribution?: string;
  domain?: string;
}
