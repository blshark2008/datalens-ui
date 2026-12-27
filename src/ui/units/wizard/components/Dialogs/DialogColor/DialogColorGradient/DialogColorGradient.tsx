import React from 'react';

import {FormRow} from '@gravity-ui/components';
import {ArrowRightArrowLeft} from '@gravity-ui/icons';
import {
    Button,
    Checkbox,
    Flex,
    HelpMark,
    Icon,
    SegmentedRadioGroup as RadioButton,
    Select,
    TextInput,
} from '@gravity-ui/uikit';
import block from 'bem-cn-lite';
import {i18n} from 'i18n';
import type {DatalensGlobalState} from 'index';
import {connect} from 'react-redux';
import type {Dispatch} from 'redux';
import {bindActionCreators} from 'redux';
import type {Field, GradientPalettes} from 'shared';
import {DialogColorQa, GradientType, isMeasureValue} from 'shared';
import type {GradientState} from 'units/wizard/actions/dialogColor';
import {setDialogColorGradientState} from 'units/wizard/actions/dialogColor';
import {GradientPalettePreview} from 'units/wizard/components/GradientPalettePreview/GradientPalettePreview';

import {selectDefaultClientGradient} from 'ui';
import {NULLS_OPTIONS} from 'ui/units/wizard/constants/dialogColor';
import {selectAvailableClientGradients} from 'ui/units/wizard/selectors/gradient';

import {SelectOptionWithIcon} from '../../../../../../components/SelectComponents';
import {getGradientSelectorItems} from '../../../../utils/palette';
import {validateThresholds} from '../../../../utils/wizard';
import {GradientColorPicker} from '../GradientColorPicker/GradientColorPicker';

import './DialogColorGradient.scss';

const b = block('dialog-color-gradient');
const SHOW = 'show';
const HIDE = 'hide';
export const AUTO = 'auto';
const MANUAL = 'manual';
const TOOLTIP_DELAY_CLOSING = 250;
// Шаблонный градиент по умолчанию для круговых диаграмм.
const DEFAULT_PIE_GRADIENT = 'orange-yellow';

type StateProps = ReturnType<typeof mapStateToProps>;
type DispatchProps = ReturnType<typeof mapDispatchToProps>;

interface Props extends StateProps, DispatchProps {
    gradientState: GradientState;
    extra?: {
        polygonBorders?: boolean;
        allowCustomGradientColors?: boolean;
    };
    setGradientState: (newGradientState: Partial<GradientState>) => void;
    item: Field;
    canSetNullMode?: boolean;
}

class DialogColorGradientBody extends React.Component<Props> {
    _validateManualThresholds = ({
        leftThreshold = this.props.gradientState.leftThreshold,
        middleThreshold = this.props.gradientState.middleThreshold,
        rightThreshold = this.props.gradientState.rightThreshold,
    }) => {
        const {gradientMode} = this.props.gradientState;

        return validateThresholds({
            leftThreshold,
            rightThreshold,
            middleThreshold,
            pointsToValidate: gradientMode,
        });
    };

    getCurrentGradientPalette(gradients: GradientPalettes) {
        const {gradientPalette} = this.props.gradientState;
        return gradients[gradientPalette];
    }

