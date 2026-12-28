import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import {
  Map as MapLibreMap,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { FeatureCollection, Point } from 'geojson';
import { incidents as manualIncidents } from './data';
import type { Incident, IncidentLevel, RecordsCertainty } from './types';
import { translate, type Language, type TranslationKey } from './i18n';

const languageStorageKey = 'leakmap-language';

const readLanguage = (): Language => {
  try {
    return localStorage.getItem(languageStorageKey) === 'en' ? 'en' : 'ja';
  } catch (error) {
    console.warn('Unable to read the saved language preference:', error);
    return 'ja';
  }
};

const language = readLanguage();
const t = (
  key: TranslationKey,
  values?: Record<string, string | number>,
) => translate(language, key, values);

document.documentElement.lang = language;
document.title = t('pageTitle');
document
  .getElementById('map')
  ?.setAttribute('aria-label', t('mapLabel'));
document
  .querySelector<HTMLMetaElement>('meta[name="description"]')
  ?.setAttribute('content', t('pageDescription'));
document
  .querySelector<HTMLMetaElement>('meta[property="og:title"]')
  ?.setAttribute('content', t('pageTitle'));
document
  .querySelector<HTMLMetaElement>('meta[property="og:description"]')
  ?.setAttribute('content', t('pageDescription'));
document
  .querySelector<HTMLMetaElement>('meta[name="twitter:title"]')
  ?.setAttribute('content', t('pageTitle'));
document
  .querySelector<HTMLMetaElement>('meta[name="twitter:description"]')
  ?.setAttribute('content', t('pageDescription'));
document
  .querySelector<HTMLMetaElement>('meta[property="og:locale"]')
  ?.setAttribute('content', language === 'ja' ? 'ja_JP' : 'en_US');

type IncidentProperties = Pick<
  Incident,
  | 'id'
  | 'company'
  | 'country'
  | 'city'
  | 'announcedYear'
  | 'records'
  | 'recordsUnit'
  | 'dataTypes'
  | 'level'
  | 'cause'
  | 'sourceUrl'
> & {
  radius: number;
};

const minRadius = 8;
const maxRadius = 60;
let incidents: Incident[] = [...manualIncidents];
let logRecords: number[] = [];
let minLogRecords = 0;
let maxLogRecords = 0;
let incidentFeatures: FeatureCollection<Point, IncidentProperties>;

const hasCoordinates = (
  incident: Incident,
): incident is Incident & { lat: number; lng: number } =>
  typeof incident.lat === 'number' &&
  Number.isFinite(incident.lat) &&
  typeof incident.lng === 'number' &&
  Number.isFinite(incident.lng);

const buildIncidentFeatures = (
  incidentList: Incident[],
): FeatureCollection<Point, IncidentProperties> => {
  const located = incidentList.filter(hasCoordinates);
  const locatedLogs = located.map((incident) =>
    Math.log10(Math.max(incident.records, 1)),
  );
  const min = Math.min(...locatedLogs);
  const max = Math.max(...locatedLogs);

  return {
    type: 'FeatureCollection',
    features: located.map((incident, index) => {
      const range = max - min;
      const normalized = range === 0 ? 0 : (locatedLogs[index] - min) / range;

      return {
        type: 'Feature',
        id: incident.id,
        geometry: {
          type: 'Point',
          coordinates: [incident.lng, incident.lat],
        },
        properties: {
          id: incident.id,
          company: incident.company,
          country: incident.country,
          city: incident.city,
          announcedYear: incident.announcedYear,
          records: incident.records,
          recordsUnit: incident.recordsUnit,
          dataTypes: incident.dataTypes,
          level: incident.level,
          cause: incident.cause,
          sourceUrl: incident.sourceUrl,
          radius: minRadius + normalized * (maxRadius - minRadius),
        },
      };
    }),
  };
};

const refreshDerivedIncidentData = () => {
  logRecords = incidents.map((incident) =>
    Math.log10(Math.max(incident.records, 1)),
  );
  const locatedLogs = incidents
    .filter(hasCoordinates)
    .map((incident) => Math.log10(Math.max(incident.records, 1)));
  minLogRecords = Math.min(...locatedLogs);
  maxLogRecords = Math.max(...locatedLogs);
  incidentFeatures = buildIncidentFeatures(incidents);
};

refreshDerivedIncidentData();

const levelColor: ExpressionSpecification = [
  'match',
  ['get', 'level'],
  1,
  '#3b82f6',
  2,
  '#22d3ee',
  3,
  '#facc15',
  4,
  '#ef4444',
  5,
  '#a855f7',
  '#a855f7',
];

const particleColors: Record<IncidentLevel, string> = {
  1: '#3b82f6',
  2: '#22d3ee',
  3: '#facc15',
  4: '#ef4444',
  5: '#a855f7',
};
const levelSpeeds: Record<IncidentLevel, number> = {
  1: 28,
  2: 44,
  3: 62,
  4: 82,
  5: 105,
};
const levelDistances: Record<IncidentLevel, number> = {
  1: 65,
  2: 95,
  3: 130,
  4: 170,
  5: 220,
};
const maxParticles = 1800;

interface Particle {
  incidentIndex: number;
  angle: number;
  age: number;
  lifetime: number;
  speed: number;
  level: IncidentLevel;
}

setWorkerUrl(maplibreWorkerUrl);

const map = new MapLibreMap({
  container: 'map',
  style: 'https://tiles.openfreemap.org/styles/positron',
  center: [0, 20],
  zoom: 1.3,
  minZoom: 0.6,
  attributionControl: { compact: true },
  dragRotate: true,
  scrollZoom: true,
  touchZoomRotate: true,
});

const levelNames: Record<IncidentLevel, string> = {
  1: t('levelName1'),
  2: t('levelName2'),
  3: t('levelName3'),
  4: t('levelName4'),
  5: t('levelName5'),
};

const dataTypeLabels: Record<string, string> = {
  name: t('dataName'),
  email: t('dataEmail'),
  phone: t('dataPhone'),
  dob: t('dataDob'),
  address: t('dataAddress'),
  password: t('dataPassword'),
  'password-plain': t('dataPasswordPlain'),
  'password-hash': t('dataPasswordHash'),
  'credit-card': t('dataCreditCard'),
  'government-id': t('dataGovernmentId'),
  'my-number': t('dataMyNumber'),
  'passport-number': t('dataPassport'),
  'health-record': t('dataHealthRecord'),
  'bank-details': t('dataBankDetails'),
  'financial-record': t('dataFinancialRecord'),
  ssn: t('dataSsn'),
  cpf: t('dataCpf'),
  'phone-sim-id': t('dataPhoneSimId'),
  'usim-authentication-key': t('dataUsimKey'),
  username: t('dataUsername'),
  'auth-token': t('dataAuthToken'),
  'security-answers': t('dataSecurityAnswers'),
  'password-hint': t('dataPasswordHint'),
  'vehicle-location': t('dataVehicleLocation'),
  'vehicle-identifiers': t('dataVehicleIdentifiers'),
  'order-history': t('dataOrderHistory'),
  'purchase-history': t('dataPurchaseHistory'),
  'customer-support-history': t('dataCustomerSupportHistory'),
  'contract-information': t('dataContractInformation'),
  'benefit-category': t('dataBenefitCategory'),
  'employment-record': t('dataEmploymentRecord'),
  'membership-number': t('dataMembershipNumber'),
  'company-info': t('dataCompanyInfo'),
  age: t('dataAge'),
  gender: t('dataGender'),
  'email-preferences': t('dataEmailPreferences'),
};

const riskAdviceRules = [
  {
    types: ['email', 'phone'],
    level: 1,
    title: t('riskContactTitle'),
    risk: t('riskContact'),
    defense: t('defenseContact'),
  },
  {
    types: ['name', 'address', 'dob'],
    level: 2,
    title: t('riskIdentityTitle'),
    risk: t('riskIdentity'),
    defense: t('defenseIdentity'),
  },
  {
    types: [
      'password',
      'password-plain',
      'password-hash',
      'username',
      'auth-token',
      'security-answers',
      'password-hint',
    ],
    level: 3,
    title: t('riskCredentialsTitle'),
    risk: t('riskCredentials'),
    defense: t('defenseCredentials'),
  },
  {
    types: ['credit-card'],
    level: 4,
    title: t('riskCardTitle'),
    risk: t('riskCard'),
    defense: t('defenseCard'),
  },
  {
    types: ['government-id', 'my-number', 'passport-number', 'ssn', 'cpf'],
    level: 5,
    title: t('riskIdTitle'),
    risk: t('riskId'),
    defense: t('defenseId'),
  },
  {
    types: ['bank-details', 'financial-record'],
    level: 5,
    title: t('riskBankTitle'),
    risk: t('riskBank'),
    defense: t('defenseBank'),
  },
  {
    types: ['health-record'],
    level: 5,
    title: t('riskHealthTitle'),
    risk: t('riskHealth'),
    defense: t('defenseHealth'),
  },
  {
    types: ['phone-sim-id', 'usim-authentication-key'],
    level: 4,
    title: t('riskSimTitle'),
    risk: t('riskSim'),
    defense: t('defenseSim'),
  },
] as const;

interface HibpBreach {
  Name: string;
  Title: string;
  BreachDate: string;
  AddedDate: string;
  PwnCount: number;
  DataClasses: string[];
  IsVerified: boolean;
  IsFabricated: boolean;
  IsRetired: boolean;
  IsSpamList: boolean;
}

interface HibpCache {
  fetchedAt: number;
  incidents: Incident[];
}

const hibpDataTypeMap: Record<string, string> = {
  'email addresses': 'email',
  'phone numbers': 'phone',
  'partial phone numbers': 'phone',
  names: 'name',
  'display names': 'name',
  'physical addresses': 'address',
  'geographic locations': 'address',
  'dates of birth': 'dob',
  passwords: 'password',
  'historical passwords': 'password',
  usernames: 'username',
  'auth tokens': 'auth-token',
  'security questions and answers': 'security-answers',
  'password hints': 'password-hint',
  'credit cards': 'credit-card',
  'credit card cvv': 'credit-card',
  'partial credit card data': 'credit-card',
  'bank card numbers': 'credit-card',
  'government issued ids': 'government-id',
  'partial government issued ids': 'government-id',
  "driver's licenses": 'government-id',
  'passport numbers': 'passport-number',
  'social security numbers': 'ssn',
  'bank account numbers': 'bank-details',
  'account balances': 'financial-record',
  'financial investments': 'financial-record',
  'financial transactions': 'financial-record',
  'medical records': 'health-record',
  'personal health data': 'health-record',
  'health insurance information': 'health-record',
};

const hibpCacheKey = 'leakmap-hibp-curated-v1';
const hibpCacheTtl = 24 * 60 * 60 * 1000;
const hibpSampleLimit = 12;

const isHibpBreach = (value: unknown): value is HibpBreach => {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.Name === 'string' &&
    typeof record.Title === 'string' &&
    typeof record.BreachDate === 'string' &&
    typeof record.AddedDate === 'string' &&
    typeof record.PwnCount === 'number' &&
    Number.isFinite(record.PwnCount) &&
    Array.isArray(record.DataClasses) &&
    record.DataClasses.every((item) => typeof item === 'string') &&
    typeof record.IsVerified === 'boolean' &&
    typeof record.IsFabricated === 'boolean' &&
    typeof record.IsRetired === 'boolean' &&
    typeof record.IsSpamList === 'boolean'
  );
};

