import {AuthHeader, SET_COOKIE_HEADER} from '../../../constants';
import {createAction} from '../../gateway-utils';

import type {
    ConfirmTwoFactorSetupArgs,
    SigninArgs,
    SigninResponse,
    SignupArgs,
    SuccessResponse,
    TwoFactorSetup,
    TwoFactorTokenArgs,
    VerifyTwoFactorArgs,
} from './types';

export const actions = {
    refreshTokens: createAction<undefined, undefined>({
        method: 'POST',
        proxyHeaders: [AuthHeader.Cookie],
        proxyResponseHeaders: [SET_COOKIE_HEADER],
        path: () => '/refresh',
    }),
    signin: createAction<SigninResponse, SigninArgs>({
        method: 'POST',
        proxyResponseHeaders: [SET_COOKIE_HEADER],
        path: () => '/signin',
        params: ({login, password}, headers) => ({
            body: {login, password},
            headers,
        }),
    }),
    verifyTwoFactor: createAction<SuccessResponse, VerifyTwoFactorArgs>({
        method: 'POST',
        proxyResponseHeaders: [SET_COOKIE_HEADER],
        path: () => '/signin/2fa',
        params: ({twoFactorToken, code}, headers) => ({
            body: {twoFactorToken, code},
            headers,
        }),
    }),
    startTwoFactorSetup: createAction<TwoFactorSetup, TwoFactorTokenArgs>({
        method: 'POST',
        proxyResponseHeaders: [SET_COOKIE_HEADER],
        path: () => '/signin/2fa/setup',
        params: ({twoFactorToken}, headers) => ({
            body: {twoFactorToken},
            headers,
        }),
    }),
    confirmTwoFactorSetup: createAction<SuccessResponse, ConfirmTwoFactorSetupArgs>({
        method: 'POST',
        proxyResponseHeaders: [SET_COOKIE_HEADER],
        path: () => '/signin/2fa/setup/confirm',
        params: ({twoFactorToken, code}, headers) => ({
            body: {twoFactorToken, code},
            headers,
        }),
    }),
    signup: createAction<undefined, SignupArgs>({
        method: 'POST',
        proxyResponseHeaders: [SET_COOKIE_HEADER],
        path: () => '/signup',
        params: ({login, password, firstName, lastName, email}, headers) => ({
            body: {login, password, firstName, lastName, email},
            headers,
        }),
    }),
    logout: createAction<undefined, undefined>({
        method: 'GET',
        proxyHeaders: [AuthHeader.Cookie],
        proxyResponseHeaders: [SET_COOKIE_HEADER],
        path: () => '/logout',
    }),
};
