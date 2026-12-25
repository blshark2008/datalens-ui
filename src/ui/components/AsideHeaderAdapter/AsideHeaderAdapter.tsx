import React from 'react';

import {CircleQuestion, Gear, Sliders, FileArrowUp, LayoutCellsLarge} from '@gravity-ui/icons';

import type {AsideHeaderProps, MenuItem, TopAlertProps} from '@gravity-ui/navigation';
import {AsideHeader, FooterItem} from '@gravity-ui/navigation';
import type {IconData} from '@gravity-ui/uikit';
import {Dialog, List, Text} from '@gravity-ui/uikit';
import block from 'bem-cn-lite';
import {I18n, i18n as baseI18n} from 'i18n';
import {useDispatch, useSelector} from 'react-redux';
import {Link, useLocation} from 'react-router-dom';
import {DlNavigationQA, Feature} from 'shared';
import {DL} from 'ui/constants';
import {closeDialog, openDialog} from 'ui/store/actions/dialog';
import {
    selectAsideHeaderIsCompact,
    selectAsideHeaderIsHidden,
} from 'ui/store/selectors/asideHeader';
import {isEnabledFeature} from 'ui/utils/isEnabledFeature';

import {setAsideHeaderData, updateAsideHeaderIsCompact} from '../../store/actions/asideHeader';
import type {AsideHeaderData} from '../../store/typings/asideHeader';
import {UserAvatar} from '../UserMenu/UserAvatar';
import {UserMenu} from '../UserMenu/UserMenu';

import type {LogoTextProps} from './LogoText/LogoText';
import {LogoText} from './LogoText/LogoText';
import {Settings as SettingsPanel} from './Settings/Settings';
import {DIALOG_RELEASE_VERSION} from './VersionDialog/VersionDialog';
import {ASIDE_HEADER_LOGO_ICON_SIZE} from './constants';

import iconCollection from '../../assets/icons/mono-collection.svg';
import defaultLogoIcon from '../../assets/icons/os-logo.svg';

import './AsideHeaderAdapter.scss';

const b = block('dl-aside-header');
const i18n = I18n.keyset('component.aside-header.view');

const COLLECTIONS_PATH = '/collections';
const SERVICE_SETTINGS_PATH = '/settings';
const DATA_LOADER_PATH = '/data-loader';
const PLANS_PATH = '/plans';

const FOOTER_ITEM_DEFAULT_SIZE = 18;
const PROMO_SITE_DOMAIN = 'https://datalens.ru/opensource';
const PROMO_DOC_PATH = '/docs';
const GITHUB_URL = 'https://github.com/datalens-tech/datalens';

export const DOCUMENTATION_LINK =
    DL.DOCS_URL || `${PROMO_SITE_DOMAIN}${PROMO_DOC_PATH}/${DL.USER_LANG}/`;

export const ITEMS_NAVIGATION_DEFAULT_SIZE = 18;

export type AsideHeaderAdapterProps = {
    renderContent?: AsideHeaderProps['renderContent'];
    logoIcon?: IconData;
    logoTextProps?: LogoTextProps & {ref?: React.RefObject<HTMLDivElement>};
    collapseButtonWrapper?: AsideHeaderProps['collapseButtonWrapper'];
    customMenuItems?: MenuItem[];
    logoWrapperRef?: React.RefObject<HTMLAnchorElement>;
    asideRef?: React.RefObject<HTMLDivElement>;
};



enum Panel {
    Settings = 'settings',
}

enum PopupName {
    Main = 'main',
    Account = 'account',
}

export const getLinkWrapper = (node: React.ReactNode, path: string) => {
    return (
        <Link to={path} className={b('item-link')} data-qa={DlNavigationQA.AsideMenuItem}>
            <div className={b('item-wrap')}>{node}</div>
        </Link>
    );
};

type DocsItem = {
    text: React.ReactNode;
    hint?: string;
    url?: string;
    onClick?: () => void;
    itemWrapper?: (item: DocsItem) => React.ReactNode;
};

export type HelpMenuItem = {
    id: string;
    title: string;
    url?: string;
    content?: string;
};

export const DEFAULT_HELP_ITEMS: HelpMenuItem[] = [
    {id: 'github', title: i18n('label_github'), url: GITHUB_URL},
    {id: 'about', title: i18n('label_about')},
    {id: 'docs', title: i18n('label_docs'), url: DOCUMENTATION_LINK},
];