const parseHibpEntries = (value: unknown): HibpBreach[] => {
  if (!Array.isArray(value)) {
    throw new Error('HIBP catalog response must be an array.');
  }
  return value.filter(isHibpBreach);
};

const readHibpCache = (): HibpCache | null => {
  try {
    const raw = localStorage.getItem(hibpCacheKey);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error('HIBP cache has an invalid shape.');
    }
    const cache = parsed as Record<string, unknown>;
    if (
      typeof cache.fetchedAt !== 'number' ||
      !Number.isFinite(cache.fetchedAt) ||
      !Array.isArray(cache.incidents) ||
      cache.incidents.length > hibpSampleLimit ||
      !cache.incidents.every(isCachedHibpIncident)
    ) {
      throw new Error('HIBP cache has invalid fields.');
    }
    return {
      fetchedAt: cache.fetchedAt,
      incidents: cache.incidents,
    };
  } catch (error) {
    console.warn('Unable to read the cached HIBP catalog:', error);
    return null;
  }
};

const isCachedHibpIncident = (value: unknown): value is Incident => {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    record.sourceKind === 'hibp' &&
    typeof record.id === 'string' &&
    record.id.startsWith('hibp-') &&
    typeof record.company === 'string' &&
    typeof record.country === 'string' &&
    typeof record.city === 'string' &&
    record.lat === null &&
    record.lng === null &&
    typeof record.announcedYear === 'number' &&
    Number.isInteger(record.announcedYear) &&
    typeof record.records === 'number' &&
    Number.isFinite(record.records) &&
    record.recordsUnit === 'accounts' &&
    Array.isArray(record.dataTypes) &&
    record.dataTypes.every((type) => typeof type === 'string') &&
    [1, 2, 3, 4, 5].includes(record.level as number) &&
    typeof record.cause === 'string' &&
    typeof record.sourceUrl === 'string' &&
    record.sourceUrl.startsWith('https://haveibeenpwned.com/breach/')
  );
};

const writeHibpCache = (cache: HibpCache) => {
  try {
    localStorage.setItem(hibpCacheKey, JSON.stringify(cache));
  } catch (error) {
    console.warn('Unable to cache the HIBP catalog:', error);
  }
};

const normalizeCatalogKey = (value: string) =>
  value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');

const getHibpDataTypes = (record: HibpBreach) =>
  [...new Set(
    record.DataClasses.map((dataClass) => hibpDataTypeMap[dataClass.trim().toLowerCase()])
      .filter((dataType): dataType is string => Boolean(dataType)),
  )];

