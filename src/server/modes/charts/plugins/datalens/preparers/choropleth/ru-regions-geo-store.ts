import {gunzipSync} from 'zlib';

import {Pool} from 'pg';

import {RU_REGIONS_GEO_SEED_SQL_GZIP_BASE64} from './ru-regions-geo-seed';

export type RuRegionGeoFeature = {
    type: 'Feature';
    properties: {
        geo_id: string;
        name: string;
        name_en: string;
        iso_3166_2: string;
        hasc: string;
        capital: string;
    };
    geometry: unknown;
};

type RuRegionGeoRow = {
    geo_id: string;
    name: string;
    name_en: string;
    iso_3166_2: string;
    hasc: string;
    capital: string;
    geometry: unknown;
};

let pool: Pool | null = null;
let featuresCache: RuRegionGeoFeature[] | null = null;
let loadPromise: Promise<RuRegionGeoFeature[]> | null = null;

function getPool(): Pool {
    if (!pool) {
        pool = new Pool({
            host: process.env.POSTGRES_HOST || 'localhost',
            port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
            user: process.env.POSTGRES_USER,
            password: process.env.POSTGRES_PASSWORD,
            database: process.env.POSTGRES_DB_US,
        });
    }
    return pool;
}

// Произвольный ключ advisory-лока, защищающий инициализацию от гонки между воркерами.
const SEED_ADVISORY_LOCK_KEY = 727001;

/**
 * Проверяет, инициализирована ли таблица `ru_regions_geo` (существует и не пуста).
 * Если нет — выполняет встроенный SQL-сид, переносящий данные в БД.
 *
 * Используется сессионный advisory-lock на выделенном соединении, чтобы параллельные
 * воркеры не выполняли `CREATE TABLE` одновременно.
 */
async function ensureRuRegionsGeoInitialized(): Promise<void> {
    const client = await getPool().connect();

    try {
        await client.query('SELECT pg_advisory_lock($1)', [SEED_ADVISORY_LOCK_KEY]);

        const {rows: tableRows} = await client.query(
            "SELECT to_regclass('public.ru_regions_geo') AS reg",
        );
        const tableExists = Boolean((tableRows[0] as {reg?: string | null} | undefined)?.reg);

        if (tableExists) {
            const {rows: countRows} = await client.query(
                'SELECT count(*)::int AS count FROM ru_regions_geo',
            );
            const count = Number((countRows[0] as {count?: number} | undefined)?.count ?? 0);

            if (count > 0) {
                return;
            }
        }

        const seedSql = gunzipSync(
            Buffer.from(RU_REGIONS_GEO_SEED_SQL_GZIP_BASE64, 'base64'),
        ).toString('utf8');

        await client.query(seedSql);
    } finally {
        try {
            await client.query('SELECT pg_advisory_unlock($1)', [SEED_ADVISORY_LOCK_KEY]);
        } catch {
            // соединение уже могло быть разорвано — игнорируем
        }
        client.release();
    }
}

/**
 * Загружает контуры регионов России из мета-БД DataLens (таблица `ru_regions_geo`).
 *
 * Если таблица ещё не создана или пуста (например, БД не переинициализировали),
 * данные сначала переносятся в БД встроенным SQL-сидом.
 *
 * Результат кэшируется в памяти воркера, поэтому повторные вызовы не ходят в БД.
 * Вызывается один раз перед подготовкой данных choropleth (см. воркер чарт-движка).
 */
export function loadRuRegionsGeo(): Promise<RuRegionGeoFeature[]> {
    if (featuresCache) {
        return Promise.resolve(featuresCache);
    }

    if (!loadPromise) {
        loadPromise = ensureRuRegionsGeoInitialized()
            .then(() =>
                getPool().query(
                    'SELECT geo_id, name, name_en, iso_3166_2, hasc, capital, geometry FROM ru_regions_geo',
                ),
            )
            .then(({rows}) => {
                const features = (rows as RuRegionGeoRow[]).map<RuRegionGeoFeature>((row) => ({
                    type: 'Feature',
                    properties: {
                        geo_id: row.geo_id,
                        name: row.name,
                        name_en: row.name_en,
                        iso_3166_2: row.iso_3166_2,
                        hasc: row.hasc,
                        capital: row.capital,
                    },
                    geometry: row.geometry,
                }));

                featuresCache = features;
                return features;
            })
            .catch((error) => {
                loadPromise = null;
                throw error;
            });
    }

    return loadPromise;
}

/**
 * Синхронный доступ к уже загруженным контурам регионов.
 * Если данные ещё не загружены (или загрузка не удалась) — возвращает пустой массив.
 */
export function getRuRegionsGeoFeatures(): RuRegionGeoFeature[] {
    return featuresCache || [];
}
