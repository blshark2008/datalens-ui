import http from 'http';

import type {AppMiddleware, Request, Response} from '@gravity-ui/expresskit';
import {AuthPolicy} from '@gravity-ui/expresskit';
import type {AppContext} from '@gravity-ui/nodekit';

import {AppEnvironment} from '../../../shared';
import {getAuthArgs} from '../../../shared/schema/gateway-utils';
import {appEnv, isApiMode, isChartsMode, isDatalensMode, isFullMode} from '../../app-env';
import {getAuthRoutes} from '../../components/auth/routes';
import type {ChartsEngine} from '../../components/charts-engine';
import {ping} from '../../controllers/ping';
import {workbooksTransferController} from '../../controllers/workbook-transfer';
import {getConnectorIconsMiddleware} from '../../middlewares';
import {getTenantSettingsMiddleware} from '../../middlewares/tenant-settings';
import type {ExtendedAppRouteDescription} from '../../types/controllers';
import {getConfiguredRoute, getDashboardsRedirectPath} from '../../utils/routes';
import {applyPluginRoutes} from '../charts/init-charts-engine';
import {Pool} from 'pg';

const pgConfig = {
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
};

const usPool = new Pool({
    ...pgConfig,
    database: process.env.POSTGRES_DB_US,
});

const authPool = new Pool({
    ...pgConfig,
    database: process.env.POSTGRES_DB_AUTH,
});

const HAND_DATA_API_URL = process.env.HAND_DATA_API_URL || 'http://hand-data-api:8080';

// Фронтенд обращается к ручным данным по путям:
//   /api/v1/connections            -> /api/v1/connections
//   /api/v1/hand-data/hand-tables  -> /api/v1/hand-tables (префикс hand-data убирается)
function handDataBackendPath(originalUrl: string): string {
    if (originalUrl.startsWith('/api/v1/hand-data/')) {
        return originalUrl.replace('/api/v1/hand-data/', '/api/v1/');
    }
    return originalUrl;
}

function proxyToHandDataApi(req: Request, res: Response) {
    const target = new URL(HAND_DATA_API_URL);

    const headers: Record<string, any> = {};
    Object.keys(req.headers).forEach((key) => {
        const value = (req.headers as Record<string, any>)[key];
        if (value !== undefined && value !== null) {
            headers[key] = value;
        }
    });
    delete headers.host;

    const proxyReq = http.request(
        {
            hostname: target.hostname,
            port: target.port || 80,
            path: handDataBackendPath(req.originalUrl),
            method: req.method,
            headers,
        },
        (proxyRes) => {
            res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
            proxyRes.pipe(res);
        },
    );

    proxyReq.on('error', (err: Error) => {
        res.status(502).json({message: 'hand-data-api unavailable', details: err.message});
    });

    const body = (req as any).body;
    if (req.method !== 'GET' && req.method !== 'HEAD' && body !== undefined && body !== null) {
        const payload = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
        proxyReq.setHeader('content-length', String(payload.length));
        proxyReq.removeHeader('transfer-encoding');
        proxyReq.write(payload);
        proxyReq.end();
    } else {
        req.pipe(proxyReq);
    }
}

const DATA_LOADER_URL = process.env.DATA_LOADER_URL || 'http://data-loader:8080';

// Проксирует загрузку файлов в Python-сервис data-loader.
// Фронтенд отправляет multipart/form-data (file, sheet_name, file_type),
// поэтому тело запроса нужно передать как поток, а не как разобранный JSON.
function proxyToDataLoader(req: Request, res: Response) {
    const target = new URL(DATA_LOADER_URL);

    const headers: Record<string, any> = {};
    Object.keys(req.headers).forEach((key) => {
        const value = (req.headers as Record<string, any>)[key];
        if (value !== undefined && value !== null) {
            headers[key] = value;
        }
    });
    delete headers.host;

    const proxyReq = http.request(
        {
            hostname: target.hostname,
            port: target.port || 80,
            path: req.originalUrl,
            method: req.method,
            headers,
        },
        (proxyRes) => {
            res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
            proxyRes.pipe(res);
        },
    );

    // Ошибка соединения с data-loader. Важно не писать заголовки повторно,
    // если ответ уже начал отправляться, иначе процесс падает с ERR_HTTP_HEADERS_SENT.
    proxyReq.on('error', (err: Error) => {
        if (res.headersSent) {
            res.destroy();
            return;
        }
        res.status(502).json({message: 'data-loader unavailable', details: err.message});
    });

    req.on('aborted', () => {
        proxyReq.destroy();
    });

    const body = (req as any).body;

    // body-parser.raw (expressBodyParserRawConfig) уже прочитал multipart/form-data
    // в req.body как Buffer. Его нужно отправить как есть, сохранив исходный
    // content-type с boundary, иначе Flask не найдёт поле file.
    let payload: Buffer | undefined;
    if (Buffer.isBuffer(body)) {
        payload = body;
    } else if (typeof body === 'string' && body.length > 0) {
        payload = Buffer.from(body);
    } else if (body && typeof body === 'object' && Object.keys(body).length > 0) {
        payload = Buffer.from(JSON.stringify(body));
    }

    if (req.method !== 'GET' && req.method !== 'HEAD' && payload) {
        proxyReq.setHeader('content-length', String(payload.length));
        proxyReq.removeHeader('transfer-encoding');
        proxyReq.write(payload);
        proxyReq.end();
    } else {
        req.pipe(proxyReq);
    }
}