const toHibpIncidents = (entries: HibpBreach[]): Incident[] => {
  const existingKeys = new Set(
    manualIncidents.flatMap((incident) => [
      normalizeCatalogKey(incident.company),
      normalizeCatalogKey(incident.id),
    ]),
  );
  const selectedKeys = new Set<string>();

  return entries
    .filter(
      (entry) =>
        entry.IsVerified &&
        !entry.IsFabricated &&
        !entry.IsRetired &&
        !entry.IsSpamList &&
        entry.PwnCount >= 100_000,
    )
    .sort((a, b) => b.PwnCount - a.PwnCount)
    .flatMap((entry): Incident[] => {
      const key = normalizeCatalogKey(entry.Name);
      const titleKey = normalizeCatalogKey(entry.Title);
      const keys = [key, titleKey].filter(Boolean);
      const slug = entry.Name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const dataTypes = getHibpDataTypes(entry);
      const year = Number(entry.BreachDate.slice(0, 4));
      if (
        !key ||
        !slug ||
        !/^\d{4}-\d{2}-\d{2}$/.test(entry.BreachDate) ||
        keys.some((candidate) => existingKeys.has(candidate) || selectedKeys.has(candidate)) ||
        dataTypes.length === 0 ||
        !Number.isInteger(year)
      ) {
        return [];
      }

      keys.forEach((candidate) => selectedKeys.add(candidate));
      const matchingLevels = riskAdviceRules
        .filter((rule) => rule.types.some((type) => dataTypes.includes(type)))
        .map((rule) => rule.level);
      const level = Math.max(1, ...matchingLevels) as IncidentLevel;
      return [
        {
          id: `hibp-${slug}`,
          company: entry.Title || entry.Name,
          country: t('countryUnknown'),
          city: t('locationUnknownCity'),
          lat: null,
          lng: null,
          announcedYear: year,
          yearLabel: t('incidentYearLabel'),
          records: entry.PwnCount,
          recordsUnit: 'accounts',
          recordsCertainty: 'hibp',
          dataTypes,
          level,
          cause: translate('ja', 'hibpCause'),
          causeEn: translate('en', 'hibpCause'),
          sourceUrl: `https://haveibeenpwned.com/breach/${encodeURIComponent(entry.Name)}`,
          sourceKind: 'hibp',
        },
      ];
    })
    .slice(0, hibpSampleLimit);
};

const comparisonPatterns = [
  {
    name: t('patternName0'),
    combination: t('patternCombination0'),
    level: 1,
    color: '#3b82f6',
    speed: t('patternSpeed0'),
    duration: 5.2,
    reach: 0.38,
    score: 18,
    outcomes: [t('patternOutcome00'), t('patternOutcome01')],
  },
  {
    name: t('patternName1'),
    combination: t('patternCombination1'),
    level: 2,
    color: '#22d3ee',
    speed: t('patternSpeed1'),
    duration: 4.2,
    reach: 0.56,
    score: 42,
    outcomes: [t('patternOutcome10'), t('patternOutcome11')],
  },
  {
    name: t('patternName2'),
    combination: t('patternCombination2'),
    level: 3,
    color: '#facc15',
    speed: t('patternSpeed2'),
    duration: 3.1,
    reach: 0.78,
    score: 71,
    outcomes: [t('patternOutcome20'), t('patternOutcome21')],
  },
  {
    name: t('patternName3'),
    combination: t('patternCombination3'),
    level: 4,
    color: '#ef4444',
    speed: t('patternSpeed3'),
    duration: 2.2,
    reach: 1,
    score: 94,
    outcomes: [t('patternOutcome30'), t('patternOutcome31')],
  },
] as const;

const countryNames: Record<string, string> = {
  US: t('countryUS'),
  BR: t('countryBR'),
  ID: t('countryID'),
  JP: t('countryJP'),
  KR: t('countryKR'),
  AU: t('countryAU'),
  GB: t('countryGB'),
  CA: t('countryCA'),
  CO: t('countryCO'),
  FR: t('countryFR'),
  NL: t('countryNL'),
  SE: t('countrySE'),
  KE: t('countryKE'),
  NZ: t('countryNZ'),
  SG: t('countrySG'),
  TW: t('countryTW'),
  HK: t('countryHK'),
};

const recordsUnitLabels: Record<Incident['recordsUnit'], string> = {
  accounts: t('unitAccounts'),
  people: t('unitPeople'),
  records: t('unitRecords'),
  households: t('unitHouseholds'),
  companies: t('unitCompanies'),
  'email-addresses': t('unitEmailAddresses'),
};

const recordsCertaintyLabels: Record<RecordsCertainty, string> = {
  confirmed: t('certaintyConfirmed'),
  possible: t('certaintyPossible'),
  maximum: t('certaintyMaximum'),
  reported: t('certaintyReported'),
  hibp: t('certaintyHibp'),
};

const formatRecords = (incident: Incident) => {
  const display =
    language === 'en' ? incident.recordsDisplayEn : incident.recordsDisplayJa;
  if (display) {
    return `${display}${language === 'ja' ? '' : ' '}${recordsUnitLabels[incident.recordsUnit]}`;
  }

  const value = incident.records;
  if (language === 'en') {
    const qualifier = incident.recordsQualifier === 'at-least' ? t('atLeast') : '';
    return `${qualifier}${value.toLocaleString('en-US')} ${recordsUnitLabels[incident.recordsUnit]}`;
  }
  const formatted =
    value >= 100_000_000
      ? `約${Math.floor(value / 100_000_000).toLocaleString('ja-JP')}億${
          Math.floor((value % 100_000_000) / 10_000) > 0
            ? `${Math.floor((value % 100_000_000) / 10_000).toLocaleString('ja-JP')}万`
            : ''
        }`
      : value >= 10_000
        ? `約${(value / 10_000).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}万`
        : value >= 1_000
          ? `約${(value / 1_000).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}千`
          : `約${value.toLocaleString('ja-JP')}`;
  if (incident.recordsQualifier === 'at-least') {
    return `${formatted.replace(/^約/, '')}${recordsUnitLabels[incident.recordsUnit]}以上`;
  }
  return `${formatted}${recordsUnitLabels[incident.recordsUnit]}`;
};

const formatRecordsCertainty = (incident: Incident) =>
  recordsCertaintyLabels[incident.recordsCertainty];

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });

const panel = document.createElement('aside');
panel.className = 'incident-panel';
panel.innerHTML = `
  <header class="panel-header">
    <div>
      <p class="panel-eyebrow">${t('panelEyebrow')}</p>
      <h1>${t('panelHeading')}</h1>
    </div>
    <button class="panel-close" type="button" aria-label="${t('closeList')}">×</button>
  </header>
  <div class="panel-controls">
    <label>
      <span>${t('sortBy')}</span>
      <select id="incident-sort">
        <option value="records">${t('sortRecords')}</option>
        <option value="year">${t('sortYear')}</option>
      </select>
    </label>
  </div>
  <fieldset class="level-filter">
    <legend>${t('filterLevel')}</legend>
    <div id="level-checkboxes"></div>
  </fieldset>
  <div class="incident-count" id="incident-count" aria-live="polite"></div>
  <div class="catalog-status" id="catalog-status" aria-live="polite">${t('catalogLoading')}</div>
  <div class="incident-list" id="incident-list"></div>
  <footer class="panel-footer">
    <div class="dataset-note">
      <span>${t('dataLastUpdated')}</span>
      <span>${t('collectionCriteria')}</span>
    </div>
    ${t('hibpFooter')} <a href="https://haveibeenpwned.com/" target="_blank" rel="noopener noreferrer">Have I Been Pwned</a>
    ・ <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>
  </footer>
`;
document.body.appendChild(panel);

const panelToggle = document.createElement('button');
panelToggle.className = 'panel-toggle';
panelToggle.type = 'button';
panelToggle.setAttribute('aria-label', t('openList'));
panelToggle.innerHTML = `<span class="toggle-icon">☰</span><span>${t('incidentList')}</span>`;
document.body.appendChild(panelToggle);

