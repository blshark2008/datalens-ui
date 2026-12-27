import React from 'react';

import type {ChoroplethFeature, ChoroplethPayload, ChoroplethWidgetProps} from '../types';

const MAP_WIDTH = 1000;
const DEFAULT_MIN_COLOR = '#e6f0fb';
const DEFAULT_MAX_COLOR = '#1a47ae';
const DEFAULT_NULL_COLOR = '#e9e9e9';
// Отдельный градиент по умолчанию для круговых диаграмм (пузырьков).
const DEFAULT_PIE_MIN_COLOR = '#ffe0b2';
const DEFAULT_PIE_MAX_COLOR = '#e65100';

const TITLE_GUID_RE = /title-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

// Убирает из подписи служебные заголовки вида «title-<guid>».
function cleanLabel(value: string): string {
    return value.replace(TITLE_GUID_RE, '').trim();
}

type Bounds = {minLon: number; maxLon: number; minLat: number; maxLat: number};

// Россия пересекает антимеридиан: отрицательные долготы (Чукотка) сдвигаем
// в положительный диапазон, чтобы контуры были непрерывными.
function normalizeLon(lon: number): number {
    return lon < 0 ? lon + 360 : lon;
}

function walkCoords(coords: unknown, cb: (lon: number, lat: number) => void) {
    if (!Array.isArray(coords)) {
        return;
    }
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
        cb(normalizeLon(coords[0] as number), coords[1] as number);
        return;
    }
    (coords as unknown[]).forEach((c) => walkCoords(c, cb));
}