const LOGO_CONFIG_KEY = 'logo_config';
const HELP_CONFIG_KEY = 'help_config';

type HelpItem = {
    id: string;
    title: string;
    url?: string;
    content?: string;
};

function normalizeHelpItems(input: unknown): HelpItem[] {
    if (!Array.isArray(input)) {
        return [];
    }
    return input
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((item, index) => ({
            id: typeof item.id === 'string' && item.id ? item.id : `item-${index + 1}`,
            title: typeof item.title === 'string' ? item.title : '',
            url: typeof item.url === 'string' ? item.url : '',
            content: typeof item.content === 'string' ? item.content : '',
        }))
        .filter((item) => item.title || item.url || item.content);
}

let appSettingsTableReady: Promise<void> | null = null;

function ensureAppSettingsTable(): Promise<void> {
    if (!appSettingsTableReady) {
        appSettingsTableReady = usPool
            .query(`
                CREATE TABLE IF NOT EXISTS app_settings (
                    key text PRIMARY KEY,
                    value jsonb NOT NULL DEFAULT '{}'::jsonb,
                    updated_at timestamp without time zone NOT NULL DEFAULT now()
                )
            `)
            .then(() => undefined)
            .catch((error) => {
                appSettingsTableReady = null;
                throw error;
            });
    }
    return appSettingsTableReady;
}

// Таблица настроек AD/LDAPS создаётся миграцией сервиса datalens-auth. Здесь она
// дополнительно создаётся «на всякий случай», чтобы админ мог сохранить настройки
// даже если миграция ещё не применилась (структура идентична миграции).
let adSettingsTableReady: Promise<void> | null = null;

function ensureAdSettingsTable(): Promise<void> {
    if (!adSettingsTableReady) {
        adSettingsTableReady = authPool
            .query(`
                CREATE TABLE IF NOT EXISTS auth_ad_settings (
                    id SMALLINT NOT NULL PRIMARY KEY DEFAULT 1,
                    enabled BOOLEAN NOT NULL DEFAULT FALSE,
                    url TEXT,
                    bind_dn TEXT,
                    bind_password TEXT,
                    search_base TEXT,
                    search_filter TEXT,
                    search_attributes TEXT,
                    tls_enabled BOOLEAN NOT NULL DEFAULT FALSE,
                    ca_cert TEXT,
                    login_attribute TEXT,
                    email_attribute TEXT,
                    first_name_attribute TEXT,
                    last_name_attribute TEXT,
                    id_attribute TEXT,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            `)
            .then(() => undefined)
            .catch((error) => {
                adSettingsTableReady = null;
                throw error;
            });
    }
    return adSettingsTableReady;
}

type AdConfigBody = {
    enabled?: boolean;
    url?: string;
    bindDn?: string;
    bindPassword?: string;
    searchBase?: string;
    searchFilter?: string;
    searchAttributes?: string;
    tlsEnabled?: boolean;
    caCert?: string;
    loginAttribute?: string;
    emailAttribute?: string;
    firstNameAttribute?: string;
    lastNameAttribute?: string;
    idAttribute?: string;
};

function mapAdSettingsRow(row: unknown) {
    const r = (row || {}) as Record<string, any>;

    return {
        enabled: Boolean(r.enabled),
        url: r.url || '',
        bindDn: r.bind_dn || '',
        // Пароль сервисной учётной записи не возвращаем; сообщаем лишь, задан ли он.
        bindPasswordSet: Boolean(r.bind_password),
        searchBase: r.search_base || '',
        searchFilter: r.search_filter || '',
        searchAttributes: r.search_attributes || '',
        tlsEnabled: Boolean(r.tls_enabled),
        caCert: r.ca_cert || '',
        loginAttribute: r.login_attribute || '',
        emailAttribute: r.email_attribute || '',
        firstNameAttribute: r.first_name_attribute || '',
        lastNameAttribute: r.last_name_attribute || '',
        idAttribute: r.id_attribute || '',
    };
}



export function getRoutes({
    ctx,
    chartsEngine,
    beforeAuth,
    afterAuth,
}: {
    ctx: AppContext;
    chartsEngine?: ChartsEngine;
    beforeAuth: AppMiddleware[];
    afterAuth: AppMiddleware[];
}) {
    let routes: Record<string, ExtendedAppRouteDescription> = {
        ping: {
            beforeAuth: [],
            afterAuth: [],
            route: 'GET /ping',
            handler: ping,
            authPolicy: AuthPolicy.disabled,
        },
    };

    if (appEnv === AppEnvironment.Development || isApiMode) {
        routes = {
            ...routes,
            ...getApiRoutes({beforeAuth, afterAuth}),
        };
    }

    if (ctx.config.isAuthEnabled) {
        routes = {...routes, ...getAuthRoutes({routeParams: {beforeAuth, afterAuth}})};
    }

    if (isFullMode || isDatalensMode) {
        routes = {...routes, ...getDataLensRoutes({ctx, beforeAuth, afterAuth})};
    }

    if (isFullMode || isChartsMode) {
        routes = {...routes, ...getChartsRoutes({chartsEngine, beforeAuth, afterAuth})};
    }

    return routes;
}