const detailCard = document.createElement('article');
detailCard.className = 'incident-detail';
detailCard.setAttribute('aria-live', 'polite');
document.body.appendChild(detailCard);

const spreadModal = document.createElement('div');
spreadModal.className = 'spread-modal';
spreadModal.setAttribute('role', 'dialog');
spreadModal.setAttribute('aria-modal', 'true');
spreadModal.setAttribute('aria-labelledby', 'spread-title');
spreadModal.innerHTML = `
  <div class="spread-backdrop"></div>
  <article class="spread-dialog">
    <button class="spread-close" type="button" aria-label="${t('spreadClose')}">×</button>
    <p class="about-eyebrow">${t('spreadEyebrow')}</p>
    <h2 id="spread-title">${t('spreadTitle')}</h2>
    <p class="spread-context"></p>
    <p class="spread-disclaimer">${t('spreadDisclaimer')}</p>
    <section class="timeline-control" aria-label="${t('timelineAria')}">
      <div class="timeline-heading">
        <div>
          <h3>${t('timelineHeading')}</h3>
          <p class="timeline-label">${t('stage0Label')}</p>
        </div>
        <button class="timeline-play" type="button">${t('timelineAuto')}</button>
      </div>
      <input class="timeline-slider" type="range" min="0" max="3" step="1" value="0" aria-label="${t('timelineSlider')}">
      <div class="timeline-marks" aria-hidden="true">
        <span>${t('timeMark0')}</span><span>${t('timeMark1')}</span><span>${t('timeMark2')}</span><span>${t('timeMark3')}</span>
      </div>
      <p class="timeline-description"></p>
      <div class="reach-meter" aria-label="${t('reachAria')}">
        <span class="reach-meter-label">${t('reachLabel')}</span>
        <span class="reach-meter-track"><i></i></span>
      </div>
    </section>
    <ol class="flow-steps">
      <li class="flow-step" data-flow-step="0">
        <span class="node-indicator"></span>
        <div><strong>${t('flow0Title')}</strong><p>${t('flow0Text')}</p></div>
      </li>
      <li class="flow-step" data-flow-step="1">
        <span class="node-indicator"></span>
        <div><strong>${t('flow1Title')}</strong><p>${t('flow1Text')}</p></div>
      </li>
      <li class="flow-step" data-flow-step="2">
        <span class="node-indicator"></span>
        <div><strong>${t('flow2Title')}</strong><p>${t('flow2Text')}</p></div>
      </li>
      <li class="flow-step" data-flow-step="3">
        <span class="node-indicator"></span>
        <div><strong>${t('flow3Title')}</strong><p>${t('flow3Text')}</p></div>
      </li>
      <li class="flow-step" data-flow-step="4">
        <span class="node-indicator"></span>
        <div><strong>${t('flow4Title')}</strong><p>${t('flow4Text')}</p></div>
      </li>
    </ol>
    <p class="flow-status" aria-live="polite">${t('flowReady')}</p>
    <div class="flow-controls">
      <button class="flow-play" type="button">${t('play')}</button>
      <button class="flow-stop" type="button">${t('stop')}</button>
      <button class="flow-reset" type="button">${t('reset')}</button>
    </div>
  </article>
`;
document.body.appendChild(spreadModal);

const comparisonModal = document.createElement('div');
comparisonModal.className = 'comparison-modal';
comparisonModal.setAttribute('role', 'dialog');
comparisonModal.setAttribute('aria-modal', 'true');
comparisonModal.setAttribute('aria-labelledby', 'comparison-title');
comparisonModal.innerHTML = `
  <div class="comparison-backdrop"></div>
  <article class="comparison-dialog">
    <button class="comparison-close" type="button" aria-label="${t('comparisonClose')}">×</button>
    <p class="about-eyebrow">${t('comparisonEyebrow')}</p>
    <h2 id="comparison-title">${t('comparisonTitle')}</h2>
    <p class="comparison-intro">${t('comparisonIntro')}</p>
    <div class="comparison-patterns" role="group" aria-label="${t('combinationGroup')}">
      <button type="button" data-pattern="0" aria-pressed="true">${t('patternName0')}</button>
      <button type="button" data-pattern="1" aria-pressed="false">${t('patternName1')}</button>
      <button type="button" data-pattern="2" aria-pressed="false">${t('patternName2')}</button>
      <button type="button" data-pattern="3" aria-pressed="false">${t('patternName3')}</button>
    </div>
    <div class="comparison-main">
      <section class="comparison-visual">
        <h3>${t('comparisonVisual')}</h3>
        <p class="comparison-combination"></p>
        <div class="comparison-particle-field" aria-label="${t('particleAria')}">
          <div class="comparison-particle-cloud" aria-hidden="true">
            <i class="comparison-range"></i>
            <i class="comparison-origin"></i>
            <i class="comparison-particle" style="--dx: 78px; --dy: -36px; --delay: -0.5s"></i>
            <i class="comparison-particle" style="--dx: 92px; --dy: 20px; --delay: -1.7s"></i>
            <i class="comparison-particle" style="--dx: -70px; --dy: -52px; --delay: -2.6s"></i>
            <i class="comparison-particle" style="--dx: -100px; --dy: 12px; --delay: -3.4s"></i>
            <i class="comparison-particle" style="--dx: 42px; --dy: 64px; --delay: -4.1s"></i>
            <i class="comparison-particle" style="--dx: -35px; --dy: 60px; --delay: -1.1s"></i>
          </div>
        </div>
        <div class="comparison-metrics">
          <span class="comparison-level"></span>
          <span class="comparison-speed"></span>
          <span class="comparison-reach"></span>
        </div>
      </section>
      <section class="comparison-impact">
        <h3>${t('scoreTitle')} <span>${t('scoreRelative')}</span></h3>
        <div class="comparison-score-line">
          <strong class="comparison-score"></strong><span>/100</span>
        </div>
        <div class="comparison-score-track" role="progressbar" aria-label="${t('scoreProgress')}" aria-valuemin="0" aria-valuemax="100">
          <i></i>
        </div>
        <h4>${t('possibleMisuse')}</h4>
        <ul class="comparison-outcomes"></ul>
      </section>
    </div>
    <p class="my-number-note"><strong>${t('myNumberTitle')}</strong> ${t('myNumberComparison')}</p>
  </article>
`;
document.body.appendChild(comparisonModal);

const legend = document.createElement('aside');
legend.className = 'map-legend';
legend.setAttribute('aria-label', t('legendAria'));
legend.innerHTML = `
  <div class="legend-heading">
    <h2>${t('legendTitle')}</h2>
    <div class="legend-actions">
      <button class="language-toggle" type="button" aria-label="${language === 'ja' ? t('switchToEnglish') : t('switchToJapanese')}">${language === 'ja' ? 'English' : '日本語'}</button>
      <button class="about-open" type="button" aria-label="${t('aboutOpen')}">${t('aboutOpen')}</button>
    </div>
  </div>
  <div class="legend-scale">
    <span class="scale-circles" aria-hidden="true"><i></i><i></i></span>
    <span><strong>${t('sizeTitle')}</strong> ${t('sizeDescription')}</span>
  </div>
  <p class="legend-marker-note">${t('markerLegend')}</p>
  <div class="level-legend">
    <div><span class="legend-dot level-1"></span><strong>Lv1</strong><span>${t('level1Type')}</span><small>${t('level1Risk')}</small></div>
    <div><span class="legend-dot level-2"></span><strong>Lv2</strong><span>${t('level2Type')}</span><small>${t('level2Risk')}</small></div>
    <div><span class="legend-dot level-3"></span><strong>Lv3</strong><span>${t('level3Type')}</span><small>${t('level3Risk')}</small></div>
    <div><span class="legend-dot level-4"></span><strong>Lv4</strong><span>${t('level4Type')}</span><small>${t('level4Risk')}</small></div>
    <div><span class="legend-dot level-5"></span><strong>Lv5</strong><span>${t('level5Type')}</span><small>${t('level5Risk')}</small></div>
  </div>
  <button class="comparison-open" type="button">${t('comparisonOpen')}</button>
`;
document.body.appendChild(legend);