function parseHex(color: string): [number, number, number] {
    let hex = color.replace('#', '');
    if (hex.length === 3) {
        hex = hex
            .split('')
            .map((c) => c + c)
            .join('');
    }
    const num = parseInt(hex, 16);
    if (Number.isNaN(num)) {
        return [200, 200, 200];
    }
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixColor(from: string, to: string, t: number): string {
    const a = parseHex(from);
    const b = parseHex(to);
    const r = Math.round(a[0] + (b[0] - a[0]) * t);
    const g = Math.round(a[1] + (b[1] - a[1]) * t);
    const bl = Math.round(a[2] + (b[2] - a[2]) * t);
    return `rgb(${r}, ${g}, ${bl})`;
}

type PreparedGeometry = {
    width: number;
    height: number;
    paths: Array<{
        geoId?: string;
        name: string;
        d: string;
        // Центр субъекта (в проекционных координатах) — для размещения подписей.
        centroid: [number, number] | null;
    }>;
};

// Центр самого крупного контура региона — используется как точка размещения
// подписи/диаграммы «в районе столицы субъекта».
function centroidOfLargestPolygon(
    polygons: number[][][][],
    project: (lon: number, lat: number) => [number, number],
): [number, number] | null {
    let bestRing: number[][] | null = null;
    let bestArea = -1;

    polygons.forEach((polygon) => {
        const outer = polygon?.[0];
        if (!outer || outer.length < 3) {
            return;
        }

        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;

        outer.forEach((point) => {
            const [x, y] = project(point[0], point[1]);
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        });

        const area = (maxX - minX) * (maxY - minY);
        if (area > bestArea) {
            bestArea = area;
            bestRing = outer;
        }
    });

    if (!bestRing) {
        return null;
    }

    const ring: number[][] = bestRing;
    let sumX = 0;
    let sumY = 0;
    ring.forEach((point) => {
        const [x, y] = project(point[0], point[1]);
        sumX += x;
        sumY += y;
    });

    return [sumX / ring.length, sumY / ring.length];
}

function prepareGeometry(features: ChoroplethFeature[]): PreparedGeometry {
    const bounds: Bounds = {
        minLon: Infinity,
        maxLon: -Infinity,
        minLat: Infinity,
        maxLat: -Infinity,
    };

    features.forEach((feature) => {
        walkCoords(feature.geometry?.coordinates, (lon, lat) => {
            if (lon < bounds.minLon) bounds.minLon = lon;
            if (lon > bounds.maxLon) bounds.maxLon = lon;
            if (lat < bounds.minLat) bounds.minLat = lat;
            if (lat > bounds.maxLat) bounds.maxLat = lat;
        });
    });

    if (!Number.isFinite(bounds.minLon)) {
        bounds.minLon = 0;
        bounds.maxLon = 1;
        bounds.minLat = 0;
        bounds.maxLat = 1;
    }

    const midLat = ((bounds.minLat + bounds.maxLat) / 2) * (Math.PI / 180);
    const cosMid = Math.max(Math.cos(midLat), 0.2);
    const lonSpan = bounds.maxLon - bounds.minLon || 1;
    const latSpan = bounds.maxLat - bounds.minLat || 1;
    const scale = MAP_WIDTH / (lonSpan * cosMid);
    const height = latSpan * scale;

    const project = (lon: number, lat: number): [number, number] => [
        (normalizeLon(lon) - bounds.minLon) * cosMid * scale,
        (bounds.maxLat - lat) * scale,
    ];

    const paths = features.map((feature) => {
        const geom = feature.geometry;
        const polygons: number[][][][] =
            geom?.type === 'Polygon'
                ? [(geom.coordinates as number[][][]) || []]
                : (geom?.coordinates as number[][][][]) || [];

        let d = '';
        polygons.forEach((polygon) => {
            (polygon || []).forEach((ring) => {
                (ring || []).forEach((point, index) => {
                    const [x, y] = project(point[0], point[1]);
                    d += `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)} `;
                });
                d += 'Z ';
            });
        });

        return {
            geoId: feature.properties?.geo_id,
            name: feature.properties?.name_ru || feature.properties?.name || '',
            d,
            centroid: centroidOfLargestPolygon(polygons, project),
        };
    });

    return {width: MAP_WIDTH, height, paths};
}

export function ChoroplethComponent({data, onLoad}: ChoroplethWidgetProps) {
    // На вход приходит виджет чарткита; поддерживаем и вариант, когда сразу приходит payload.
    const raw = data as unknown as (ChoroplethPayload & {data?: ChoroplethPayload}) | undefined;
    const payload: ChoroplethPayload | undefined =
        raw && Array.isArray((raw as ChoroplethPayload).features)
            ? (raw as ChoroplethPayload)
            : raw?.data;
    const features = payload?.features || [];
    const points = payload?.points || [];
    const scale = payload?.scale;
    const labelMode = payload?.labelMode || 'none';

    const containerRef = React.useRef<HTMLDivElement>(null);
    const [tooltip, setTooltip] = React.useState<{
        x: number;
        y: number;
        name: string;
        value: number | null;
    } | null>(null);

    const geometry = React.useMemo(() => prepareGeometry(features), [features]);

    const valueByGeoId = React.useMemo(() => {
        const map = new Map<string, number | null>();
        points.forEach((point) => map.set(point.geo_id, point.value));
        return map;
    }, [points]);

    const nameByGeoId = React.useMemo(() => {
        const map = new Map<string, string>();
        points.forEach((point) => map.set(point.geo_id, point.name));
        return map;
    }, [points]);

    React.useEffect(() => {
        onLoad?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const minColor = scale?.minColor || DEFAULT_MIN_COLOR;
    const maxColor = scale?.maxColor || DEFAULT_MAX_COLOR;
    const pieMinColor = scale?.pieMinColor || DEFAULT_PIE_MIN_COLOR;
    const pieMaxColor = scale?.pieMaxColor || DEFAULT_PIE_MAX_COLOR;
    const nullColor = scale?.nullColor || DEFAULT_NULL_COLOR;

    const fillFor = (geoId?: string): string => {
        if (!geoId || !valueByGeoId.has(geoId)) {
            return nullColor;
        }
        const value = valueByGeoId.get(geoId);
        if (value === null || value === undefined) {
            return nullColor;
        }
        const min = scale?.min ?? 0;
        const max = scale?.max ?? 1;
        const t = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0.5;
        return mixColor(minColor, maxColor, t);
    };

    // Заливка круговых диаграмм — по отдельному градиенту.
    const pieFillFor = (geoId?: string): string => {
        if (!geoId || !valueByGeoId.has(geoId)) {
            return nullColor;
        }
        const value = valueByGeoId.get(geoId);
        if (value === null || value === undefined) {
            return nullColor;
        }
        const min = scale?.min ?? 0;
        const max = scale?.max ?? 1;
        const t = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0.5;
        return mixColor(pieMinColor, pieMaxColor, t);
    };

    // Радиус «круговой диаграммы» (пузырька): площадь пропорциональна значению.
    const bubbleRadius = (value: number): number => {
        const min = scale?.min ?? 0;
        const max = scale?.max ?? 1;
        const t = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0.5;
        const minRadius = 4;
        const maxRadius = 26;
        return minRadius + (maxRadius - minRadius) * Math.sqrt(t);
    };

    const handleMouseMove = (event: React.MouseEvent, geoId?: string, name?: string) => {
        const container = containerRef.current;
        if (!container) {
            return;
        }
        const rect = container.getBoundingClientRect();
        // Название региона берём из гео-данных (например, «Кемеровская область»),
        // а не из исходного кода/номера региона, который может выглядеть как «title-…».
        const fallbackName = nameByGeoId.get(geoId || '') || geoId || '';
        setTooltip({
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
            name: cleanLabel(name || fallbackName),
            value: geoId && valueByGeoId.has(geoId) ? valueByGeoId.get(geoId)! : null,
        });
    };

    const formatValue = (value: number | null) =>
        value === null || value === undefined
            ? '—'
            : new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2}).format(value);

    return (
        <div
            ref={containerRef}
            style={{position: 'relative', width: '100%', height: '100%', overflow: 'hidden'}}
            onMouseLeave={() => setTooltip(null)}
        >
            <svg
                viewBox={`0 0 ${geometry.width} ${geometry.height}`}
                preserveAspectRatio="xMidYMid meet"
                style={{width: '100%', height: '100%', display: 'block'}}
            >
                {geometry.paths.map((path, index) => (
                    <path
                        key={`${path.geoId || path.name}-${index}`}
                        d={path.d}
                        fill={fillFor(path.geoId)}
                        fillRule="evenodd"
                        stroke="#ffffff"
                        strokeWidth={0.5}
                        style={{cursor: 'pointer'}}
                        onMouseMove={(event) => handleMouseMove(event, path.geoId, path.name)}
                    />
                ))}

                {/* Подписи со значением и/или «круговые диаграммы» в районе центра субъекта. */}
                {labelMode !== 'none' &&
                    geometry.paths.map((path, index) => {
                        if (!path.centroid || !path.geoId) {
                            return null;
                        }

                        const value = valueByGeoId.get(path.geoId);
                        if (value === null || value === undefined) {
                            return null;
                        }

                        const [cx, cy] = path.centroid;
                        const showValue = labelMode === 'value' || labelMode === 'both';
                        const showPie = labelMode === 'pie' || labelMode === 'both';

                        return (
                            <React.Fragment key={`marker-${path.geoId}-${index}`}>
                                {showPie && (
                                    <circle
                                        cx={cx}
                                        cy={cy}
                                        r={bubbleRadius(value)}
                                        fill={pieFillFor(path.geoId)}
                                        fillOpacity={0.85}
                                        stroke="#ffffff"
                                        strokeWidth={0.8}
                                        style={{pointerEvents: 'none'}}
                                    />
                                )}
                                {showValue && (
                                    <text
                                        x={cx}
                                        y={cy}
                                        textAnchor="middle"
                                        dominantBaseline="middle"
                                        fontSize={12}
                                        fontWeight={500}
                                        fill="#1a1a1a"
                                        stroke="#ffffff"
                                        strokeWidth={2.5}
                                        paintOrder="stroke"
                                        style={{pointerEvents: 'none'}}
                                    >
                                        {formatValue(value)}
                                    </text>
                                )}
                            </React.Fragment>
                        );
                    })}
            </svg>

            {tooltip && (
                <div
                    style={{
                        position: 'absolute',
                        left: tooltip.x + 12,
                        top: tooltip.y + 12,
                        pointerEvents: 'none',
                        background: 'rgba(0, 0, 0, 0.8)',
                        color: '#fff',
                        padding: '6px 10px',
                        borderRadius: 4,
                        fontSize: 12,
                        whiteSpace: 'nowrap',
                        zIndex: 10,
                    }}
                >
                    <div>{tooltip.name}</div>
                    <div>
                        {cleanLabel(payload?.name || 'value')}: {formatValue(tooltip.value)}
                    </div>
                </div>
            )}

            {scale && scale.min !== null && scale.max !== null && (
                <div
                    style={{
                        position: 'absolute',
                        right: 12,
                        bottom: 12,
                        background: 'rgba(255, 255, 255, 0.9)',
                        border: '1px solid #e0e0e0',
                        borderRadius: 4,
                        padding: '6px 10px',
                        fontSize: 11,
                        color: '#333',
                    }}
                >
                    <div style={{marginBottom: 4}}>{cleanLabel(payload?.name || 'value')}</div>
                    <div
                        style={{
                            width: 140,
                            height: 8,
                            background: `linear-gradient(to right, ${minColor}, ${maxColor})`,
                            borderRadius: 2,
                        }}
                    />
                    <div style={{display: 'flex', justifyContent: 'space-between', marginTop: 2}}>
                        <span>{formatValue(scale.min)}</span>
                        <span>{formatValue(scale.max)}</span>
                    </div>
                </div>
            )}
        </div>
    );
}
