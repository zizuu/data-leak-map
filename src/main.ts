import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import {
  Map as MapLibreMap,
  setWorkerUrl,
  type ExpressionSpecification,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { FeatureCollection, Point } from 'geojson';
import { incidents } from './data';
import type { Incident, IncidentLevel } from './types';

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
const logRecords = incidents.map((incident) => Math.log10(Math.max(incident.records, 1)));
const minLogRecords = Math.min(...logRecords);
const maxLogRecords = Math.max(...logRecords);

const incidentFeatures: FeatureCollection<Point, IncidentProperties> = {
  type: 'FeatureCollection',
  features: incidents.map((incident) => {
    const logRecords = Math.log10(Math.max(incident.records, 1));
    const range = maxLogRecords - minLogRecords;
    const normalized = range === 0 ? 0 : (logRecords - minLogRecords) / range;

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
  style: 'https://tiles.openfreemap.org/styles/dark',
  center: [0, 20],
  zoom: 1.3,
  minZoom: 0.6,
  attributionControl: { compact: true },
  dragRotate: true,
  scrollZoom: true,
  touchZoomRotate: true,
});

const levelNames: Record<IncidentLevel, string> = {
  1: 'メール・電話番号',
  2: '氏名・住所・生年月日',
  3: 'ID・パスワード',
  4: 'クレジットカード',
  5: '身分証・個人情報一式',
};

const dataTypeLabels: Record<string, string> = {
  name: '氏名',
  email: 'メールアドレス',
  phone: '電話番号',
  dob: '生年月日',
  address: '住所',
  password: 'パスワード',
  'password-hash': 'パスワードハッシュ',
  'credit-card': 'クレジットカード',
  'government-id': '公的番号・身分証',
  'passport-number': 'パスポート番号',
  'health-record': '医療記録',
  'bank-details': '銀行口座情報',
  'financial-record': '金融記録',
  ssn: '米国社会保障番号',
  cpf: 'ブラジルCPF',
  'phone-sim-id': '通信端末ID',
  'usim-authentication-key': 'USIM認証情報',
};

const countryNames: Record<string, string> = {
  US: '米国',
  BR: 'ブラジル',
  ID: 'インドネシア',
  JP: '日本',
  KR: '韓国',
  AU: 'オーストラリア',
  GB: '英国',
};

const recordsUnitLabels: Record<Incident['recordsUnit'], string> = {
  accounts: 'アカウント',
  people: '人',
  records: '件',
  possible: '件（可能性）',
};

const formatRecords = (incident: Incident) => {
  const value = incident.records;
  const formatted =
    value >= 1_000_000_000
      ? `約${(value / 1_000_000_000).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}億`
      : value >= 1_000_000
        ? `約${(value / 1_000_000).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}百万`
        : value >= 10_000
          ? `約${(value / 10_000).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}万`
          : value >= 1_000
            ? `約${(value / 1_000).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}千`
            : `約${value.toLocaleString('ja-JP')}`;
  return `${formatted}${recordsUnitLabels[incident.recordsUnit]}`;
};

const panel = document.createElement('aside');
panel.className = 'incident-panel';
panel.innerHTML = `
  <header class="panel-header">
    <div>
      <p class="panel-eyebrow">INCIDENTS</p>
      <h1>流出イベント</h1>
    </div>
    <button class="panel-close" type="button" aria-label="一覧を閉じる">×</button>
  </header>
  <div class="panel-controls">
    <label>
      <span>並び替え</span>
      <select id="incident-sort">
        <option value="records">件数順</option>
        <option value="year">公表年順</option>
      </select>
    </label>
  </div>
  <fieldset class="level-filter">
    <legend>情報レベル</legend>
    <div id="level-checkboxes"></div>
  </fieldset>
  <div class="incident-count" id="incident-count" aria-live="polite"></div>
  <div class="incident-list" id="incident-list"></div>
`;
document.body.appendChild(panel);

const panelToggle = document.createElement('button');
panelToggle.className = 'panel-toggle';
panelToggle.type = 'button';
panelToggle.setAttribute('aria-label', '事件一覧を開く');
panelToggle.innerHTML = '<span class="toggle-icon">☰</span><span>事件一覧</span>';
document.body.appendChild(panelToggle);

const detailCard = document.createElement('article');
detailCard.className = 'incident-detail';
detailCard.setAttribute('aria-live', 'polite');
document.body.appendChild(detailCard);

const legend = document.createElement('aside');
legend.className = 'map-legend';
legend.setAttribute('aria-label', '凡例');
legend.innerHTML = `
  <div class="legend-heading">
    <h2>凡例</h2>
    <button class="about-open" type="button" aria-label="このサイトについて">このサイトについて</button>
  </div>
  <div class="legend-scale">
    <span class="scale-circles" aria-hidden="true"><i></i><i></i></span>
    <span><strong>円の大きさ</strong>＝流出件数。大きいほど公表件数が多い目安です。</span>
  </div>
  <div class="level-legend">
    <div><span class="legend-dot level-1"></span><strong>Lv1</strong><span>メール・電話番号</span><small>詐欺メール・SMSの宛先に</small></div>
    <div><span class="legend-dot level-2"></span><strong>Lv2</strong><span>氏名・住所・生年月日</span><small>なりすましの説得力が上がる</small></div>
    <div><span class="legend-dot level-3"></span><strong>Lv3</strong><span>ID・パスワード</span><small>リスト型攻撃で他のサービスへ</small></div>
    <div><span class="legend-dot level-4"></span><strong>Lv4</strong><span>クレジットカード</span><small>カードの不正利用につながる</small></div>
    <div><span class="legend-dot level-5"></span><strong>Lv5</strong><span>身分証・個人情報一式</span><small>本人確認突破や口座乗っ取りに</small></div>
  </div>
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
    <button class="about-close" type="button" aria-label="閉じる">×</button>
    <p class="about-eyebrow">ABOUT LEAKMAP WORLD</p>
    <h2 id="about-title">このサイトについて</h2>
    <section>
      <h3>目的</h3>
      <p>世界の企業が公表した個人情報の流出事件を地図で見える化し、漏れた情報と悪用リスクの関係をセキュリティ教育として理解するためのサイトです。実際の個人情報や流出データは扱いません。</p>
    </section>
    <section>
      <h3>データの範囲</h3>
      <p>企業の公表資料、当局・報道機関の公表情報、出典リンクから確認できる情報のみを掲載しています。漏洩履歴を根拠にした営業や勧誘には利用しません。</p>
    </section>
    <section>
      <h3>件数の単位</h3>
      <p>件数は「アカウント数」「人数」「レコード数」「可能性」のいずれかを区別して表示します。同じ数字でも単位が異なるため、件数を比較する際は必ず単位を確認してください。</p>
    </section>
    <section>
      <h3>地図・データの出典</h3>
      <p>
        地図: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors /
        <a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a>。
        各事件の詳細カードには、企業公表・規制当局・報道機関などの個別出典リンクがあります。
      </p>
    </section>
    <p class="about-note">マイナンバーは単体で即悪用される情報ではなく、氏名・住所などと組み合わさることで本人確認や詐欺の材料になり得ます。</p>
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

const closeDetail = () => {
  detailCard.classList.remove('is-open');
  detailCard.replaceChildren();
};

const openDetail = (incident: Incident) => {
  detailCard.innerHTML = `
    <button class="detail-close" type="button" aria-label="詳細を閉じる">×</button>
    <p class="detail-country">${countryNames[incident.country] ?? incident.country} / ${incident.city}</p>
    <h2>${incident.company}</h2>
    <div class="detail-meta">
      <div><span>公表年</span><strong>${incident.announcedYear}</strong></div>
      <div><span>流出件数</span><strong>${formatRecords(incident)}</strong></div>
      <div><span>情報レベル</span><strong><i class="level-dot level-${incident.level}"></i>Lv${incident.level} / ${levelNames[incident.level]}</strong></div>
    </div>
    <div class="detail-section">
      <h3>漏れた情報</h3>
      <p>${incident.dataTypes.map((type) => dataTypeLabels[type] ?? type).join(' / ')}</p>
    </div>
    <div class="detail-section">
      <h3>原因</h3>
      <p>${incident.cause}</p>
    </div>
    <a class="source-link" href="${incident.sourceUrl}" target="_blank" rel="noopener noreferrer">出典を見る ↗</a>
  `;
  detailCard.classList.add('is-open');
  detailCard.querySelector('.detail-close')?.addEventListener('click', closeDetail);
};

const flyToIncident = (incident: Incident, openCard = true) => {
  map.flyTo({
    center: [incident.lng, incident.lat],
    zoom: Math.max(map.getZoom(), 3.2),
    duration: 1600,
  });
  if (openCard) openDetail(incident);
};

const renderIncidentList = () => {
  const filtered = getFilteredIncidents();
  const countElement = panel.querySelector('#incident-count') as HTMLDivElement;
  countElement.textContent = `${filtered.length}件を表示`;
  listElement.replaceChildren();

  if (filtered.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'list-empty';
    empty.textContent = '表示できるイベントがありません';
    listElement.appendChild(empty);
    return;
  }

  filtered.forEach((incident) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'incident-item';
    item.dataset.incidentId = incident.id;
    item.innerHTML = `
      <span class="item-dot level-dot level-${incident.level}" aria-label="Lv${incident.level}"></span>
      <span class="item-main">
        <strong>${incident.company}</strong>
        <span>${countryNames[incident.country] ?? incident.country} · ${incident.announcedYear}</span>
      </span>
      <span class="item-records">${formatRecords(incident)}</span>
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

legend.querySelector('.about-open')?.addEventListener('click', openAboutModal);
aboutModal.querySelector('.about-close')?.addEventListener('click', closeAboutModal);
aboutModal.querySelector('.about-backdrop')?.addEventListener('click', closeAboutModal);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && aboutModal.classList.contains('is-open')) {
    closeAboutModal();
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

interface ProjectedIncident {
  x: number;
  y: number;
}

const particles: Particle[] = [];
const emissionProgress = incidents.map(() => 0);

const isOnVisibleHemisphere = (
  incident: Incident,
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
      const distance = levelDistances[incident.level];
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
map.on('remove', () => cancelAnimationFrame(animationFrame));

map.on('error', (event) => {
  console.error('MapLibre error:', event.error);
});