const aboutModal = document.createElement('div');
aboutModal.className = 'about-modal';
aboutModal.setAttribute('role', 'dialog');
aboutModal.setAttribute('aria-modal', 'true');
aboutModal.setAttribute('aria-labelledby', 'about-title');
aboutModal.innerHTML = `
  <div class="about-backdrop"></div>
  <article class="about-dialog">
    <button class="about-close" type="button" aria-label="${t('aboutClose')}">×</button>
    <p class="about-eyebrow">${t('aboutEyebrow')}</p>
    <h2 id="about-title">${t('aboutTitle')}</h2>
    <section>
      <h3>${t('aboutPurposeHeading')}</h3>
      <p>${t('aboutPurpose')}</p>
    </section>
    <section>
      <h3>${t('aboutDataHeading')}</h3>
      <p>${t('aboutData')}</p>
      <p class="about-data-note">${t('dataLastUpdated')} · ${t('collectionCriteria')}</p>
    </section>
    <section>
      <h3>${t('hibpHeading')}</h3>
      <p>
        <a href="https://haveibeenpwned.com/" target="_blank" rel="noopener noreferrer">Have I Been Pwned</a>
        ${t('hibpAbout1')}
        ${t('hibpAbout2')}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>
        ${t('hibpAbout3')}
      </p>
    </section>
    <section>
      <h3>${t('unitsHeading')}</h3>
      <p>${t('unitsAbout')}</p>
    </section>
    <section>
      <h3>${t('sourcesHeading')}</h3>
      <p>
        ${t('mapSourceLabel')}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>${t('mapContributors')} /
        <a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a>${t('sourcesAbout')}
      </p>
    </section>
    <p class="about-note">${t('myNumberAbout')}</p>
  </article>
`;
document.body.appendChild(aboutModal);

let sortMode: 'records' | 'year' = 'records';
const activeLevels = new Set<IncidentLevel>([1, 2, 3, 4, 5]);

const levelCheckboxes = panel.querySelector('#level-checkboxes') as HTMLDivElement;
(Object.keys(levelNames) as unknown as IncidentLevel[]).forEach((rawLevel) => {
  const level = Number(rawLevel) as IncidentLevel;
  const label = document.createElement('label');
  label.className = 'level-check';
  label.innerHTML = `
    <input type="checkbox" value="${level}" checked>
    <span class="level-dot level-${level}"></span>
    <span>Lv${level}</span>
  `;
  levelCheckboxes.appendChild(label);
});

const getFilteredIncidents = () =>
  incidents
    .filter((incident) => activeLevels.has(incident.level))
    .sort((a, b) =>
      sortMode === 'records'
        ? b.records - a.records
        : b.announcedYear - a.announcedYear,
    );

const listElement = panel.querySelector('#incident-list') as HTMLDivElement;
const catalogStatusElement = panel.querySelector('#catalog-status') as HTMLDivElement;

let spreadIncident: Incident | undefined;
let currentFlowStep = -1;
let lastFlowStep = 5;
let flowTimer: number | undefined;
let timelineStage = 0;
let timelineTimer: number | undefined;

const timelineStages = [
  {
    label: t('stage0Label'),
    description: t('stage0Description'),
    reach: 0.2,
  },
  {
    label: t('timeMark1'),
    description: t('stage1Description'),
    reach: 0.4,
  },
  {
    label: t('timeMark2'),
    description: t('stage2Description'),
    reach: 0.7,
  },
  {
    label: t('timeMark3'),
    description: t('stage3Description'),
    reach: 1,
  },
] as const;

const stopSpread = () => {
  if (flowTimer !== undefined) {
    window.clearInterval(flowTimer);
    flowTimer = undefined;
  }
};

const stopTimelinePlayback = () => {
  if (timelineTimer !== undefined) {
    window.clearInterval(timelineTimer);
    timelineTimer = undefined;
  }
  const button = spreadModal.querySelector<HTMLButtonElement>('.timeline-play');
  if (button) button.textContent = t('timelineAuto');
};

const setTimelineStage = (stage: number) => {
  timelineStage = Math.max(0, Math.min(stage, timelineStages.length - 1));
  const selectedStage = timelineStages[timelineStage];
  const slider = spreadModal.querySelector<HTMLInputElement>('.timeline-slider');
  if (slider) slider.value = String(timelineStage);
  spreadModal.querySelector('.timeline-label')!.textContent = selectedStage.label;
  spreadModal.querySelector('.timeline-description')!.textContent =
    selectedStage.description;
  const reachMeter = spreadModal.querySelector<HTMLElement>('.reach-meter');
  if (reachMeter) {
    reachMeter.style.setProperty('--reach', `${Math.round(selectedStage.reach * 100)}%`);
    reachMeter.setAttribute(
      'aria-label',
      t('timelineReachAria', {
        percent: Math.round(selectedStage.reach * 100),
      }),
    );
  }

  if (spreadIncident) {
    const incidentIndex = incidents.findIndex((incident) => incident.id === spreadIncident?.id);
    if (incidentIndex !== -1) {
      emissionProgress[incidentIndex] = 0;
      for (let index = particles.length - 1; index >= 0; index -= 1) {
        if (particles[index].incidentIndex === incidentIndex) particles.splice(index, 1);
      }
    }
  }
};

const startTimelinePlayback = () => {
  if (timelineTimer !== undefined) {
    stopTimelinePlayback();
    return;
  }
  if (timelineStage >= timelineStages.length - 1) setTimelineStage(0);
  const button = spreadModal.querySelector<HTMLButtonElement>('.timeline-play');
  if (button) button.textContent = t('timelineStop');
  timelineTimer = window.setInterval(() => {
    if (timelineStage >= timelineStages.length - 1) {
      stopTimelinePlayback();
      return;
    }
    setTimelineStage(timelineStage + 1);
    if (timelineStage >= timelineStages.length - 1) stopTimelinePlayback();
  }, 2200);
};

spreadModal.querySelector('.timeline-slider')?.addEventListener('input', (event) => {
  stopTimelinePlayback();
  setTimelineStage(Number((event.target as HTMLInputElement).value));
});
spreadModal.querySelector('.timeline-play')?.addEventListener('click', startTimelinePlayback);

const updateSpreadProgress = () => {
  const steps = spreadModal.querySelectorAll<HTMLElement>('.flow-step');
  steps.forEach((step, index) => {
    step.classList.toggle('is-current', index === currentFlowStep);
    step.classList.toggle('is-complete', index < currentFlowStep);
    step.classList.toggle('is-unavailable', index >= lastFlowStep);
    if (index === currentFlowStep) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  });
};