function getApiRoutes({
    beforeAuth,
    afterAuth,
}: {
    beforeAuth: AppMiddleware[];
    afterAuth: AppMiddleware[];
}) {
    const routes: Record<string, ExtendedAppRouteDescription> = {
        workbooksMetaManagerCapabilities: {
            handler: workbooksTransferController.capabilities,
            beforeAuth,
            afterAuth,
            route: 'GET /api/internal/v1/workbooks/meta-manager/capabilities/',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
        workbooksExport: {
            handler: workbooksTransferController.export,
            beforeAuth,
            afterAuth,
            route: 'POST /api/internal/v1/workbooks/export/',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
        workbooksImport: {
            handler: workbooksTransferController.import,
            beforeAuth,
            afterAuth,
            route: 'POST /api/internal/v1/workbooks/import/',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
    };

    return routes;
}

function getDataLensRoutes({
    beforeAuth,
    afterAuth,
}: {
    ctx: AppContext;
    beforeAuth: AppMiddleware[];
    afterAuth: AppMiddleware[];
}) {
    const ui: Omit<ExtendedAppRouteDescription, 'handler' | 'route'> = {
        beforeAuth,
        afterAuth: [
            ...afterAuth,
            getConnectorIconsMiddleware({
                getAdditionalArgs: (req, res) => ({
                    authArgs: getAuthArgs(req, res),
                }),
            }),
            getTenantSettingsMiddleware(),
        ],
        ui: true,
    };

    const server: Omit<ExtendedAppRouteDescription, 'handler' | 'route'> = {
        beforeAuth,
        afterAuth,
    };

    const routes: Record<string, ExtendedAppRouteDescription> = {
        getConnections: getConfiguredRoute('navigation', {...ui, route: 'GET /connections'}),
        getDatasets: getConfiguredRoute('navigation', {...ui, route: 'GET /datasets'}),
        getWidgets: getConfiguredRoute('navigation', {...ui, route: 'GET /widgets'}),
        getDashboards: getConfiguredRoute('navigation', {...ui, route: 'GET /dashboards'}),
        getDatasetsAll: getConfiguredRoute('dl-main', {...ui, route: 'GET /datasets/*'}),
        getConnectionsAll: getConfiguredRoute('dl-main', {...ui, route: 'GET /connections/*'}),
        getSettingsAll: getConfiguredRoute('dl-main', {...ui, route: 'GET /settings/*'}),
        getDashboardsAll: {
            route: 'GET /dashboards/*',
            beforeAuth,
            afterAuth,
            handler: (req: Request, res: Response) => res.redirect(getDashboardsRedirectPath(req)),
        },

        getWizardAll: getConfiguredRoute('dl-main', {...ui, route: 'GET /wizard/*'}),
        getPreview: getConfiguredRoute('dl-main', {...ui, route: 'GET /preview*'}),
        getWorkbooks: getConfiguredRoute('dl-main', {...ui, route: 'GET /workbooks*'}),
        getDataLoader: getConfiguredRoute('dl-main', {...ui, route: 'GET /data-loader*'}),
        getPlansPage: getConfiguredRoute('dl-main', {...ui, route: 'GET /plans*'}),

        // === Hand Data API proxy ===
        getHandDataConnections: {
            handler: proxyToHandDataApi,
            ...server,
            route: 'GET /api/v1/connections',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
        getHandData: {
            handler: proxyToHandDataApi,
            ...server,
            route: 'GET /api/v1/hand-data/*',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
        postHandData: {
            handler: proxyToHandDataApi,
            ...server,
            route: 'POST /api/v1/hand-data/*',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
        putHandData: {
            handler: proxyToHandDataApi,
            ...server,
            route: 'PUT /api/v1/hand-data/*',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
        deleteHandData: {
            handler: proxyToHandDataApi,
            ...server,
            route: 'DELETE /api/v1/hand-data/*',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },

        // === App settings: logo config (хранится в US-БД) ===
        getLogoConfig: {
            handler: async (_req: Request, res: Response) => {
                try {
                    await ensureAppSettingsTable();
                    const result = await usPool.query(
                        'SELECT value FROM app_settings WHERE key = $1',
                        [LOGO_CONFIG_KEY],
                    );
                    return res.json({result: (result.rows[0] as any)?.value || {}});
                } catch (error) {
                    console.error('[LogoConfig] get error:', error);
                    return res.json({result: {}});
                }
            },
            ...server,
            route: 'GET /api/v1/app-settings/logo-config',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
        saveLogoConfig: {
            handler: async (req: Request, res: Response) => {
                try {
                    await ensureAppSettingsTable();
                    const body = (req as any).body || {};
                    const value = {
                        logoText: body.logoText || '',
                        logoIcon: body.logoIcon || '',
                        installationInfo: body.installationInfo || '',
                    };
                    await usPool.query(
                        `INSERT INTO app_settings (key, value, updated_at)
                         VALUES ($1, $2::jsonb, now())
                         ON CONFLICT (key)
                         DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
                        [LOGO_CONFIG_KEY, JSON.stringify(value)],
                    );
                    return res.json({result: value});
                } catch (error) {
                    console.error('[LogoConfig] save error:', error);
                    return res.status(500).json({
                        result: {},
                        message: error instanceof Error ? error.message : 'Внутренняя ошибка',
                    });
                }
            },
            ...server,
            route: 'POST /api/v1/app-settings/logo-config',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },

        // === App settings: подменю раздела «Помощь» (хранится в US-БД) ===
        getHelpConfig: {
            handler: async (_req: Request, res: Response) => {
                try {
                    await ensureAppSettingsTable();
                    const result = await usPool.query(
                        'SELECT value FROM app_settings WHERE key = $1',
                        [HELP_CONFIG_KEY],
                    );
                    const value = (result.rows[0] as any)?.value;
                    const items = normalizeHelpItems(value?.items);
                    return res.json({result: {items}});
                } catch (error) {
                    console.error('[HelpConfig] get error:', error);
                    return res.json({result: {items: []}});
                }
            },
            ...server,
            route: 'GET /api/v1/app-settings/help-config',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
        saveHelpConfig: {
            handler: async (req: Request, res: Response) => {
                try {
                    await ensureAppSettingsTable();
                    const body = (req as any).body || {};
                    const items = normalizeHelpItems(body.items);
                    const value = {items};
                    await usPool.query(
                        `INSERT INTO app_settings (key, value, updated_at)
                         VALUES ($1, $2::jsonb, now())
                         ON CONFLICT (key)
                         DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
                        [HELP_CONFIG_KEY, JSON.stringify(value)],
                    );
                    return res.json({result: value});
                } catch (error) {
                    console.error('[HelpConfig] save error:', error);
                    return res.status(500).json({
                        result: {items: []},
                        message: error instanceof Error ? error.message : 'Внутренняя ошибка',
                    });
                }
            },
            ...server,
            route: 'POST /api/v1/app-settings/help-config',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },

        // === App settings: авторизация через AD/LDAPS (хранится в auth-БД) ===
        // Данные читает сервис datalens-auth во время входа, поэтому включение/
        // выключение AD-авторизации применяется без перезапуска сервисов.
        getAdConfig: {
            handler: async (_req: Request, res: Response) => {
                try {
                    await ensureAdSettingsTable();
                    const result = await authPool.query(
                        'SELECT * FROM auth_ad_settings WHERE id = 1',
                    );
                    return res.json({result: mapAdSettingsRow(result.rows[0])});
                } catch (error) {
                    console.error('[AdConfig] get error:', error);
                    return res.json({result: mapAdSettingsRow(undefined)});
                }
            },
            ...server,
            route: 'GET /api/v1/app-settings/ad-config',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
        saveAdConfig: {
            handler: async (req: Request, res: Response) => {
                try {
                    await ensureAdSettingsTable();
                    const body = ((req as any).body || {}) as AdConfigBody;

                    const prevResult = await authPool.query(
                        'SELECT * FROM auth_ad_settings WHERE id = 1',
                    );
                    const prev = (prevResult.rows[0] || {}) as Record<string, any>;

                    const text = (value: string | undefined, fallback: unknown): string | null => {
                        if (value === undefined) {
                            return (fallback as string) ?? null;
                        }
                        return value === '' ? null : value;
                    };

                    const enabled =
                        typeof body.enabled === 'boolean'
                            ? body.enabled
                            : Boolean(prev.enabled);
                    const tlsEnabled =
                        typeof body.tlsEnabled === 'boolean'
                            ? body.tlsEnabled
                            : Boolean(prev.tls_enabled);

                    // Пустой/не переданный пароль означает «оставить прежний».
                    const bindPasswordProvided =
                        typeof body.bindPassword === 'string' && body.bindPassword.length > 0;
                    const bindPassword = bindPasswordProvided
                        ? body.bindPassword
                        : (prev.bind_password ?? null);

                    const value = {
                        enabled,
                        url: text(body.url, prev.url),
                        bindDn: text(body.bindDn, prev.bind_dn),
                        bindPassword,
                        searchBase: text(body.searchBase, prev.search_base),
                        searchFilter: text(body.searchFilter, prev.search_filter),
                        searchAttributes: text(body.searchAttributes, prev.search_attributes),
                        tlsEnabled,
                        caCert: text(body.caCert, prev.ca_cert),
                        loginAttribute: text(body.loginAttribute, prev.login_attribute),
                        emailAttribute: text(body.emailAttribute, prev.email_attribute),
                        firstNameAttribute: text(
                            body.firstNameAttribute,
                            prev.first_name_attribute,
                        ),
                        lastNameAttribute: text(body.lastNameAttribute, prev.last_name_attribute),
                        idAttribute: text(body.idAttribute, prev.id_attribute),
                    };

                    await authPool.query(
                        `INSERT INTO auth_ad_settings (
                            id, enabled, url, bind_dn, bind_password, search_base, search_filter,
                            search_attributes, tls_enabled, ca_cert, login_attribute, email_attribute,
                            first_name_attribute, last_name_attribute, id_attribute, updated_at
                         ) VALUES (1,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, now())
                         ON CONFLICT (id) DO UPDATE SET
                            enabled = EXCLUDED.enabled,
                            url = EXCLUDED.url,
                            bind_dn = EXCLUDED.bind_dn,
                            bind_password = EXCLUDED.bind_password,
                            search_base = EXCLUDED.search_base,
                            search_filter = EXCLUDED.search_filter,
                            search_attributes = EXCLUDED.search_attributes,
                            tls_enabled = EXCLUDED.tls_enabled,
                            ca_cert = EXCLUDED.ca_cert,
                            login_attribute = EXCLUDED.login_attribute,
                            email_attribute = EXCLUDED.email_attribute,
                            first_name_attribute = EXCLUDED.first_name_attribute,
                            last_name_attribute = EXCLUDED.last_name_attribute,
                            id_attribute = EXCLUDED.id_attribute,
                            updated_at = now()`,
                        [
                            value.enabled,
                            value.url,
                            value.bindDn,
                            value.bindPassword,
                            value.searchBase,
                            value.searchFilter,
                            value.searchAttributes,
                            value.tlsEnabled,
                            value.caCert,
                            value.loginAttribute,
                            value.emailAttribute,
                            value.firstNameAttribute,
                            value.lastNameAttribute,
                            value.idAttribute,
                        ],
                    );

                    const saved = await authPool.query(
                        'SELECT * FROM auth_ad_settings WHERE id = 1',
                    );
                    return res.json({result: mapAdSettingsRow(saved.rows[0])});
                } catch (error) {
                    console.error('[AdConfig] save error:', error);
                    return res.status(500).json({
                        result: mapAdSettingsRow(undefined),
                        message: error instanceof Error ? error.message : 'Внутренняя ошибка',
                    });
                }
            },
            ...server,
            route: 'POST /api/v1/app-settings/ad-config',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },

        postDeleteLock: getConfiguredRoute('api.deleteLock', {
            ...server,
            route: 'POST /api/private/deleteLock',
        }),


        dataLoaderUpload: {
            // Проксируем загрузку в Python-сервис data-loader (dev/data-loader/app.py).
            // Сервис ожидает multipart/form-data с полями file, sheet_name, file_type.
            handler: proxyToDataLoader,
            ...server,
            route: 'POST /api/internal/v1/data-loader/upload',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },

        // === Планы (установление планов) — проксируем в сервис data-loader ===
        getPlans: {
            handler: proxyToDataLoader,
            ...server,
            route: 'GET /api/internal/v1/data-loader/plans/*',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
        postPlans: {
            handler: proxyToDataLoader,
            ...server,
            route: 'POST /api/internal/v1/data-loader/plans/*',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
        putPlans: {
            handler: proxyToDataLoader,
            ...server,
            route: 'PUT /api/internal/v1/data-loader/plans/*',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
        deletePlans: {
            handler: proxyToDataLoader,
            ...server,
            route: 'DELETE /api/internal/v1/data-loader/plans/*',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },

        // Единый серверный дефолт подключения (для страниц планов и ручных данных).
        getDefaultConnection: {
            handler: (_req: Request, res: Response) => {
                res.json({
                    connectionId: process.env.DEFAULT_CONNECTION_ID || '',
                    connectionName: process.env.DEFAULT_CONNECTION_NAME || '',
                });
            },
            ...server,
            route: 'GET /api/internal/v1/default-connection',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },
		
		
        // === Dashboard Permissions API ===

		getMyDashboards: {
			handler: async (req: Request, res: Response) => {
				try {
					const userId = req.query.userId as string;
					if (!userId) {
						return res.status(401).json({error: 'Unauthorized: userId required'});
					}


					const result = await usPool.query(
						`SELECT e.entry_id,
							encode_id(e.entry_id::bigint) || '-' || regexp_replace(lower(e.name), '[^a-z0-9]+', '-', 'g') AS key,
							e.name, w.title AS workbook_name, dp.access_level
						 FROM dashboard_permissions dp
						 JOIN entries e ON e.entry_id = dp.entry_id
						 LEFT JOIN workbooks w ON e.workbook_id = w.workbook_id
						 WHERE dp.user_id = $1 AND e.is_deleted = false
						 ORDER BY e.name
						`,
						[userId]
					);
					return res.json(result.rows);
				} catch (error) {
					console.error('[MyDashboards] Error:', error);
					return res.status(500).json({
						message: error instanceof Error ? error.message : 'Internal error',
					});
				}
			},
			...server,
			route: 'GET /api/internal/v1/my-dashboards',
			authPolicy: AuthPolicy.disabled,
			disableCsrf: true,
		},


        getAllDashboards: {
            handler: async (_req: Request, res: Response) => {
                try {
					const result = await usPool.query(
						`SELECT e.entry_id, encode_id(e.entry_id::bigint) || '-' || regexp_replace(lower(COALESCE(w.title || ' - ', ''  ) || e.name), '[^a-z0-9]+', '-', 'g') AS key,
								COALESCE(w.title || ' - ', '') || e.name AS name
						 FROM entries e
						 LEFT JOIN workbooks w ON e.workbook_id = w.workbook_id
						 WHERE e.scope = 'dash' AND e.is_deleted = false
						 ORDER BY name`
					);



                    return res.json(result.rows);
                } catch (error) {
                    console.error('[AllDashboards] Error:', error);
                    return res.status(500).json({
                        message: error instanceof Error ? error.message : 'Internal error',
                    });
                }
            },
            ...server,
            route: 'GET /api/internal/v1/all-dashboards',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },

        getAllUsers: {
            handler: async (_req: Request, res: Response) => {
                try {
                    const result = await authPool.query(
                        `SELECT u.user_id, u.name, u.login,
                                COALESCE(array_agg(r.role) FILTER (WHERE r.role IS NOT NULL), '{}') as roles
                         FROM auth_users u
                         LEFT JOIN auth_roles r ON r.user_id = u.user_id
                         GROUP BY u.user_id, u.name, u.login
                         ORDER BY u.name
                         LIMIT 500`
                    );
                    return res.json(result.rows);
                } catch (error) {
                    console.error('[AllUsers] Error:', error);
                    return res.status(500).json({
                        message: error instanceof Error ? error.message : 'Internal error',
                    });
                }
            },
            ...server,
            route: 'GET /api/internal/v1/all-users',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },

        getDashboardPermissions: {
            handler: async (_req: Request, res: Response) => {
                try {
                    const result = await usPool.query(
                        `SELECT dp.user_id, dp.entry_id, dp.access_level, e.name as entry_name
                         FROM dashboard_permissions dp
                         JOIN entries e ON e.entry_id = dp.entry_id
                         WHERE e.is_deleted = false
                         ORDER BY e.name`
                    );
                    return res.json(result.rows);
                } catch (error) {
                    console.error('[DashboardPermissions] Error:', error);
                    return res.status(500).json({
                        message: error instanceof Error ? error.message : 'Internal error',
                    });
                }
            },
            ...server,
            route: 'GET /api/internal/v1/dashboard-permissions',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },

        postDashboardPermissions: {
            handler: async (req: Request, res: Response) => {
                try {
                    const {userId, entryId, accessLevel} = req.body || {};
                    const adminId = req.headers['x-datalens-uid'];

                    if (!userId || !entryId) {
                        return res.status(400).json({
                            message: 'Отсутствуют обязательные поля: userId, entryId',
                        });
                    }

				await usPool.query(
					`INSERT INTO dashboard_permissions (user_id, entry_id, access_level, granted_by)
					 VALUES ($1::bigint, $2::bigint, $3, $4)
					 ON CONFLICT (user_id, entry_id)
					 DO UPDATE SET access_level = $3, granted_by = $4, granted_at = NOW()`,
					[String(userId), String(entryId), accessLevel || 'view', adminId || null]
				);



                    return res.json({ok: true});
                } catch (error) {
                    console.error('[PostDashboardPermissions] Error:', error);
                    return res.status(500).json({
                        message: error instanceof Error ? error.message : 'Internal error',
                    });
                }
            },
            ...server,
            route: 'POST /api/internal/v1/dashboard-permissions',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },

        deleteDashboardPermissions: {
            handler: async (req: Request, res: Response) => {
                try {
                    const {userId, entryId} = req.query as {userId: string; entryId: string};

                    if (!userId || !entryId) {
                        return res.status(400).json({
                            message: 'Отсутствуют обязательные параметры: userId, entryId',
                        });
                    }

                    await usPool.query(
                        `DELETE FROM dashboard_permissions WHERE user_id = $1 AND entry_id = $2`,
                        [userId, entryId]
                    );

                    return res.json({ok: true});
                } catch (error) {
                    console.error('[DeleteDashboardPermissions] Error:', error);
                    return res.status(500).json({
                        message: error instanceof Error ? error.message : 'Internal error',
                    });
                }
            },
            ...server,
            route: 'DELETE /api/internal/v1/dashboard-permissions',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },

        // === Entry relations API ===
        // Возвращает связи объектов для страниц коллекций/воркбуков:
        //  - для датасетов: чарты, которые их используют, и дашборды, которые используют эти чарты;
        //  - для чартов (widget): дашборды, которые их используют, и используемые датасеты;
        //  - для дашбордов: датасеты, которые используют их чарты.
        getEntryRelations: {
            handler: async (req: Request, res: Response) => {
                try {
                    const raw = (req.query.entryIds as string) || '';
                    const requestedIds = raw
                        .split(',')
                        .map((id) => id.trim())
                        .filter(Boolean);

                    if (requestedIds.length === 0) {
                        return res.json({relations: {}});
                    }

                    // Фронтенд присылает закодированные id (encode_id), а таблица links
                    // хранит сырые bigint entry_id. Резолвим закодированные id в сырые.
                    const rawToSentId = new Map<string, string>();
                    const encodedIds: string[] = [];

                    requestedIds.forEach((id) => {
                        if (/^\d+$/.test(id)) {
                            rawToSentId.set(id, id);
                        } else {
                            encodedIds.push(id);
                        }
                    });

                    if (encodedIds.length > 0) {
                        const resolved = await usPool.query(
                            `SELECT entry_id::text AS raw_id,
                                    encode_id(entry_id::bigint) AS encoded_id
                             FROM entries
                             WHERE encode_id(entry_id::bigint) = ANY($1::text[])`,
                            [encodedIds],
                        );
                        resolved.rows.forEach((row: any) => {
                            rawToSentId.set(row.raw_id, row.encoded_id);
                        });
                    }

                    const entryIds = Array.from(rawToSentId.keys());

                    if (entryIds.length === 0) {
                        return res.json({relations: {}});
                    }

                    const [
                        chartsResult,
                        dashboardsResult,
                        datasetsResult,
                        datasetDashboardsResult,
                        dashboardDatasetsResult,
                    ] = await Promise.all([
                        // Датасет -> чарты, которые его используют
                        usPool.query(
                            `SELECT l.to_id::text AS target_id,
                                    e.entry_id::text AS related_id,
                                    e.name AS related_name
                             FROM links l
                             JOIN entries e ON e.entry_id = l.from_id AND e.is_deleted = false
                             WHERE l.to_id = ANY($1::bigint[])
                               AND l.name = 'dataset'
                               AND e.scope = 'widget'`,
                            [entryIds],
                        ),
                        // Чарт -> дашборды, которые его используют
                        usPool.query(
                            `SELECT l.to_id::text AS target_id,
                                    e.entry_id::text AS related_id,
                                    e.name AS related_name
                             FROM links l
                             JOIN entries e ON e.entry_id = l.from_id AND e.is_deleted = false
                             WHERE l.to_id = ANY($1::bigint[])
                               AND e.scope = 'dash'`,
                            [entryIds],
                        ),
                        // Чарт -> датасеты, которые он использует
                        usPool.query(
                            `SELECT l.from_id::text AS target_id,
                                    e.entry_id::text AS related_id,
                                    e.name AS related_name
                             FROM links l
                             JOIN entries e ON e.entry_id = l.to_id AND e.is_deleted = false
                             WHERE l.from_id = ANY($1::bigint[])
                               AND e.scope = 'dataset'`,
                            [entryIds],
                        ),
                        // Датасет -> дашборды, которые используют его чарты
                        usPool.query(
                            `SELECT DISTINCT l1.to_id::text AS target_id,
                                    dash.entry_id::text AS related_id,
                                    dash.name AS related_name
                             FROM links l1
                             JOIN entries chart ON chart.entry_id = l1.from_id
                                AND chart.is_deleted = false
                                AND chart.scope = 'widget'
                             JOIN links l2 ON l2.to_id = chart.entry_id
                             JOIN entries dash ON dash.entry_id = l2.from_id
                                AND dash.is_deleted = false
                                AND dash.scope = 'dash'
                             WHERE l1.to_id = ANY($1::bigint[])
                               AND l1.name = 'dataset'`,
                            [entryIds],
                        ),
                        // Дашборд -> датасеты, которые используют его чарты
                        usPool.query(
                            `SELECT DISTINCT l1.from_id::text AS target_id,
                                    ds.entry_id::text AS related_id,
                                    ds.name AS related_name
                             FROM links l1
                             JOIN entries chart ON chart.entry_id = l1.to_id
                                AND chart.is_deleted = false
                                AND chart.scope = 'widget'
                             JOIN links l2 ON l2.from_id = chart.entry_id
                                AND l2.name = 'dataset'
                             JOIN entries ds ON ds.entry_id = l2.to_id
                                AND ds.is_deleted = false
                                AND ds.scope = 'dataset'
                             WHERE l1.from_id = ANY($1::bigint[])`,
                            [entryIds],
                        ),
                    ]);

                    const relations: Record<
                        string,
                        {
                            charts: {entryId: string; title: string}[];
                            dashboards: {entryId: string; title: string}[];
                            datasets: {entryId: string; title: string}[];
                        }
                    > = {};

                    const ensure = (rawTargetId: string) => {
                        const sentId = rawToSentId.get(rawTargetId);
                        if (!sentId) {
                            return null;
                        }
                        if (!relations[sentId]) {
                            relations[sentId] = {charts: [], dashboards: [], datasets: []};
                        }
                        return relations[sentId];
                    };

                    const pushRelated = (
                        list: {entryId: string; title: string}[],
                        relatedId: string,
                        relatedName: string,
                    ) => {
                        if (!list.some((item) => item.entryId === relatedId)) {
                            list.push({entryId: relatedId, title: relatedName});
                        }
                    };

                    chartsResult.rows.forEach((row: any) => {
                        const rel = ensure(row.target_id);
                        if (rel) {
                            pushRelated(rel.charts, row.related_id, row.related_name);
                        }
                    });
                    dashboardsResult.rows.forEach((row: any) => {
                        const rel = ensure(row.target_id);
                        if (rel) {
                            pushRelated(rel.dashboards, row.related_id, row.related_name);
                        }
                    });
                    datasetsResult.rows.forEach((row: any) => {
                        const rel = ensure(row.target_id);
                        if (rel) {
                            pushRelated(rel.datasets, row.related_id, row.related_name);
                        }
                    });
                    datasetDashboardsResult.rows.forEach((row: any) => {
                        const rel = ensure(row.target_id);
                        if (rel) {
                            pushRelated(rel.dashboards, row.related_id, row.related_name);
                        }
                    });
                    dashboardDatasetsResult.rows.forEach((row: any) => {
                        const rel = ensure(row.target_id);
                        if (rel) {
                            pushRelated(rel.datasets, row.related_id, row.related_name);
                        }
                    });

                    return res.json({relations});
                } catch (error) {
                    console.error('[EntryRelations] Error:', error);
                    return res.status(500).json({
                        message: error instanceof Error ? error.message : 'Internal error',
                    });
                }
            },
            ...server,
            route: 'GET /api/internal/v1/entry-relations',
            authPolicy: AuthPolicy.disabled,
            disableCsrf: true,
        },

        // === End Dashboard Permissions API ===
		
		
		

        postGateway: getConfiguredRoute('schematic-gateway', {
            ...server,
            route: 'POST /gateway/:scope/:service/:action?',
        }),

        getNavigate: getConfiguredRoute('navigate', {...ui, route: 'GET /navigate/:entryId'}),

        getEntry: getConfiguredRoute('dl-main', {...ui, route: 'GET  /:entryId'}),
        getNewWizard: getConfiguredRoute('dl-main', {...ui, route: 'GET  /:entryId/new/wizard'}),
        getWidget: getConfiguredRoute('dl-main', {...ui, route: 'GET  /:entryId/:widgetId'}),

        getRoot: getConfiguredRoute('dl-main', {...ui, route: 'GET /'}),

        getEditorAll: getConfiguredRoute('dl-main', {...ui, route: 'GET /editor*'}),

        getSql: {
            handler: (_req: Request, res: Response) => {
                res.redirect(`/ql`);
            },
            beforeAuth,
            afterAuth,
            route: 'GET /sql',
        },

        // Path to UI ql Charts
        getQlEntry: getConfiguredRoute('dl-main', {...ui, route: 'GET /ql/:entryId'}),
        getQlNew: getConfiguredRoute('dl-main', {...ui, route: 'GET /ql/new'}),
        getQlNnewMonitoringql: getConfiguredRoute('dl-main', {
            ...ui,
            route: 'GET /ql/new/monitoringql',
        }),
        getQlNewSql: getConfiguredRoute('dl-main', {...ui, route: 'GET /ql/new/sql'}),
        getQlNewPromql: getConfiguredRoute('dl-main', {...ui, route: 'GET /ql/new/promql'}),
        getEntrNewQl: getConfiguredRoute('dl-main', {...ui, route: 'GET  /:entryId/new/ql'}),
    };

    return routes;
}

function getChartsRoutes({
    chartsEngine,
    beforeAuth,
    afterAuth,
}: {
    chartsEngine?: ChartsEngine;
    beforeAuth: AppMiddleware[];
    afterAuth: AppMiddleware[];
}) {
    if (!chartsEngine) {
        return {};
    }

    const routes: Record<string, ExtendedAppRouteDescription> = {
        // Routes from Charts Engine
        postApiRun: {
            beforeAuth,
            afterAuth,
            route: 'POST /api/run',
            handler: chartsEngine.controllers.run,
        },
        postApiExport: {
            beforeAuth,
            afterAuth,
            route: 'POST /api/export',
            handler: chartsEngine.controllers.export,
        },

        getApiPrivateConfig: {
            beforeAuth,
            afterAuth,
            route: 'GET  /api/private/config',
            handler: chartsEngine.controllers.config,
        },

        // Routes for charts
        postApiChartsV1Charts: {
            beforeAuth,
            afterAuth,
            route: 'POST /api/charts/v1/charts',
            handler: chartsEngine.controllers.charts.create,
        },
        getApiChartsV1ChartsEntryByKey: {
            beforeAuth,
            afterAuth,
            route: 'GET /api/charts/v1/charts/entryByKey',
            handler: chartsEngine.controllers.charts.entryByKey,
        },
        getApiChartsV1ChartsEntry: {
            beforeAuth,
            afterAuth,
            route: 'GET /api/charts/v1/charts/:entryId',
            handler: chartsEngine.controllers.charts.get,
        },
        postApiChartsV1ChartsEntry: {
            beforeAuth,
            afterAuth,
            route: 'POST /api/charts/v1/charts/:entryId',
            handler: chartsEngine.controllers.charts.update,
        },
        deleteApiChartsV1ChartsEntry: {
            beforeAuth,
            afterAuth,
            route: 'DELETE /api/charts/v1/charts/:entryId',
            handler: chartsEngine.controllers.charts.delete,
        },
    };

    // Apply routes from plugins
    applyPluginRoutes({chartsEngine, routes, beforeAuth, afterAuth});

    return routes;
}