const renderDocsItem = (item: DocsItem) => {
    const {text, url, hint, itemWrapper, onClick} = item;
    const title = hint ?? (typeof text === 'string' ? text : undefined);
    if (typeof itemWrapper === 'function') {
        return itemWrapper(item);
    } else if (onClick) {
        return (
            <span className={b('docs-link')} onClick={onClick} role="button" tabIndex={0}>
                {text}
            </span>
        );
    } else if (url) {
        return (
            <a
                className={b('docs-link')}
                rel="noopener noreferrer"
                target="_blank"
                href={url}
                title={title}
            >
                {text}
            </a>
        );
    } else if (hint) {
        return <span title={hint}>{text}</span>;
    } else {
        return text;
    }
};

export const AsideHeaderAdapter = ({
    renderContent,
    logoIcon,
    logoTextProps,
    collapseButtonWrapper,
    customMenuItems,
    logoWrapperRef,
    asideRef,
}: AsideHeaderAdapterProps) => {
    const dispatch = useDispatch();
    const {pathname} = useLocation();
    const isCompact = useSelector(selectAsideHeaderIsCompact);
    const isHidden = useSelector(selectAsideHeaderIsHidden);

	const [userDashboards, setUserDashboards] = React.useState<
		Array<{entry_id: string; key: string; name: string; access_level: string}>
	>([]);


	React.useEffect(() => {
		if (!DL.IS_NATIVE_AUTH_ADMIN) {
			(async () => {
				try {
					const usersRes = await fetch('/api/internal/v1/all-users', {
						credentials: 'include',
					});
					if (!usersRes.ok) return;
					const users = await usersRes.json();
					const userLogin = (DL.USER as any)?.login;
					const currentUser = users.find((u: any) => u.login === userLogin);
					if (!currentUser) return;

					const dashRes = await fetch(
						`/api/internal/v1/my-dashboards?userId=${currentUser.user_id}`,
						{credentials: 'include'},
					);
					if (!dashRes.ok) return;
					const data = await dashRes.json();
					setUserDashboards(data);
				} catch (e) {
					console.error('Failed to load dashboards for menu:', e);
				}
			})();
		}
	}, []);

			 const [helpItems, setHelpItems] = React.useState<HelpMenuItem[]>(DEFAULT_HELP_ITEMS);

			 React.useEffect(() => {
			     (async () => {
			         try {
			             const res = await fetch('/api/v1/app-settings/help-config', {
			                 credentials: 'include',
			             });
			             if (!res.ok) return;
			             const data = await res.json();
			             const items: HelpMenuItem[] = Array.isArray(data?.result?.items)
			                 ? data.result.items
			                 : [];
			             if (items.length) {
			                 setHelpItems(items);
			             }
			         } catch (e) {
			             // используем пункты помощи по умолчанию
			         }
			     })();
			 }, []);

			 const [openedHelpItem, setOpenedHelpItem] = React.useState<HelpMenuItem | null>(null);

			 const [visiblePanel, setVisiblePanel] = React.useState<Panel>();
    const [currentPopup, setCurrentPopup] = React.useState<PopupName | null>(null);

    const renderAsideHeaderContent = React.useCallback(
        (asideHeaderData: AsideHeaderData) => {
            // Cause it's dispatch moving it to next tick to prevent render race warnings
            window.requestAnimationFrame(() => {
                dispatch(setAsideHeaderData(asideHeaderData));
            });

            return renderContent?.(asideHeaderData);
        },
        [renderContent, dispatch],
    );

    const onChangeCompact = React.useCallback(
        (compact: boolean) => {
            dispatch(updateAsideHeaderIsCompact(compact));
        },
        [dispatch],
    );

    const handleClosePanel = React.useCallback(() => {
        setVisiblePanel(undefined);
    }, []);

    const isReadOnly = isEnabledFeature(Feature.ReadOnlyMode);
    const topAlert: TopAlertProps | undefined = isReadOnly
        ? {
              message: baseI18n('common.read-only', 'toast_editing-warning'),
          }
        : undefined;

	const menuItems: MenuItem[] = React.useMemo(() => {
		const isAdmin = DL.IS_NATIVE_AUTH_ADMIN;

		const adminItems: MenuItem[] = [
			{
				id: 'collections',
				title: i18n('label_collections'),
				icon: LayoutCellsLarge,
				iconSize: 16,
				current: pathname.includes(COLLECTIONS_PATH),
				itemWrapper: (params, makeItem) =>
					getLinkWrapper(makeItem(params), COLLECTIONS_PATH),
			},
			{
				id: 'data-loader',
				title: 'Загрузка данных',
				icon: FileArrowUp,
				iconSize: ITEMS_NAVIGATION_DEFAULT_SIZE,
				current: pathname.includes(DATA_LOADER_PATH),
				itemWrapper: (params, makeItem) =>
					getLinkWrapper(makeItem(params), DATA_LOADER_PATH),
			},
			{
				id: 'plans',
				title: 'Установление планов',
				icon: FileArrowUp,
				iconSize: ITEMS_NAVIGATION_DEFAULT_SIZE,
				current: pathname.includes(PLANS_PATH),
				itemWrapper: (params, makeItem) =>
					getLinkWrapper(makeItem(params), PLANS_PATH),
			},
			{
				id: 'hand-data',
				title: 'Внесение ручных данных',
				icon: FileArrowUp,
				iconSize: ITEMS_NAVIGATION_DEFAULT_SIZE,
				current: pathname.includes('/hand-data'),
				itemWrapper: (params, makeItem) =>
					getLinkWrapper(makeItem(params), '/hand-data'),
			},
			{
				id: 'settings',
				title: i18n('switch_service-settings'),
				icon: Sliders,
				iconSize: ITEMS_NAVIGATION_DEFAULT_SIZE,
				current: pathname.includes(SERVICE_SETTINGS_PATH),
				itemWrapper: (params, makeItem) =>
					getLinkWrapper(makeItem(params), SERVICE_SETTINGS_PATH),
			},
		];

		const userItems: MenuItem[] = [
			{
				id: 'dashboards-list',
				title: 'Дашборды',
				icon: iconCollection,
				iconSize: 16,
				current: pathname.includes('/dashboards-list'),
				itemWrapper: (params, makeItem) =>
					getLinkWrapper(makeItem(params), '/dashboards-list'),
			},

			...userDashboards.map<MenuItem>((d) => ({
				id: `dashboard-${d.entry_id}`,
				title: d.name,
				icon: LayoutCellsLarge,
				iconSize: ITEMS_NAVIGATION_DEFAULT_SIZE,
				current: pathname === `/${d.key}`,
				itemWrapper: (params, makeItem) =>
					getLinkWrapper(makeItem(params), `/${d.key}`),
			})),

		];

		return isAdmin ? [...adminItems, ...(customMenuItems || [])] : userItems;
	}, [pathname, customMenuItems, userDashboards]);

	
    const panelItems = React.useMemo(
        () => [
            {
                id: Panel.Settings,
                content: <SettingsPanel />,
                visible: visiblePanel === Panel.Settings,
            },
        ],
        [visiblePanel],
    );

    const getReliaseVersionWrapper = React.useCallback(
        ({text}) => {
            const handleShowReleaseVersion = () => {
                setCurrentPopup(null);
                dispatch(
                    openDialog({
                        id: DIALOG_RELEASE_VERSION,
                        props: {
                            releaseVersion: DL.RELEASE_VERSION || '',
                            open: true,
                            onClose: () => {
                                dispatch(closeDialog());
                            },
                        },
                    }),
                );
            };

            return (
                <div className={b('info-btn')} onClick={handleShowReleaseVersion}>
                    {text}
                </div>
            );
        },
        [dispatch],
    );

    const handleClosePopup = React.useCallback(() => {
        setCurrentPopup(null);
    }, []);

    const renderFooter = () => {
        return (
            <React.Fragment>
                <FooterItem
                    compact={isCompact}
                    item={{
                        id: Panel.Settings,
                        icon: Gear,
                        iconSize: FOOTER_ITEM_DEFAULT_SIZE,
                        title: i18n('label_settings'),
                        tooltipText: i18n('label_settings'),
                        current: visiblePanel === Panel.Settings,
                        onItemClick: () =>
                            setVisiblePanel(
                                visiblePanel === Panel.Settings ? undefined : Panel.Settings,
                            ),
                    }}
                />
                <FooterItem
                    compact={isCompact}
                    item={{
                        id: PopupName.Main,
                        icon: CircleQuestion,
                        iconSize: FOOTER_ITEM_DEFAULT_SIZE,
                        title: i18n('label_main'),
                        tooltipText: i18n('label_main'),
                        current: currentPopup === PopupName.Main,
                        onItemClick: () => {
                            setVisiblePanel(undefined);
                            setCurrentPopup(
                                currentPopup === PopupName.Main ? null : PopupName.Main,
                            );
                        },
                    }}
                    enableTooltip={false}
                    popupVisible={currentPopup === PopupName.Main}
                    popupOffset={{mainAxis: 0, crossAxis: 8}}
                    onOpenChangePopup={(isOpen) => {
                        if (!isOpen) {
                            setCurrentPopup(null);
                        }
                    }}
                    renderPopupContent={() => {
                        return (
                            <List
                                size="s"
                                items={helpItems.map<DocsItem>((item) => {
                                    const hasContent = Boolean(item.content && item.content.trim());
                                    if (item.id === 'about' && !hasContent) {
                                        return DL.RELEASE_VERSION
                                            ? {
                                                  text: item.title,
                                                  itemWrapper: getReliaseVersionWrapper,
                                              }
                                            : {
                                                  text: item.title,
                                                  url: item.url || PROMO_SITE_DOMAIN,
                                              };
                                    }
                                    if (hasContent) {
                                        return {
                                            text: item.title,
                                            onClick: () => {
                                                setCurrentPopup(null);
                                                setOpenedHelpItem(item);
                                            },
                                        };
                                    }
                                    if (item.url) {
                                        return {text: item.title, url: item.url};
                                    }
                                    return {text: item.title, hint: item.content};
                                })}
                                filterable={false}
                                virtualized={false}
                                renderItem={renderDocsItem}
                            />
                        );
                    }}
                />
                {DL.AUTH_ENABLED && (
                    <FooterItem
                        compact={isCompact}
                        item={{
                            id: PopupName.Account,
                            itemWrapper: (params, makeItem) =>
                                makeItem({...params, icon: <UserAvatar size="m" />}),
                            title: i18n('label_account'),
                            tooltipText: i18n('label_account'),
                            current: currentPopup === PopupName.Account,
                            onItemClick: () => {
                                setVisiblePanel(undefined);
                                setCurrentPopup(
                                    currentPopup === PopupName.Account ? null : PopupName.Account,
                                );
                            },
                        }}
                        enableTooltip={false}
                        popupVisible={currentPopup === PopupName.Account}
                        popupOffset={{mainAxis: 0, crossAxis: 8}}
                        onOpenChangePopup={(isOpen) => {
                            if (!isOpen) {
                                handleClosePopup();
                            }
                        }}
                        renderPopupContent={() => <UserMenu onClose={handleClosePopup} />}
                    />
                )}
            </React.Fragment>
        );
    };

    return (
        <React.Fragment>
        <AsideHeader
            compact={isCompact}
            logo={{
                text: () => <LogoText {...logoTextProps} />,
                icon: logoIcon ?? defaultLogoIcon,
                iconSize: ASIDE_HEADER_LOGO_ICON_SIZE,
                iconClassName: b('logo-icon'),
                className: b('logo'),
                wrapper: (logoElement) => (
                    <a ref={logoWrapperRef} href="/" className={b('logo')}>
                        {logoElement}
                    </a>
                ),
            }}
            topAlert={topAlert}
            menuItems={menuItems}
            panelItems={panelItems}
            headerDecoration={false}
            onChangeCompact={onChangeCompact}
            renderFooter={renderFooter}
            renderContent={renderAsideHeaderContent}
            onClosePanel={handleClosePanel}
            className={b({
                hidden: isHidden,
            })}
            collapseButtonWrapper={collapseButtonWrapper}
            ref={asideRef}
        />
        {openedHelpItem && (
            <Dialog open onClose={() => setOpenedHelpItem(null)} size="m">
                <Dialog.Header caption={openedHelpItem.title} />
                <Dialog.Body>
                    <Text style={{whiteSpace: 'pre-wrap'}}>{openedHelpItem.content}</Text>
                </Dialog.Body>
                <Dialog.Footer
                    onClickButtonApply={() => setOpenedHelpItem(null)}
                    textButtonApply="Закрыть"
                />
            </Dialog>
        )}
        </React.Fragment>
    );
};