const advanceSpread = () => {
  currentFlowStep += 1;
  updateSpreadProgress();
  if (currentFlowStep < lastFlowStep - 1) return;

  stopSpread();
  const status = spreadModal.querySelector('.flow-status');
  if (spreadIncident?.level === 1) {
    status!.textContent = t('flowLevel1End');
  } else if (spreadIncident?.level === 2) {
    status!.textContent = t('flowLevel2End');
  } else {
    status!.textContent = t('flowEnd');
  }
};

const playSpread = () => {
  if (!spreadIncident || flowTimer !== undefined) return;
  if (currentFlowStep >= lastFlowStep - 1) {
    currentFlowStep = -1;
    updateSpreadProgress();
  }
  spreadModal.querySelector('.flow-status')!.textContent = t('flowPlaying');
  advanceSpread();
  if (currentFlowStep < lastFlowStep - 1) {
    flowTimer = window.setInterval(advanceSpread, 1800);
  }
};

const resetSpread = () => {
  stopSpread();
  currentFlowStep = -1;
  updateSpreadProgress();
  spreadModal.querySelector('.flow-status')!.textContent = t('flowReadyText');
};

const closeSpread = () => {
  stopSpread();
  stopTimelinePlayback();
  spreadModal.classList.remove('is-open');
};

const openSpread = (incident: Incident) => {
  spreadIncident = incident;
  lastFlowStep = incident.level === 1 ? 2 : incident.level === 2 ? 4 : 5;
  const context = spreadModal.querySelector('.spread-context')!;
  context.innerHTML = `<strong>${escapeHtml(incident.company)}</strong> · ${t('spreadContext', { level: incident.level })}`;
  setTimelineStage(0);
  resetSpread();
  spreadModal.classList.add('is-open');
  spreadModal.querySelector<HTMLButtonElement>('.flow-play')?.focus();
  playSpread();
};

spreadModal.querySelector('.spread-close')?.addEventListener('click', closeSpread);
spreadModal.querySelector('.spread-backdrop')?.addEventListener('click', closeSpread);
spreadModal.querySelector('.flow-play')?.addEventListener('click', playSpread);
spreadModal.querySelector('.flow-stop')?.addEventListener('click', () => {
  stopSpread();
  spreadModal.querySelector('.flow-status')!.textContent =
    currentFlowStep < 0
      ? t('flowStoppedStart')
      : t('flowStoppedStep', {
          step: currentFlowStep + 1,
          total: lastFlowStep,
        });
});
spreadModal.querySelector('.flow-reset')?.addEventListener('click', resetSpread);

const closeDetail = () => {
  closeSpread();
  detailCard.classList.remove('is-open');
  detailCard.replaceChildren();
};

const openDetail = (incident: Incident) => {
  const locationLabel = hasCoordinates(incident)
    ? `${countryNames[incident.country] ?? incident.country} / ${incident.city}`
    : t('locationUnknown');
  const causeText =
    incident.sourceKind === 'hibp'
      ? t('hibpCause')
      : language === 'en'
        ? incident.causeEn ?? incident.cause
        : incident.cause;
  const recordsNote =
    language === 'en' ? incident.recordsNoteEn : incident.recordsNote;
  const riskAdvice = riskAdviceRules
    .map((rule) => {
      const matchedTypes = rule.types.filter((type) => incident.dataTypes.includes(type));
      if (matchedTypes.length === 0) return '';
      return `
        <article class="risk-advice">
          <div class="risk-advice-heading">
            <span class="risk-advice-level"><i class="level-dot level-${rule.level}"></i>Lv${rule.level}</span>
            <strong>${rule.title}</strong>
          </div>
          <p class="risk-data-types">${t('relevantData', { types: escapeHtml(matchedTypes.map((type) => dataTypeLabels[type] ?? type).join(language === 'ja' ? '・' : ', ')) })}</p>
          <p><b>${t('riskLabel')}</b> ${rule.risk}</p>
          <p><b>${t('defenseLabel')}</b> ${rule.defense}</p>
        </article>
      `;
    })
    .join('');

  detailCard.innerHTML = `
    <button class="detail-close" type="button" aria-label="${t('aboutClose')}">×</button>
    <p class="detail-country">${escapeHtml(locationLabel)}</p>
    <h2>${escapeHtml(incident.company)}</h2>
    <div class="detail-meta">
      <div><span>${escapeHtml(incident.yearLabel ? t('incidentYearLabel') : t('incidentYear'))}</span><strong>${incident.announcedYear}</strong></div>
      <div>
        <span>${t('leakedRecords')}</span>
        <strong>${formatRecords(incident)}</strong>
        <small class="certainty-label">${t('certaintyPrefix')}: ${formatRecordsCertainty(incident)}</small>
      </div>
      <div><span>${t('infoLevel')}</span><strong><i class="level-dot level-${incident.level}"></i>Lv${incident.level} / ${levelNames[incident.level]}</strong></div>
    </div>
    ${recordsNote ? `<div class="detail-section"><h3>${t('recordsNoteHeading')}</h3><p>${escapeHtml(recordsNote)}</p></div>` : ''}
    <div class="detail-section">
    <h3>${t('leakedTypes')}</h3>
    <p>${escapeHtml(incident.dataTypes.map((type) => dataTypeLabels[type] ?? type).join(language === 'ja' ? ' / ' : ', '))}</p>
    </div>
    <div class="detail-section">
    <h3>${t('cause')}</h3>
    <p>${escapeHtml(causeText)}</p>
    </div>
    ${riskAdvice ? `<section class="risk-advice-section"><h3>${t('riskDefense')}</h3><div class="risk-advice-list">${riskAdvice}</div></section>` : ''}
    <button class="spread-open" type="button">${t('followSpread')} <span aria-hidden="true">→</span></button>
    <a class="source-link" href="${escapeHtml(incident.sourceUrl)}" target="_blank" rel="noopener noreferrer">${incident.sourceKind === 'hibp' ? t('hibpSource') : t('source')} ↗</a>
  `;
  detailCard.classList.add('is-open');
  detailCard.querySelector('.detail-close')?.addEventListener('click', closeDetail);
  detailCard.querySelector('.spread-open')?.addEventListener('click', () => openSpread(incident));
};

const flyToIncident = (incident: Incident, openCard = true) => {
  if (hasCoordinates(incident)) {
    map.flyTo({
      center: [incident.lng, incident.lat],
      zoom: Math.max(map.getZoom(), 3.2),
      duration: 1600,
    });
  }
  if (openCard) openDetail(incident);
};

