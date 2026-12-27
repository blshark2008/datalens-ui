export type ChoroplethFeature = {
    type: 'Feature';
    id?: string;
    properties: {
        geo_id?: string;
        name?: string;
        name_ru?: string;
        name_en?: string;
        iso_3166_2?: string;
        hasc?: string;
        [key: string]: unknown;
    };
    geometry: {
        type: 'Polygon' | 'MultiPolygon' | string;
        coordinates: unknown;
    };
};

export type ChoroplethPoint = {
    geo_id: string;
    value: number | null;
    name: string;
};

export type ChoroplethScale = {
    min: number | null;
    max: number | null;
    minColor: string;
    maxColor: string;
    // Отдельный градиент для круговых диаграмм (пузырьков).
    pieMinColor?: string;
    pieMaxColor?: string;
    nullColor: string;
};

export type ChoroplethLabelMode = 'none' | 'value' | 'pie' | 'both';

export type ChoroplethPayload = {
    name: string;
    features: ChoroplethFeature[];
    points: ChoroplethPoint[];
    scale: ChoroplethScale;
    labelMode?: ChoroplethLabelMode;
};

export type ChoroplethWidgetData = {
    data?: ChoroplethPayload;
    config?: Record<string, unknown>;
    libraryConfig?: Record<string, unknown>;
    [key: string]: unknown;
};

export type ChoroplethWidgetProps = {
    id: string;
    data: ChoroplethWidgetData;
    onLoad?: (data?: unknown) => void;
    onRender?: () => void;
    onChartLoad?: (data?: unknown) => void;
};
