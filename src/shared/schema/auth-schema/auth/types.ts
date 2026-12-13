export type SigninArgs = {
    login: string;
    password: string;
};

export type SigninResponse = {
    done?: boolean;
    twoFactorRequired?: boolean;
    twoFactorConfigured?: boolean;
    twoFactorToken?: string;
};

export type VerifyTwoFactorArgs = {
    twoFactorToken: string;
    code: string;
};

export type TwoFactorTokenArgs = {
    twoFactorToken: string;
};

export type ConfirmTwoFactorSetupArgs = {
    twoFactorToken: string;
    code: string;
};

export type TwoFactorSetup = {
    secret: string;
    otpauthUri: string;
    qrCodeDataUrl: string;
};

export type SuccessResponse = {
    done: boolean;
};

export type SignupArgs = {
    login: string;
    email: string;
    firstName: string;
    lastName: string;
    password: string;
};