const renderIncidentList = () => {
  const filtered = getFilteredIncidents();
  const countElement = panel.querySelector('#incident-count') as HTMLDivElement;
  countElement.textContent = t('shownCount', { count: filtered.length });
  listElement.replaceChildren();

  if (filtered.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'list-empty';
    empty.textContent = t('noIncidents');
    listElement.appendChild(empty);
    return;
  }

  filtered.forEach((incident) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'incident-item';
    item.dataset.incidentId = incident.id;
    item.title = incident.company;
    if (!hasCoordinates(incident)) item.classList.add('is-list-only');
    const yearLabel = incident.yearLabel ? t('incidentYearLabel') : t('incidentYear');
    const locationAndYear = hasCoordinates(incident)
      ? `${countryNames[incident.country] ?? incident.country} · ${incident.yearLabel ? `${yearLabel} ` : ''}${incident.announcedYear}`
      : `${t('hibpListLabel')} · ${yearLabel} ${incident.announcedYear} · ${t('hibpListLocationUnknown')}`;
    item.innerHTML = `
      <span class="item-dot level-dot level-${incident.level}" aria-label="Lv${incident.level}"></span>
      <span class="item-main">
        <strong>${escapeHtml(incident.company)}</strong>
        <span>${escapeHtml(locationAndYear)}</span>
      </span>
      <span class="item-records">
        <span class="item-records-value">${formatRecords(incident)}</span>
        <small class="certainty-label">${t('certaintyPrefix')}: ${formatRecordsCertainty(incident)}</small>
      </span>
    `;
    item.addEventListener('click', () => flyToIncident(incident));
    listElement.appendChild(item);
  });
};

const applyMapFilter = () => {
  const levels = [...activeLevels].sort((a, b) => a - b);
  if (map.getLayer('incident-explosions') && map.getLayer('incident-centers')) {
    const filter: ExpressionSpecification =
      levels.length === 0
        ? ['==', ['get', 'level'], -1]
        : ['in', ['get', 'level'], ['literal', levels]];
    map.setFilter('incident-explosions', filter);
    map.setFilter('incident-centers', filter);
  }
};

levelCheckboxes.addEventListener('change', (event) => {
  const checkbox = event.target as HTMLInputElement;
  const level = Number(checkbox.value) as IncidentLevel;
  if (checkbox.checked) activeLevels.add(level);
  else activeLevels.delete(level);
  renderIncidentList();
  applyMapFilter();
});

(panel.querySelector('#incident-sort') as HTMLSelectElement).addEventListener('change', (event) => {
  sortMode = (event.target as HTMLSelectElement).value as 'records' | 'year';
  renderIncidentList();
});

panel.querySelector('.panel-close')?.addEventListener('click', () => {
  panel.classList.remove('is-open');
});

panelToggle.addEventListener('click', () => {
  panel.classList.toggle('is-open');
  const isOpen = panel.classList.contains('is-open');
  panelToggle.setAttribute('aria-expanded', String(isOpen));
});

const openAboutModal = () => {
  aboutModal.classList.add('is-open');
  document.body.classList.add('modal-open');
  aboutModal.querySelector<HTMLButtonElement>('.about-close')?.focus();
};

const closeAboutModal = () => {
  aboutModal.classList.remove('is-open');
  document.body.classList.remove('modal-open');
};

const renderComparison = (patternIndex: number) => {
  const pattern = comparisonPatterns[patternIndex];
  comparisonModal.querySelectorAll<HTMLButtonElement>('[data-pattern]').forEach((button) => {
    const selected = Number(button.dataset.pattern) === patternIndex;
    button.setAttribute('aria-pressed', String(selected));
  });
  comparisonModal.querySelector('.comparison-combination')!.textContent =
    pattern.combination;

  const particleField = comparisonModal.querySelector<HTMLElement>(
    '.comparison-particle-field',
  )!;
  comparisonModal.style.setProperty('--particle-color', pattern.color);
  particleField.style.setProperty('--particle-color', pattern.color);
  particleField.style.setProperty('--particle-duration', `${pattern.duration}s`);
  particleField.style.setProperty('--reach-scale', String(pattern.reach));

  comparisonModal.querySelector('.comparison-level')!.textContent =
    t('metricLevel', { level: pattern.level });
  comparisonModal.querySelector('.comparison-speed')!.textContent =
    t('metricSpeed', { speed: pattern.speed });
  comparisonModal.querySelector('.comparison-reach')!.textContent =
    t('metricReach', { percent: Math.round(pattern.reach * 100) });
  comparisonModal.querySelector('.comparison-score')!.textContent =
    String(pattern.score);
  const scoreTrack = comparisonModal.querySelector<HTMLElement>(
    '.comparison-score-track',
  )!;
  scoreTrack.setAttribute('aria-valuenow', String(pattern.score));
  scoreTrack.querySelector('i')!.style.width = `${pattern.score}%`;

  const outcomes = comparisonModal.querySelector('.comparison-outcomes')!;
  outcomes.replaceChildren(
    ...pattern.outcomes.map((outcome) => {
      const item = document.createElement('li');
      item.textContent = outcome;
      return item;
    }),
  );
};

const openComparison = () => {
  renderComparison(0);
  comparisonModal.classList.add('is-open');
  comparisonModal.querySelector<HTMLButtonElement>('[data-pattern="0"]')?.focus();
};

const closeComparison = () => comparisonModal.classList.remove('is-open');

legend.querySelector('.language-toggle')?.addEventListener('click', () => {
  const nextLanguage: Language = language === 'ja' ? 'en' : 'ja';
  try {
    localStorage.setItem(languageStorageKey, nextLanguage);
  } catch (error) {
    console.error('Unable to save the language preference:', error);
    window.alert(t('saveLanguageError'));
    return;
  }
  window.location.reload();
});

legend.querySelector('.about-open')?.addEventListener('click', openAboutModal);
aboutModal.querySelector('.about-close')?.addEventListener('click', closeAboutModal);
aboutModal.querySelector('.about-backdrop')?.addEventListener('click', closeAboutModal);
legend.querySelector('.comparison-open')?.addEventListener('click', openComparison);
comparisonModal.querySelector('.comparison-close')?.addEventListener('click', closeComparison);
comparisonModal.querySelector('.comparison-backdrop')?.addEventListener('click', closeComparison);
comparisonModal.querySelectorAll<HTMLButtonElement>('[data-pattern]').forEach((button) => {
  button.addEventListener('click', () => {
    const patternIndex = Number(button.dataset.pattern);
    if (Number.isInteger(patternIndex) && comparisonPatterns[patternIndex]) {
      renderComparison(patternIndex);
    }
  });
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (spreadModal.classList.contains('is-open')) closeSpread();
    else if (comparisonModal.classList.contains('is-open')) closeComparison();
    else if (aboutModal.classList.contains('is-open')) closeAboutModal();
  }
});

renderIncidentList();

const particleCanvas = document.createElement('canvas');
particleCanvas.className = 'particle-overlay';
particleCanvas.setAttribute('aria-hidden', 'true');
map.getContainer().appendChild(particleCanvas);

const particleContext = particleCanvas.getContext('2d');
if (!particleContext) {
  throw new Error('Unable to create the particle canvas context.');
}

let canvasWidth = 0;
let canvasHeight = 0;
let pixelRatio = 1;
const resizeParticleCanvas = () => {
  const { clientWidth, clientHeight } = map.getContainer();
  pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  canvasWidth = clientWidth;
  canvasHeight = clientHeight;
  particleCanvas.width = Math.round(canvasWidth * pixelRatio);
  particleCanvas.height = Math.round(canvasHeight * pixelRatio);
  particleContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
};

const updateStarfieldMask = () => {
  const center = map.getCenter();
  const centerPoint = map.project(center);
  const horizonPoint = map.project([center.lng + 90, 0]);
  const radius = Math.hypot(horizonPoint.x - centerPoint.x, horizonPoint.y - centerPoint.y);
  map.getContainer().style.setProperty('--globe-radius', `${radius}px`);
};

