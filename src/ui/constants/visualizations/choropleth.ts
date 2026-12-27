import {GeoPolygons, SquareHashtag} from '@gravity-ui/icons';
import type {Field, GraphShared} from 'shared';
import {WizardVisualizationId} from 'shared';
import {prepareFieldToMeasureTransformation} from 'units/wizard/utils/visualization';

import {ITEM_TYPES, PRIMITIVE_DATA_TYPES} from '../misc';

import {prepareFieldToDimensionTransformation} from './utils';

/**
 * Контурная карта регионов России (choropleth).
 *
 * Плейсхолдеры:
 *  - «Регион» — измерение с названием/кодом региона;
 *  - «Мера»   — показатель, задающий заливку региона по цветовой шкале.
 */
export const CHOROPLETH_VISUALIZATION: GraphShared['visualization'] = {
    id: WizardVisualizationId.Choropleth,
    type: 'choropleth',
    name: 'label_visualization-choropleth',
    iconProps: {id: 'visGeolayers', width: '24'},
    allowColors: true,
    checkAllowedDesignItems: ({item}: {item: Field}) => ITEM_TYPES.MEASURES_AND_PSEUDO.has(item.type),
    allowLabels: true,
    checkAllowedLabels: (item: Field) => ITEM_TYPES.MEASURES_AND_PSEUDO.has(item.type),
    allowFilters: true,
    placeholders: [
        {
            allowedTypes: ITEM_TYPES.DIMENSIONS_AND_PSEUDO,
            allowedDataTypes: PRIMITIVE_DATA_TYPES,
            id: 'region',
            type: 'dimensions',
            title: 'section_region',
            iconProps: {data: GeoPolygons},
            items: [],
            required: true,
            capacity: 1,
            transform: prepareFieldToDimensionTransformation,
        },
        {
            allowedTypes: ITEM_TYPES.DIMENSIONS_AND_MEASURES,
            allowedFinalTypes: ITEM_TYPES.MEASURES,
            allowedDataTypes: PRIMITIVE_DATA_TYPES,
            id: 'measures',
            type: 'measures',
            title: 'section_measures',
            iconProps: {data: SquareHashtag},
            items: [],
            required: true,
            capacity: 1,
            transform: prepareFieldToMeasureTransformation,
        },
    ],
};
