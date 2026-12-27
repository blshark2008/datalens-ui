import React from 'react';

import {Button, Popup} from '@gravity-ui/uikit';
import block from 'bem-cn-lite';

import {PaletteWithCustomColor} from '../PaletteWithCustomColor/PaletteWithCustomColor';

import './GradientColorPicker.scss';

const b = block('gradient-color-picker');

type Props = {
    value: string;
    colors: string[];
    onChange: (color: string) => void;
    qa?: string;
};

/**
 * Поле выбора цвета с окном: по клику открывается попап с палитрой цветов
 * и возможностью задать произвольный цвет.
 */
export const GradientColorPicker: React.FC<Props> = ({value, colors, onChange, qa}) => {
    const anchorRef = React.useRef<HTMLButtonElement>(null);
    const [open, setOpen] = React.useState(false);

    return (
        <div className={b()}>
            <Button
                ref={anchorRef}
                view="outlined"
                size="m"
                qa={qa}
                onClick={() => setOpen((prevOpen) => !prevOpen)}
            >
                <span className={b('swatch')} style={{backgroundColor: value}} />
            </Button>
            <Popup
                open={open}
                anchorElement={anchorRef.current}
                placement="bottom-start"
                onOpenChange={(nextOpen) => setOpen(nextOpen)}
            >
                <div className={b('popup')}>
                    <PaletteWithCustomColor
                        colorsList={colors}
                        currentMountedColor={value}
                        onPaletteItemClick={(color) => onChange(color)}
                    />
                </div>
            </Popup>
        </div>
    );
};

export default GradientColorPicker;
