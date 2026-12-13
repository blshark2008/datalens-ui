import type {DatalensGlobalState} from 'index';
import type {ThunkDispatch} from 'redux-thunk';
import type {TwoFactorSetup} from 'shared/schema/auth-schema/auth/types';
import type {Unionize} from 'utility-types';

import {RELOADED_URL_QUERY} from '../../../../../shared/components/auth/constants/url';
import logger from '../../../../libs/logger';
import type {SdkError} from '../../../../libs/schematic-sdk';
import {getSdk, isSdkError} from '../../../../libs/schematic-sdk';
import {showToast} from '../../../../store/actions/toaster';
import {UPDATE_FORM_VALUES, UPDATE_TWO_FACTOR_STATE} from '../constants/signin';

type UpdateFormValuesAction = {
    type: typeof UPDATE_FORM_VALUES;
    payload: Unionize<{password: string; login: string}>;
};
export const updateFormValues = (
    payload: UpdateFormValuesAction['payload'],
): UpdateFormValuesAction => ({
    type: UPDATE_FORM_VALUES,
    payload,
});

type TwoFactorStatePayload = {
    twoFactorRequired?: boolean;
    twoFactorConfigured?: boolean;
    twoFactorToken?: string;
    twoFactorCode?: string;
    twoFactorSetup?: TwoFactorSetup | null;
    isTwoFactorLoading?: boolean;
};

type UpdateTwoFactorStateAction = {
    type: typeof UPDATE_TWO_FACTOR_STATE;
    payload: TwoFactorStatePayload;
};
export const updateTwoFactorState = (
    payload: UpdateTwoFactorStateAction['payload'],
): UpdateTwoFactorStateAction => ({
    type: UPDATE_TWO_FACTOR_STATE,
    payload,
});

const redirectToRethPath = (getState: () => DatalensGlobalState) => {
    const {rethPath} = getState().auth.common;
    const url = new URL(rethPath || window.location.origin);
    url.searchParams.delete(RELOADED_URL_QUERY);
    window.location.href = url.toString();
};

export const submitSigninForm = ({onError}: {onError?: (error: SdkError) => void}) => {
    return (dispatch: SigninDispatch, getState: () => DatalensGlobalState) => {
        const {sdk} = getSdk();
        const {login, password} = getState().auth.signin;

        const preparedLogin = login.trim();

        return sdk.auth.auth
            .signin({
                login: preparedLogin,
                password,
            })
            .then(async (response) => {
                // Пароль верный, но требуется второй фактор.
                if (response?.twoFactorRequired && response.twoFactorToken) {
                    const twoFactorConfigured = response.twoFactorConfigured ?? true;

                    dispatch(
                        updateTwoFactorState({
                            twoFactorRequired: true,
                            twoFactorConfigured,
                            twoFactorToken: response.twoFactorToken,
                            twoFactorCode: '',
                            twoFactorSetup: null,
                        }),
                    );

                    // Если приложение ещё не привязано — запрашиваем QR-код для привязки.
                    if (!twoFactorConfigured) {
                        const setup = await sdk.auth.auth.startTwoFactorSetup({
                            twoFactorToken: response.twoFactorToken,
                        });
                        dispatch(updateTwoFactorState({twoFactorSetup: setup}));
                    }
                    return;
                }

                redirectToRethPath(getState);
            })
            .catch((error) => {
                if (!sdk.isCancel(error)) {
                    logger.logError('auth/signin failed', error);

                    if (isSdkError(error)) {
                        onError?.(error);
                        return;
                    }

                    dispatch(
                        showToast({
                            title: error.message,
                            error,
                        }),
                    );
                }
            });
    };
};

export const submitTwoFactorForm = ({onError}: {onError?: (error: SdkError) => void}) => {
    return (dispatch: SigninDispatch, getState: () => DatalensGlobalState) => {
        const {sdk} = getSdk();
        const {twoFactorToken, twoFactorCode, twoFactorConfigured} = getState().auth.signin;
        const code = twoFactorCode.trim();

        dispatch(updateTwoFactorState({isTwoFactorLoading: true}));

        const request = twoFactorConfigured
            ? sdk.auth.auth.verifyTwoFactor({twoFactorToken, code})
            : sdk.auth.auth.confirmTwoFactorSetup({twoFactorToken, code});

        return request
            .then(() => {
                redirectToRethPath(getState);
            })
            .catch((error) => {
                if (!sdk.isCancel(error)) {
                    logger.logError('auth/verifyTwoFactor failed', error);

                    if (isSdkError(error)) {
                        onError?.(error);
                        return;
                    }

                    dispatch(
                        showToast({
                            title: error.message,
                            error,
                        }),
                    );
                }
            })
            .finally(() => {
                dispatch(updateTwoFactorState({isTwoFactorLoading: false}));
            });
    };
};

type SigninDispatch = ThunkDispatch<DatalensGlobalState, void, SigninAction>;

export type SigninAction = UpdateFormValuesAction | UpdateTwoFactorStateAction;
