import {type RuRegionGeoFeature, getRuRegionsGeoFeatures} from './choropleth/ru-regions-geo-store';
import type {PrepareFunctionArgs} from './types';

const DEFAULT_MIN_COLOR = '#e6f0fb';
const DEFAULT_MAX_COLOR = '#1a47ae';
const DEFAULT_NULL_COLOR = '#e9e9e9';

// Отдельный градиент по умолчанию для круговых диаграмм (пузырьков).
const DEFAULT_PIE_MIN_COLOR = '#ffe0b2';
const DEFAULT_PIE_MAX_COLOR = '#e65100';

/**
 * Цвета градиента заливки берём из настроек цвета визуализации (плейсхолдер «Цвета»),
 * чтобы пользователь мог менять палитру. Если градиент не задан — используем значения
 * по умолчанию. Для 3-точечного градиента берём крайние цвета.
 *
 * Дополнительно возвращаются цвета отдельного градиента для круговых диаграмм.
 */
function resolveScaleColors(colorsConfig: PrepareFunctionArgs['colorsConfig']): {
    minColor: string;
    maxColor: string;
    pieMinColor: string;
    pieMaxColor: string;
} {
    // Явно заданные пользователем цвета начала/конца градиента имеют приоритет.
    const customMinColor = colorsConfig?.gradientMinColor;
    const customMaxColor = colorsConfig?.gradientMaxColor;

    let minColor = DEFAULT_MIN_COLOR;
    let maxColor = DEFAULT_MAX_COLOR;

    if (customMinColor && customMaxColor) {
        // Явно выбранные цвета не инвертируем: min — для малых значений, max — для больших.
        minColor = customMinColor;
        maxColor = customMaxColor;
    } else {
        const gradientColors = (colorsConfig?.gradientColors || []).filter(Boolean);

        if (gradientColors.length >= 2) {
            const ordered = colorsConfig?.reversed
                ? [...gradientColors].reverse()
                : gradientColors;
            minColor = ordered[0];
            maxColor = ordered[ordered.length - 1];
        }
    }

    // Отдельный градиент для круговых диаграмм: явные цвета → шаблонный градиент → значения по умолчанию.
    const customPieMinColor = colorsConfig?.gradientPieMinColor;
    const customPieMaxColor = colorsConfig?.gradientPieMaxColor;
    const pieGradientColors = (colorsConfig?.gradientPieColors || []).filter(Boolean);

    let pieMinColor = DEFAULT_PIE_MIN_COLOR;
    let pieMaxColor = DEFAULT_PIE_MAX_COLOR;

    if (customPieMinColor && customPieMaxColor) {
        pieMinColor = customPieMinColor;
        pieMaxColor = customPieMaxColor;
    } else if (pieGradientColors.length >= 2) {
        const ordered = colorsConfig?.gradientPieReversed
            ? [...pieGradientColors].reverse()
            : pieGradientColors;
        pieMinColor = ordered[0];
        pieMaxColor = ordered[ordered.length - 1];
    }

    return {minColor, maxColor, pieMinColor, pieMaxColor};
}

/**
 * Нормализует название/код региона: регистр, «ё», пунктуация.
 */
