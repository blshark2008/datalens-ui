import React from 'react';

import type {ChoroplethWidgetProps} from '../types';

import {ChoroplethComponent} from './ChoroplethComponent';

const ChoroplethWidget = React.forwardRef<unknown, ChoroplethWidgetProps>(
    function ChoroplethWidgetInner(props, _ref) {
        return <ChoroplethComponent {...props} />;
    },
);

export default ChoroplethWidget;
