import React from 'react';

import type {ChartKitPlugin} from '@gravity-ui/chartkit';

export const ChoroplethPlugin: ChartKitPlugin = {
    type: 'choropleth',
    renderer: React.lazy(() => import('./renderer/ChoroplethWidget')),
};

export type {ChoroplethWidgetData, ChoroplethWidgetProps, ChoroplethPayload} from './types';
