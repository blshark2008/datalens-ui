import type {DatalensGlobalState} from 'index';

export const selectLogin = (state: DatalensGlobalState) => state.auth.signin.login;
export const selectPassword = (state: DatalensGlobalState) => state.auth.signin.password;

export const selectTwoFactorRequired = (state: DatalensGlobalState) =>
    state.auth.signin.twoFactorRequired;
export const selectTwoFactorConfigured = (state: DatalensGlobalState) =>
    state.auth.signin.twoFactorConfigured;
export const selectTwoFactorSetup = (state: DatalensGlobalState) => state.auth.signin.twoFactorSetup;
export const selectTwoFactorCode = (state: DatalensGlobalState) => state.auth.signin.twoFactorCode;
export const selectIsTwoFactorLoading = (state: DatalensGlobalState) =>
    state.auth.signin.isTwoFactorLoading;

export const selectFormData = (state: DatalensGlobalState) => state.auth.signin;
