import type {ColorPalette, Palette, ServerColorsConfig} from '../../../../../../../../shared';
import {
    GradientType,
    TWO_POINT_DEFAULT_ID,
    selectAvailableGradientsColors,
} from '../../../../../../../../shared';
import {selectServerPalette} from '../../../../../../../constants';
import type {ChartColorsConfig} from '../../../types';

type GetChartColorsArgs = {
    colorsConfig?: ServerColorsConfig;
    loadedColorPalettes: Record<string, ColorPalette>;
    availablePalettes: Record<string, Palette>;
    defaultColorPaletteId: string;
};

export const getChartColorsConfig = ({
    colorsConfig = {},
    loadedColorPalettes,
    availablePalettes,
    defaultColorPaletteId,
}: GetChartColorsArgs): ChartColorsConfig => {
    const fallbackColors = selectServerPalette({
        palette: colorsConfig.palette,
        availablePalettes,
        customColorPalettes: loadedColorPalettes,
        defaultColorPaletteId,
    });

    const fallbackGradientColors = selectAvailableGradientsColors(
        (colorsConfig.gradientMode as GradientType | undefined) || GradientType.TWO_POINT,
        colorsConfig.gradientPalette || TWO_POINT_DEFAULT_ID,
    );

    let colors: string[] = fallbackColors;
    let gradientColors: string[] = fallbackGradientColors;
    let gradientPieColors: string[] | undefined;

    if (colorsConfig.gradientPalette) {
        gradientColors =
            loadedColorPalettes[colorsConfig.gradientPalette]?.colors || fallbackGradientColors;
    }

    // Отдельный градиент для круговых диаграмм (пузырьков) карты регионов.
    if (colorsConfig.gradientPiePalette) {
        const fallbackPieGradientColors = selectAvailableGradientsColors(
            (colorsConfig.gradientMode as GradientType | undefined) || GradientType.TWO_POINT,
            colorsConfig.gradientPiePalette,
        );

        gradientPieColors =
            loadedColorPalettes[colorsConfig.gradientPiePalette]?.colors ||
            fallbackPieGradientColors;
    }

    if (colorsConfig.palette) {
        colors = loadedColorPalettes[colorsConfig.palette]?.colors || fallbackColors;
    }

    return {
        ...colorsConfig,
        colors,
        gradientColors,
        gradientPieColors,
        loadedColorPalettes,
        availablePalettes,
    };
};
