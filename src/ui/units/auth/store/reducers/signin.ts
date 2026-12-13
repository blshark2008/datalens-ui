import type {TwoFactorSetup} from 'shared/schema/auth-schema/auth/types';

import type {SigninAction} from '../actions/signin';
import {UPDATE_FORM_VALUES, UPDATE_TWO_FACTOR_STATE} from '../constants/signin';

interface SigninState {
    login: string;
    password: string;
    twoFactorRequired: boolean;
    twoFactorConfigured: boolean;
    twoFactorToken: string;
    twoFactorCode: string;
    twoFactorSetup: TwoFactorSetup | null;
    isTwoFactorLoading: boolean;
}

const initialState: SigninState = {
    login: '',
    password: '',
    twoFactorRequired: false,
    twoFactorConfigured: true,
    twoFactorToken: '',
    twoFactorCode: '',
    twoFactorSetup: null,
    isTwoFactorLoading: false,
};

export const signinReducer = (state: SigninState = initialState, action: SigninAction) => {
    switch (action.type) {
        case UPDATE_FORM_VALUES: {
            return {
                ...state,
                ...action.payload,
            };
        }
        case UPDATE_TWO_FACTOR_STATE: {
            return {
                ...state,
                ...action.payload,
            };
        }
        default: {
            return state;
        }
    }
};
