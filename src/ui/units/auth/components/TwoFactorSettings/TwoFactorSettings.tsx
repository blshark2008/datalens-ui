import * as React from 'react';

import {Alert, Button, Flex, Switch, Text} from '@gravity-ui/uikit';
import {I18n} from 'i18n';
import type {TwoFactorStatus} from 'shared/schema/auth/types/users';
import {getSdk} from 'ui/libs/schematic-sdk';

const i18n = I18n.keyset('auth.user-profile.view');

interface TwoFactorSettingsProps {
    userId?: string;
    isOwnProfile?: boolean;
}

export function TwoFactorSettings({userId, isOwnProfile}: TwoFactorSettingsProps) {
    const [status, setStatus] = React.useState<TwoFactorStatus | null>(null);
    const [isLoading, setIsLoading] = React.useState(false);
    const [loadError, setLoadError] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);

    const isOwn = Boolean(isOwnProfile) || !userId;

    const loadStatus = React.useCallback(async () => {
        setIsLoading(true);
        setLoadError(false);
        setError(null);

        try {
            const sdk = getSdk().sdk;
            const data = isOwn
                ? await sdk.auth.getMyTwoFactorStatus()
                : await sdk.auth.getUserTwoFactorStatus({userId: userId as string});
            setStatus(data);
        } catch (err) {
            if (!getSdk().sdk.isCancel(err)) {
                setLoadError(true);
            }
        } finally {
            setIsLoading(false);
        }
    }, [isOwn, userId]);

    React.useEffect(() => {
        loadStatus();
    }, [loadStatus]);

    const handleToggle = React.useCallback(
        async (enabled: boolean) => {
            setIsLoading(true);
            setError(null);

            try {
                const sdk = getSdk().sdk;
                if (isOwn) {
                    if (enabled) {
                        await sdk.auth.enableMyTwoFactor();
                    } else {
                        await sdk.auth.disableMyTwoFactor();
                    }
                } else if (enabled) {
                    await sdk.auth.enableUserTwoFactor({userId: userId as string});
                } else {
                    await sdk.auth.disableUserTwoFactor({userId: userId as string});
                }
                await loadStatus();
            } catch (err) {
                if (!getSdk().sdk.isCancel(err)) {
                    setError(i18n('label_two-factor-error'));
                }
            } finally {
                setIsLoading(false);
            }
        },
        [isOwn, userId, loadStatus],
    );

    if (loadError) {
        return (
            <Flex direction="column" gap={3}>
                <Alert theme="warning" message={i18n('label_two-factor-load-error')} />
                <Flex gap={2}>
                    <Button onClick={loadStatus} loading={isLoading}>
                        {i18n('action_two-factor-retry')}
                    </Button>
                </Flex>
            </Flex>
        );
    }

    return (
        <Flex direction="column" gap={3}>
            {error && <Alert theme="danger" message={error} />}

            <Flex alignItems="center" gap={2}>
                <Switch
                    checked={Boolean(status?.enabled)}
                    disabled={isLoading || !status}
                    onUpdate={handleToggle}
                />
                <Text>
                    {status?.enabled
                        ? i18n('label_two-factor-enabled')
                        : i18n('label_two-factor-disabled')}
                </Text>
            </Flex>

            <Text color="secondary">
                {isOwn
                    ? i18n('label_two-factor-toggle-hint')
                    : i18n('label_two-factor-toggle-hint-other')}
            </Text>
        </Flex>
    );
}