    render() {
        const {
            gradientMode,
            gradientPalette,
            polygonBorders,
            reversed,
            thresholdsMode,
            leftThreshold,
            middleThreshold,
            rightThreshold,
            validationStatus,
            gradientMinColor,
            gradientMaxColor,
            gradientPiePalette,
            gradientPieReversed,
            gradientPieMinColor,
            gradientPieMaxColor,
        } = this.props.gradientState;
        const {extra = {}, item, gradients, canSetNullMode} = this.props;

        const currentPalette = this.getCurrentGradientPalette(gradients);
        const options = getGradientSelectorItems(gradients);

        if (!currentPalette) {
            return null;
        }

        const colors = [...currentPalette.colors];

        if (reversed) {
            colors.reverse();
        }

        // Отдельный шаблонный градиент для круговых диаграмм (пузырьков).
        const piePaletteId = gradientPiePalette || DEFAULT_PIE_GRADIENT;
        const piePalette = gradients[piePaletteId] || currentPalette;
        const pieColors = [...piePalette.colors];

        if (gradientPieReversed) {
            pieColors.reverse();
        }

        // Значения кастомных цветов градиента; по умолчанию — крайние цвета палитры.
        const customMinColor = gradientMinColor || colors[0];
        const customMaxColor = gradientMaxColor || colors[colors.length - 1];

        // Отдельный градиент для круговых диаграмм (пузырьков) карты регионов.
        const customPieMinColor = gradientPieMinColor || pieColors[0];
        const customPieMaxColor = gradientPieMaxColor || pieColors[pieColors.length - 1];

        const leftThresholdError = validationStatus?.left?.text;
        const middleThresholdError = validationStatus?.middle?.text;
        const rightThresholdError = validationStatus?.right?.text;

        return (
            <React.Fragment>
                <FormRow className={b('row')} label={i18n('wizard', 'label_gradient-type')}>
                    <RadioButton
                        size="m"
                        value={gradientMode}
                        onUpdate={(gradientType) => {
                            this.props.setGradientState({
                                gradientMode: gradientType,
                                gradientPalette: selectDefaultClientGradient(gradientType),
                            });
                        }}
                        qa={DialogColorQa.GradientType}
                    >
                        <RadioButton.Option value={GradientType.TWO_POINT}>
                            {i18n('wizard', 'label_2-point')}
                        </RadioButton.Option>
                        <RadioButton.Option value={GradientType.THREE_POINT}>
                            {i18n('wizard', 'label_3-point')}
                        </RadioButton.Option>
                    </RadioButton>
                </FormRow>
                {extra.polygonBorders && (
                    <FormRow className={b('row')} label={i18n('wizard', 'label_borders')}>
                        <RadioButton
                            size="m"
                            value={polygonBorders}
                            onChange={(event) => {
                                this.props.setGradientState({
                                    polygonBorders: event.target.value,
                                });
                            }}
                            qa="radio-buttons-polygon-borders"
                        >
                            <RadioButton.Option value={SHOW}>
                                {i18n('wizard', 'label_show')}
                            </RadioButton.Option>
                            <RadioButton.Option value={HIDE}>
                                {i18n('wizard', 'label_hide')}
                            </RadioButton.Option>
                        </RadioButton>
                    </FormRow>
                )}
                {!extra.allowCustomGradientColors && (
                    <Flex alignItems="center" className={b('row')}>
                        <div className={b('palette-select')}>
                            <Select
                                value={[gradientPalette]}
                                onUpdate={([gradientValue]) => {
                                    this.props.setGradientState({
                                        gradientPalette: gradientValue,
                                    });
                                }}
                                className={b('select')}
                                popupClassName={b('select-popup')}
                                options={options}
                                renderOption={(option) => {
                                    return <SelectOptionWithIcon option={option} />;
                                }}
                                renderSelectedOption={(option) => {
                                    return <SelectOptionWithIcon option={option} />;
                                }}
                            />
                        </div>
                        <GradientPalettePreview className={b('preview')} colors={colors} />
                        <Button
                            className={b('reverse-button')}
                            view="flat"
                            size="l"
                            onClick={() => {
                                this.props.setGradientState({
                                    reversed: !reversed,
                                });
                            }}
                        >
                            <Icon data={ArrowRightArrowLeft} width={24} />
                        </Button>
                    </Flex>
                )}
                {extra.allowCustomGradientColors && (
                    <React.Fragment>
                        {/* Раздел «Карта»: шаблонный градиент и крайние цвета заливки. */}
                        <div className={b('section')}>
                            <div className={b('section-title')}>
                                {i18n('wizard', 'label_visualization-choropleth')}
                            </div>
                            <div className={b('subsection-title')}>
                                {i18n('wizard', 'label_gradient')}
                            </div>
                            <Flex alignItems="center" className={b('row')}>
                                <div className={b('palette-select')}>
                                    <Select
                                        value={[gradientPalette]}
                                        onUpdate={([gradientValue]) => {
                                            this.props.setGradientState({
                                                gradientPalette: gradientValue,
                                            });
                                        }}
                                        className={b('select')}
                                        popupClassName={b('select-popup')}
                                        options={options}
                                        renderOption={(option) => {
                                            return <SelectOptionWithIcon option={option} />;
                                        }}
                                        renderSelectedOption={(option) => {
                                            return <SelectOptionWithIcon option={option} />;
                                        }}
                                    />
                                </div>
                                <GradientPalettePreview className={b('preview')} colors={colors} />
                                <Button
                                    className={b('reverse-button')}
                                    view="flat"
                                    size="l"
                                    onClick={() => {
                                        this.props.setGradientState({
                                            reversed: !reversed,
                                        });
                                    }}
                                >
                                    <Icon data={ArrowRightArrowLeft} width={24} />
                                </Button>
                            </Flex>
                            <div className={b('subsection-title')}>
                                {i18n('wizard', 'label_color-settings')}
                            </div>
                            <FormRow className={b('row')} label={i18n('wizard', 'label_min')}>
                                <GradientColorPicker
                                    value={customMinColor}
                                    colors={colors}
                                    onChange={(value) => {
                                        this.props.setGradientState({gradientMinColor: value});
                                    }}
                                    qa="choropleth-gradient-min-color"
                                />
                            </FormRow>
                            <FormRow className={b('row')} label={i18n('wizard', 'label_max')}>
                                <GradientColorPicker
                                    value={customMaxColor}
                                    colors={colors}
                                    onChange={(value) => {
                                        this.props.setGradientState({gradientMaxColor: value});
                                    }}
                                    qa="choropleth-gradient-max-color"
                                />
                            </FormRow>
                        </div>

                        {/* Раздел «Круговая диаграмма»: свой градиент и крайние цвета. */}
                        <div className={b('section')}>
                            <div className={b('section-title')}>
                                {i18n('wizard', 'label_visualization-pie')}
                            </div>
                            <div className={b('subsection-title')}>
                                {i18n('wizard', 'label_gradient')}
                            </div>
                            <Flex alignItems="center" className={b('row')}>
                                <div className={b('palette-select')}>
                                    <Select
                                        value={[piePaletteId]}
                                        onUpdate={([gradientValue]) => {
                                            this.props.setGradientState({
                                                gradientPiePalette: gradientValue,
                                            });
                                        }}
                                        className={b('select')}
                                        popupClassName={b('select-popup')}
                                        options={options}
                                        renderOption={(option) => {
                                            return <SelectOptionWithIcon option={option} />;
                                        }}
                                        renderSelectedOption={(option) => {
                                            return <SelectOptionWithIcon option={option} />;
                                        }}
                                    />
                                </div>
                                <GradientPalettePreview
                                    className={b('preview')}
                                    colors={pieColors}
                                />
                                <Button
                                    className={b('reverse-button')}
                                    view="flat"
                                    size="l"
                                    onClick={() => {
                                        this.props.setGradientState({
                                            gradientPieReversed: !gradientPieReversed,
                                        });
                                    }}
                                >
                                    <Icon data={ArrowRightArrowLeft} width={24} />
                                </Button>
                            </Flex>
                            <div className={b('subsection-title')}>
                                {i18n('wizard', 'label_color-settings')}
                            </div>
                            <FormRow className={b('row')} label={i18n('wizard', 'label_min')}>
                                <GradientColorPicker
                                    value={customPieMinColor}
                                    colors={pieColors}
                                    onChange={(value) => {
                                        this.props.setGradientState({gradientPieMinColor: value});
                                    }}
                                    qa="choropleth-gradient-pie-min-color"
                                />
                            </FormRow>
                            <FormRow className={b('row')} label={i18n('wizard', 'label_max')}>
                                <GradientColorPicker
                                    value={customPieMaxColor}
                                    colors={pieColors}
                                    onChange={(value) => {
                                        this.props.setGradientState({gradientPieMaxColor: value});
                                    }}
                                    qa="choropleth-gradient-pie-max-color"
                                />
                            </FormRow>
                        </div>
                    </React.Fragment>
                )}
                {!isMeasureValue(item) && (
                    <FormRow
                        className={b('row')}
                        label={
                            <Checkbox
                                className={b('thresholds-checkbox')}
                                size="m"
                                onChange={() => {
                                    this.props.setGradientState({
                                        thresholdsMode: thresholdsMode === AUTO ? MANUAL : AUTO,
                                    });
                                }}
                                checked={thresholdsMode === MANUAL}
                            >
                                <span>
                                    {i18n('wizard', 'label_thresholds')}
                                    <HelpMark
                                        popoverProps={{
                                            placement: ['bottom'],
                                            closeDelay: TOOLTIP_DELAY_CLOSING,
                                        }}
                                        className={b('hint-icon')}
                                    >
                                        <div className={b('hint-icon-tooltip')}>
                                            {i18n('wizard', 'label_tooltip-thresholds')}
                                        </div>
                                    </HelpMark>
                                </span>
                            </Checkbox>
                        }
                    >
                        {thresholdsMode === MANUAL && (
                            <div className={b('threshold-inputs-wrapper')}>
                                <div className={b('threshold-input')}>
                                    <TextInput
                                        type="number"
                                        pin="round-round"
                                        size="m"
                                        value={leftThreshold}
                                        validationState={leftThresholdError ? 'invalid' : undefined}
                                        errorMessage={leftThresholdError}
                                        errorPlacement="inside"
                                        onUpdate={(value) => {
                                            this.props.setGradientState({
                                                leftThreshold: value,
                                                validationStatus: this._validateManualThresholds({
                                                    leftThreshold: value,
                                                }),
                                            });
                                        }}
                                    />
                                </div>
                                {gradientMode === GradientType.THREE_POINT && (
                                    <div className={b('threshold-input')}>
                                        <TextInput
                                            type="number"
                                            size="m"
                                            pin="round-round"
                                            value={middleThreshold}
                                            validationState={
                                                middleThresholdError ? 'invalid' : undefined
                                            }
                                            errorMessage={middleThresholdError}
                                            errorPlacement="inside"
                                            onUpdate={(value) => {
                                                this.props.setGradientState({
                                                    middleThreshold: value,
                                                    validationStatus:
                                                        this._validateManualThresholds({
                                                            middleThreshold: value,
                                                        }),
                                                });
                                            }}
                                        />
                                    </div>
                                )}
                                <div className={b('threshold-input')}>
                                    <TextInput
                                        type="number"
                                        pin="round-round"
                                        size="m"
                                        value={rightThreshold}
                                        validationState={
                                            rightThresholdError ? 'invalid' : undefined
                                        }
                                        errorMessage={rightThresholdError}
                                        errorPlacement="inside"
                                        onUpdate={(value) => {
                                            this.props.setGradientState({
                                                rightThreshold: value,
                                                validationStatus: this._validateManualThresholds({
                                                    rightThreshold: value,
                                                }),
                                            });
                                        }}
                                    />
                                </div>
                            </div>
                        )}
                    </FormRow>
                )}
                {canSetNullMode && (
                    <FormRow className={b('row')} label={i18n('wizard', 'label_nulls')}>
                        <RadioButton
                            options={NULLS_OPTIONS}
                            value={this.props.gradientState.nullMode ?? NULLS_OPTIONS[0].value}
                            onUpdate={(nullMode) => {
                                this.props.setGradientState({
                                    nullMode,
                                });
                            }}
                        />
                    </FormRow>
                )}
            </React.Fragment>
        );
    }
}

const mapStateToProps = (state: DatalensGlobalState) => {
    return {
        gradients: selectAvailableClientGradients(
            state,
            state.wizard.dialogColor.gradientState.gradientMode,
        ),
    };
};

const mapDispatchToProps = (dispatch: Dispatch) => {
    return {
        actions: bindActionCreators(
            {
                setDialogColorGradientState,
            },
            dispatch,
        ),
    };
};

export default connect(mapStateToProps, mapDispatchToProps)(DialogColorGradientBody);