const normalizeRegionKey = (value: unknown): string =>
    String(value ?? '')
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/[«»"'`]/g, '')
        .replace(/[^a-zа-я0-9]+/g, ' ')
        .trim();

// Сокращения, которые встречаются в реальных данных (например, «Вологодская обл», «Бурятия Респ»).
// Заменяем на уровне токенов, т.к. \b в JS не работает с кириллицей.
const TOKEN_REPLACEMENTS: Record<string, string> = {
    обл: 'область',
    респ: 'республика',
    ао: 'автономный округ',
};

// Числовой код региона РФ («код субъекта», 01–99) → буквенный geo_id.
// Нужен, когда в качестве измерения «Регион» приходит числовой код (например, adr_live_code).
const GEO_ID_TO_REGION_NUMBER: Record<string, string> = {
    AD: '1',
    BA: '2',
    BU: '3',
    AL: '4',
    DA: '5',
    IN: '6',
    KB: '7',
    KL: '8',
    KC: '9',
    KR: '10',
    KO: '11',
    ME: '12',
    MO: '13',
    SA: '14',
    SE: '15',
    TA: '16',
    TY: '17',
    UD: '18',
    KK: '19',
    CE: '20',
    CU: '21',
    ALT: '22',
    KDA: '23',
    KYA: '24',
    PRI: '25',
    STA: '26',
    KHA: '27',
    AMU: '28',
    ARK: '29',
    AST: '30',
    BEL: '31',
    BRY: '32',
    VLA: '33',
    VGG: '34',
    VLG: '35',
    VOR: '36',
    IVA: '37',
    IRK: '38',
    KGD: '39',
    KLU: '40',
    KAM: '41',
    KEM: '42',
    KIR: '43',
    KOS: '44',
    KGN: '45',
    KRS: '46',
    LEN: '47',
    LIP: '48',
    MAG: '49',
    MOS: '50',
    MUR: '51',
    NIZ: '52',
    NGR: '53',
    NVS: '54',
    OMS: '55',
    ORE: '56',
    ORL: '57',
    PNZ: '58',
    PER: '59',
    PSK: '60',
    ROS: '61',
    RYA: '62',
    SAM: '63',
    SAR: '64',
    SAK: '65',
    SVE: '66',
    SMO: '67',
    TAM: '68',
    TVE: '69',
    TOM: '70',
    TUL: '71',
    TYU: '72',
    ULY: '73',
    CHE: '74',
    ZAB: '75',
    YAR: '76',
    MOW: '77',
    SPE: '78',
    YEV: '79',
    DON: '80',
    LUG: '81',
    CR: '82',
    NEN: '83',
    KHE: '84',
    ZAP: '85',
    KHM: '86',
    CHU: '87',
    YAN: '89',
    SEV: '92',
};

// Приводит числовой код региона к каноническому виду без ведущих нулей («09» → «9»).
const normalizeRegionCode = (value: unknown): unknown => {
    const str = String(value ?? '').trim();
    return /^\d+$/.test(str) ? String(parseInt(str, 10)) : value;
};

/**
 * Приводит название к каноническому виду: раскрывает сокращения и сортирует слова,
 * чтобы «Бурятия Респ» и «Республика Бурятия» совпали.
 */
const canonicalTokens = (value: unknown): string[] => {
    const expanded: string[] = [];
    normalizeRegionKey(value)
        .split(' ')
        .filter(Boolean)
        .forEach((token) => {
            const replacement = TOKEN_REPLACEMENTS[token];
            if (replacement) {
                replacement.split(' ').forEach((part) => expanded.push(part));
            } else {
                expanded.push(token);
            }
        });
    return expanded.sort();
};

const isSubset = (a: string[], b: string[]): boolean => a.every((token) => b.includes(token));

// Индекс: канонический ключ -> geo_id, а также список токенов для нестрогого сравнения.
// Строится лениво из данных, загруженных из мета-БД (см. ru-regions-geo-store).
let geoIndex: Map<string, string> | null = null;
let geoTokenIndex: Array<{tokens: string[]; geoId: string}> = [];
let geoIndexFeatureCount = -1;

const resolveCache = new Map<string, string | undefined>();

function ensureGeoIndex(): void {
    const features = getRuRegionsGeoFeatures();

    // Данные ещё не загружены из БД — индекс не кэшируем, попробуем при следующем вызове.
    if (!features.length) {
        return;
    }

    if (geoIndex && geoIndexFeatureCount === features.length) {
        return;
    }

    const index = new Map<string, string>();
    const tokenIndex: Array<{tokens: string[]; geoId: string}> = [];

    features.forEach((feature) => {
        const props = feature.properties;
        const seen = new Set<string>();

        const regionNumber = GEO_ID_TO_REGION_NUMBER[props.geo_id];

        [
            props.name,
            props.name_en,
            props.iso_3166_2,
            props.hasc,
            props.geo_id,
            regionNumber,
        ].forEach((key) => {
            const tokens = canonicalTokens(key);
            const ck = tokens.join(' ');
            if (!ck || seen.has(ck)) {
                return;
            }
            seen.add(ck);

            if (!index.has(ck)) {
                index.set(ck, props.geo_id);
            }
            tokenIndex.push({tokens, geoId: props.geo_id});
        });
    });

    geoIndex = index;
    geoTokenIndex = tokenIndex;
    geoIndexFeatureCount = features.length;
    resolveCache.clear();
}

function resolveGeoId(value: unknown): string | undefined {
    ensureGeoIndex();

    const tokens = canonicalTokens(normalizeRegionCode(value));
    if (!tokens.length) {
        return undefined;
    }

    const ck = tokens.join(' ');
    if (resolveCache.has(ck)) {
        return resolveCache.get(ck);
    }

    let result: string | undefined;

    if (geoIndex?.has(ck)) {
        result = geoIndex.get(ck);
    } else {
        // Нестрогое сравнение: набор слов совпадает с точностью до перестановки
        // и дополнительных слов («Кемеровская область - Кузбасс» ⊃ «Кемеровская область»).
        for (const entry of geoTokenIndex) {
            if (isSubset(entry.tokens, tokens) || isSubset(tokens, entry.tokens)) {
                result = entry.geoId;
                break;
            }
        }
    }

    resolveCache.set(ck, result);
    return result;
}

const toFiniteNumber = (value: unknown): number | null => {
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
};

const findIndexInOrder = (
    order: PrepareFunctionArgs['resultData']['order'],
    field: {datasetId?: string},
    title: string,
): number =>
    order.findIndex((entry) => {
        if (Array.isArray(entry)) {
            const needed = entry.find((entryEntry) => entryEntry.datasetId === field.datasetId);
            return needed ? needed.title === title : false;
        }
        return entry.title === title && entry.datasetId === field.datasetId;
    });

/**
 * Подготовка данных для контурной карты регионов России (choropleth).
 *
 * Контуры регионов загружаются из мета-БД DataLens (таблица `ru_regions_geo`) и кэшируются
 * в памяти воркера чарт-движка (см. ru-regions-geo-store).
 *
 * Возвращает самодостаточную структуру, которую рендерит собственный
 * чарткит-плагин `choropleth` (SVG-карта):
 *   {name, features, points, scale}
 */
export function prepareChoropleth({
    placeholders,
    resultData,
    idToTitle,
    colorsConfig,
    shared,
}: PrepareFunctionArgs) {
    const regionField = placeholders[0]?.items?.[0];
    const measureField = placeholders[1]?.items?.[0];

    const {data, order} = resultData;

    const regionTitle = regionField ? idToTitle[regionField.guid] : '';
    const measureTitle = measureField ? idToTitle[measureField.guid] : '';

    const regionIndex = regionField ? findIndexInOrder(order, regionField, regionTitle) : -1;
    const measureIndex = measureField ? findIndexInOrder(order, measureField, measureTitle) : -1;

    // Контуры и справочник названий регионов нужны и для маппинга, и для подсказки.
    ensureGeoIndex();
    const geoFeatures = getRuRegionsGeoFeatures();

    const regionNameByGeoId = new Map<string, string>();
    geoFeatures.forEach((feature) => {
        regionNameByGeoId.set(feature.properties.geo_id, feature.properties.name);
    });

    const points: Array<{geo_id: string; value: number | null; name: string}> = [];
    const usedGeoIds = new Set<string>();

    let min: number | undefined;
    let max: number | undefined;

    data.forEach((values) => {
        const rawRegion = regionIndex >= 0 ? values[regionIndex] : null;
        const geoId = resolveGeoId(rawRegion);

        if (!geoId || usedGeoIds.has(geoId)) {
            return;
        }

        usedGeoIds.add(geoId);

        const value = measureIndex >= 0 ? toFiniteNumber(values[measureIndex]) : null;

        if (value !== null) {
            min = min === undefined ? value : Math.min(min, value);
            max = max === undefined ? value : Math.max(max, value);
        }

        points.push({
            geo_id: geoId,
            value,
            // В подсказке показываем название региона, а не исходный код или «title-…».
            name: regionNameByGeoId.get(geoId) || String(rawRegion ?? ''),
        });
    });

    const features = geoFeatures.map((feature: RuRegionGeoFeature) => ({
        type: 'Feature',
        id: feature.properties.geo_id,
        properties: {
            ...feature.properties,
            name_ru: feature.properties.name,
        },
        geometry: feature.geometry,
    }));

    const {minColor, maxColor, pieMinColor, pieMaxColor} = resolveScaleColors(colorsConfig);

    // Режим подписи выбирается в секции «Подписи»: none | value | pie.
    const labelMode = shared?.extraSettings?.choroplethLabelMode || 'none';

    return {
        name: measureTitle || 'value',
        features,
        points,
        labelMode,
        scale: {
            min: min === undefined ? null : min,
            max: max === undefined ? null : max,
            minColor,
            maxColor,
            pieMinColor,
            pieMaxColor,
            nullColor: DEFAULT_NULL_COLOR,
        },
    };
}