interface ProjectedIncident {
  x: number;
  y: number;
}

const particles: Particle[] = [];
let emissionProgress = incidents.map(() => 0);

const applyHibpIncidents = (hibpIncidents: Incident[]) => {
  incidents = [...manualIncidents, ...hibpIncidents];
  refreshDerivedIncidentData();
  emissionProgress = incidents.map(() => 0);
  particles.length = 0;
  renderIncidentList();
  const source = map.getSource('incidents');
  if (source?.type === 'geojson') {
    (source as GeoJSONSource).setData(incidentFeatures);
  }
};

const initializeHibpCatalog = async () => {
  const cached = readHibpCache();
  if (cached) {
    applyHibpIncidents(cached.incidents);
    if (Date.now() - cached.fetchedAt < hibpCacheTtl) {
    catalogStatusElement.textContent = t('hibpCached', {
      count: cached.incidents.length,
    });
      return;
    }
    catalogStatusElement.textContent = t('hibpUpdating', {
    count: cached.incidents.length,
    });
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch('https://haveibeenpwned.com/api/v3/breaches', {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HIBP catalog request failed with HTTP ${response.status}.`);
    }
    const entries = parseHibpEntries(await response.json());
    const curatedIncidents = toHibpIncidents(entries);
    const nextCache = { fetchedAt: Date.now(), incidents: curatedIncidents };
    writeHibpCache(nextCache);
    applyHibpIncidents(curatedIncidents);
    catalogStatusElement.textContent = t('hibpLoaded', {
      count: curatedIncidents.length,
    });
  } catch (error) {
    console.warn('Unable to refresh the HIBP catalog; using available data:', error);
    catalogStatusElement.textContent = cached
      ? t('hibpRefreshFailed')
      : t('hibpUnavailable');
  } finally {
    window.clearTimeout(timeout);
  }
};

const isOnVisibleHemisphere = (
  incident: Incident & { lat: number; lng: number },
  center: ReturnType<typeof map.getCenter>,
) => {
  const lat = (incident.lat * Math.PI) / 180;
  const lngDelta = ((incident.lng - center.lng) * Math.PI) / 180;
  const centerLat = (center.lat * Math.PI) / 180;
  return (
    Math.sin(lat) * Math.sin(centerLat) +
      Math.cos(lat) * Math.cos(centerLat) * Math.cos(lngDelta) >
    0
  );
};

let animationFrame = 0;
let previousFrameTime = 0;
const drawParticles = (frameTime: number) => {
  const deltaTime = previousFrameTime
    ? Math.min((frameTime - previousFrameTime) / 1000, 0.05)
    : 0;
  previousFrameTime = frameTime;
  particleContext.clearRect(0, 0, canvasWidth, canvasHeight);

  const mapCenter = map.getCenter();
  const projectedIncidents: (ProjectedIncident | null)[] = incidents.map((incident) => {
    if (!activeLevels.has(incident.level)) return null;
    if (!hasCoordinates(incident)) return null;
    if (!isOnVisibleHemisphere(incident, mapCenter)) return null;

    const point = map.project([incident.lng, incident.lat]);
    if (point.x < 0 || point.x > canvasWidth || point.y < 0 || point.y > canvasHeight) {
      return null;
    }

    return { x: point.x, y: point.y };
  });

  incidents.forEach((incident, index) => {
    if (!projectedIncidents[index]) {
      emissionProgress[index] = 0;
      return;
    }

    const range = maxLogRecords - minLogRecords;
    const scale = range === 0 ? 0 : (logRecords[index] - minLogRecords) / range;
    emissionProgress[index] += (2 + scale * 10) * deltaTime;
    while (emissionProgress[index] >= 1 && particles.length < maxParticles) {
      const speed = levelSpeeds[incident.level];
      const simulationMultiplier =
        spreadModal.classList.contains('is-open') && spreadIncident?.id === incident.id
          ? timelineStages[timelineStage].reach
          : 1;
      const distance = levelDistances[incident.level] * simulationMultiplier;
      particles.push({
        incidentIndex: index,
        angle: Math.random() * Math.PI * 2,
        age: 0,
        lifetime: distance / speed,
        speed,
        level: incident.level,
      });
      emissionProgress[index] -= 1;
    }
    if (particles.length >= maxParticles) emissionProgress[index] = 0;
  });

  for (let index = 0; index < particles.length; ) {
    const particle = particles[index];
    const origin = projectedIncidents[particle.incidentIndex];
    particle.age += deltaTime;

    if (!origin || particle.age >= particle.lifetime) {
      particles[index] = particles[particles.length - 1];
      particles.pop();
      continue;
    }

    const progress = particle.age / particle.lifetime;
    const distance = particle.speed * particle.age;
    const x = origin.x + Math.cos(particle.angle) * distance;
    const y = origin.y + Math.sin(particle.angle) * distance;
    particleContext.globalAlpha = (1 - progress) ** 1.4;
    particleContext.fillStyle = particleColors[particle.level];
    particleContext.beginPath();
    particleContext.arc(x, y, 1.4 + particle.level * 0.18, 0, Math.PI * 2);
    particleContext.fill();
    index += 1;
  }

  particleContext.globalAlpha = 1;
  animationFrame = requestAnimationFrame(drawParticles);
};

map.on('load', () => {
  map.setProjection({ type: 'globe' });
  updateStarfieldMask();
  resizeParticleCanvas();

  map.addSource('incidents', {
    type: 'geojson',
    data: incidentFeatures,
  });

  map.addLayer({
    id: 'incident-explosions',
    type: 'circle',
    source: 'incidents',
    paint: {
      'circle-radius': ['get', 'radius'],
      'circle-color': levelColor,
      'circle-opacity': 0.24,
      'circle-stroke-color': levelColor,
      'circle-stroke-width': 1,
      'circle-stroke-opacity': 0.55,
      'circle-pitch-alignment': 'viewport',
      'circle-pitch-scale': 'viewport',
    },
  });

  map.addLayer({
    id: 'incident-centers',
    type: 'circle',
    source: 'incidents',
    paint: {
      'circle-radius': 3.5,
      'circle-color': levelColor,
      'circle-opacity': 1,
      'circle-stroke-color': '#f8fafc',
      'circle-stroke-width': 1,
      'circle-pitch-alignment': 'viewport',
      'circle-pitch-scale': 'viewport',
    },
  });

  map.on('click', 'incident-centers', (event) => {
    const feature = event.features?.[0];
    if (!feature) return;
    const incidentId = feature.properties?.id;
    const incident = incidents.find((item) => item.id === incidentId);
    if (incident) flyToIncident(incident);
  });

  map.on('click', 'incident-explosions', (event) => {
    const feature = event.features?.[0];
    if (!feature) return;
    const incidentId = feature.properties?.id;
    const incident = incidents.find((item) => item.id === incidentId);
    if (incident) flyToIncident(incident);
  });

  map.on('mouseenter', 'incident-centers', () => {
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', 'incident-centers', () => {
    map.getCanvas().style.cursor = '';
  });

  applyMapFilter();
  animationFrame = requestAnimationFrame(drawParticles);
});

map.on('resize', resizeParticleCanvas);
map.on('move', updateStarfieldMask);
map.on('remove', () => cancelAnimationFrame(animationFrame));

map.on('error', (event) => {
  console.error('MapLibre error:', event.error);
});

void initializeHibpCatalog();
