import { useMemo, useState, useRef, useCallback } from "react";
import { useSelector, useDispatch } from "react-redux";
import useStateWithLocalStorage from "../../hooks/useStateWithLocalStorage.jsx";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Icon } from "@mdi/react";
import { mdiCogOutline, mdiRemote, mdiClose, mdiMenu } from "@mdi/js";
import { motion, AnimatePresence } from "framer-motion";

import {
    Box,
    Alert,
    IconButton,
    Collapse,
    LinearProgress,
    Menu as MuiMenu,
    MenuItem as MuiMenuItem,
} from "@mui/material";

import { caliberArrayWithSplit } from "../../modules/format-ammo.mjs";
import categoryPages from "../../data/category-pages.json";
import { useBossesData } from "../../features/maps/index.js";

import { mapIcons, useMapImagesSortedArray } from "../../features/maps/index.js";
import { setGameMode } from "#src/features/settings/settingsSlice";

import alertConfig from "./alert-config.js";
import useTradersData from "../../features/traders/index.js";
import CategoryMenu from "./CategoryMenu.jsx";
import { getMenuData } from "./menu-data.js";
import useMenuOverflow from "./useMenuOverflow.js";
import useFleaCurrency from "../../hooks/useFleaCurrency.js";

import gameModes from "../../data/game-modes.json";

import "./index.css";

const alertColor = alertConfig.alertColors[alertConfig.alertLevel];
const ammoTypes = caliberArrayWithSplit();

const Menu = () => {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [alertsClosed, setAlertsClosed] = useStateWithLocalStorage("alertBannersClosed", []);
    const [alertStateOpen, setAlertStateOpen] = useState(
        alertConfig.alwaysShow || !alertsClosed.includes(alertConfig.bannerKey),
    );
    const [gameModeMenuAnchor, setGameModeMenuAnchor] = useState(null);
    const [currencyMenuAnchor, setCurrencyMenuAnchor] = useState(null);
    const { fleaCurrency, allowedCurrencies, setFleaCurrency, isLoaded: fleaCurrencyLoaded } = useFleaCurrency();

    const gameMode = useSelector((state) => state.settings.gameMode);
    const loadingData = useSelector((state) => state.settings.loadingData);

    const gameModeTranslated = useMemo(() => {
        return t(`game_mode_${gameMode}`);
    }, [gameMode, t]);

    const uniqueMaps = useMapImagesSortedArray();
    const processedMaps = useMemo(() => {
        // Deduplicate by id, prioritizing interactive projection
        const deduplicated = uniqueMaps.reduce((acc, map) => {
            const existing = acc[map.id];
            if (!existing || map.projection === "interactive") {
                acc[map.id] = map;
            }
            return acc;
        }, {});

        const maps = Object.values(deduplicated);

        for (const map of maps) {
            if (mapIcons[map.normalizedName]) {
                map.icon = mapIcons[map.normalizedName];
            } else {
                map.menuPadding = true;
            }
        }
        return maps;
    }, [uniqueMaps]);

    const { data: bosses } = useBossesData();
    const { data: allTraders } = useTradersData();

    const traders = useMemo(() => {
        return allTraders.filter((t) => t.barters?.length > 0);
    }, [allTraders]);

    const menuData = useMemo(
        () =>
            getMenuData(t, {
                traders,
                bosses,
                uniqueMaps: processedMaps,
                categoryPages,
            }),
        [t, traders, bosses, processedMaps],
    );

    const desktopMenuRef = useRef(null);
    const measuringRef = useRef(null);
    const { visibleCount } = useMenuOverflow(desktopMenuRef, measuringRef, menuData);

    const visibleItems = useMemo(() => {
        // remove Prestige menu item in seasonal mode
        for (const menuTab of menuData) {
            if (gameMode !== "pvp-season") {
                break;
            }
            if (menuTab.id !== "progression") {
                continue;
            }
            menuTab.items = menuTab.items.filter((menuItem) => menuItem.to !== "/prestige");
            break;
        }
        return menuData.slice(0, visibleCount);
    }, [menuData, visibleCount, gameMode]);

    const overflowItems = useMemo(() => {
        return menuData.slice(visibleCount);
    }, [menuData, visibleCount]);

    const handleGameModeChange = useCallback(
        (newGameMode) => {
            dispatch(setGameMode(newGameMode));
            setGameModeMenuAnchor(null);
        },
        [dispatch],
    );

    return (
        <>
            {/* Ghost menu for stable measurement - hidden via CSS */}
            <ul className="desktop-menu ghost-menu" ref={measuringRef}>
                {menuData.map((category) => (
                    <CategoryMenu
                        key={`ghost-${category.id}`}
                        title={category.text}
                        items={category.items}
                        to={category.to}
                    />
                ))}
            </ul>

            {alertConfig?.alertEnabled === true && (
                <Box>
                    <Collapse in={alertStateOpen}>
                        <Alert
                            severity={alertConfig.alertLevel}
                            variant="filled"
                            sx={{
                                backgroundColor: `${alertColor} !important`,
                                borderRadius: "0px !important",
                            }}
                            action={
                                <IconButton
                                    aria-label="close"
                                    color="inherit"
                                    size="small"
                                    onClick={() => {
                                        if (!alertsClosed.includes(alertConfig.bannerKey)) {
                                            setAlertsClosed([...alertsClosed, alertConfig.bannerKey]);
                                        }
                                        setAlertStateOpen(false);
                                    }}
                                >
                                    <Icon path={mdiClose} size={0.8} />
                                </IconButton>
                            }
                        >
                            {t(alertConfig.text, alertConfig.textVariables)}
                            {alertConfig.linkEnabled === true && (
                                <>
                                    <span>{" - "}</span>
                                    <Link
                                        to={alertConfig.link}
                                        style={{ color: "inherit", textDecoration: "underline" }}
                                        target="_blank"
                                    >
                                        {t(alertConfig.linkText)}
                                    </Link>
                                </>
                            )}
                        </Alert>
                    </Collapse>
                </Box>
            )}

            <nav className="navigation">
                <div className="nav-content">
                    <div className="nav-left">
                        <div className="branding-section">
                            <Link className="branding" to="/">
                                <img
                                    alt="Tarkov.dev"
                                    height={30}
                                    src={`${process.env.PUBLIC_URL}/tarkov-dev-logo.svg`}
                                    className="logo"
                                    loading="lazy"
                                />
                            </Link>
                            <button
                                type="button"
                                className={`game-mode-toggle ${gameMode}`}
                                onClick={(event) => setGameModeMenuAnchor(event.currentTarget)}
                                title={t("Click to switch game mode")}
                                aria-haspopup="menu"
                            >
                                <span>{gameModeTranslated}</span>
                                {loadingData ? (
                                    <LinearProgress
                                        sx={{ width: "auto", height: 2, margin: "0px auto" }}
                                        className={gameMode}
                                    />
                                ) : null}
                            </button>
                            <MuiMenu
                                anchorEl={gameModeMenuAnchor}
                                open={Boolean(gameModeMenuAnchor)}
                                onClose={() => setGameModeMenuAnchor(null)}
                                anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
                                transformOrigin={{ vertical: "top", horizontal: "left" }}
                                slotProps={{ paper: { className: "nav-select-menu" } }}
                            >
                                {gameModes.map((gm) => (
                                    <MuiMenuItem
                                        key={gm}
                                        className={`game-mode-option ${gm}`}
                                        selected={gm === gameMode}
                                        onClick={() => handleGameModeChange(gm)}
                                    >
                                        {t(`game_mode_${gm}`)}
                                    </MuiMenuItem>
                                ))}
                            </MuiMenu>
                            {fleaCurrencyLoaded && allowedCurrencies.length > 1 && (
                                <>
                                    <button
                                        type="button"
                                        className={`flea-currency-toggle ${fleaCurrency.toLowerCase()}`}
                                        onClick={(event) => setCurrencyMenuAnchor(event.currentTarget)}
                                        title={t("Click to switch flea market currency")}
                                        aria-haspopup="menu"
                                    >
                                        {fleaCurrency}
                                    </button>
                                    <MuiMenu
                                        anchorEl={currencyMenuAnchor}
                                        open={Boolean(currencyMenuAnchor)}
                                        onClose={() => setCurrencyMenuAnchor(null)}
                                        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
                                        transformOrigin={{ vertical: "top", horizontal: "left" }}
                                        slotProps={{ paper: { className: "nav-select-menu" } }}
                                    >
                                        {allowedCurrencies.map((currency) => (
                                            <MuiMenuItem
                                                key={currency}
                                                className={`currency-option ${currency.toLowerCase()}`}
                                                selected={currency === fleaCurrency}
                                                onClick={() => {
                                                    setFleaCurrency(currency);
                                                    setCurrencyMenuAnchor(null);
                                                }}
                                            >
                                                {currency}
                                            </MuiMenuItem>
                                        ))}
                                    </MuiMenu>
                                </>
                            )}
                        </div>

                        <ul className="desktop-menu" ref={desktopMenuRef}>
                            {visibleItems.map((category) => (
                                <CategoryMenu
                                    key={category.id}
                                    title={category.text}
                                    items={category.items}
                                    to={category.to}
                                />
                            ))}
                            {overflowItems.length > 0 && (
                                <CategoryMenu id="more-menu" title={t("More")} items={overflowItems} />
                            )}
                        </ul>
                    </div>

                    <div className="nav-right">
                        <Link aria-label={t("Settings")} to="/settings/" className="nav-icon-link">
                            <Icon path={mdiCogOutline} size={1} />
                        </Link>
                        <Link aria-label={t("Remote Control")} to="/control/" className="nav-icon-link">
                            <Icon path={mdiRemote} size={1} />
                        </Link>
                        <IconButton
                            className="mobile-menu-toggle"
                            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                        >
                            <Icon path={isMobileMenuOpen ? mdiClose : mdiMenu} size={1} />
                        </IconButton>
                    </div>
                </div>

                {/* Mobile Menu Drawer */}
                <AnimatePresence>
                    {isMobileMenuOpen && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                onClick={() => setIsMobileMenuOpen(false)}
                                className="mobile-drawer-backdrop"
                            />
                            <motion.div
                                initial={{ x: "100%" }}
                                animate={{ x: 0 }}
                                exit={{ x: "100%" }}
                                transition={{ type: "spring", damping: 30, stiffness: 380 }}
                                className="mobile-menu-drawer"
                            >
                                <div className="mobile-drawer-header">
                                    <span className="mobile-drawer-title">{t("Menu")}</span>
                                    <IconButton
                                        onClick={() => setIsMobileMenuOpen(false)}
                                        className="mobile-close-button"
                                        sx={{ color: "var(--accent-gold) !important" }}
                                    >
                                        <Icon path={mdiClose} size={1} />
                                    </IconButton>
                                </div>
                                <div className="mobile-drawer-content">
                                    <ul className="mobile-menu-list">
                                        {menuData.map((category) => (
                                            <li key={category.id} className="mobile-category">
                                                <div className="mobile-category-title">{category.text}</div>
                                                <ul className="mobile-category-items">
                                                    {category.items.map((item, idx) => {
                                                        if (item.items?.length) {
                                                            return (
                                                                <li key={idx} className="mobile-nested-section">
                                                                    <div className="mobile-nested-title">
                                                                        {item.text}
                                                                    </div>
                                                                    <ul className="mobile-nested-items">
                                                                        {item.items.map((subItem, sIdx) => (
                                                                            <li key={sIdx}>
                                                                                <Link
                                                                                    to={subItem.to}
                                                                                    onClick={() =>
                                                                                        setIsMobileMenuOpen(false)
                                                                                    }
                                                                                >
                                                                                    {subItem.text}
                                                                                </Link>
                                                                            </li>
                                                                        ))}
                                                                    </ul>
                                                                </li>
                                                            );
                                                        }
                                                        return (
                                                            <li key={idx}>
                                                                <Link
                                                                    to={item.to}
                                                                    onClick={() => setIsMobileMenuOpen(false)}
                                                                >
                                                                    {item.text}
                                                                </Link>
                                                            </li>
                                                        );
                                                    })}
                                                </ul>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            </motion.div>
                        </>
                    )}
                </AnimatePresence>
            </nav>
        </>
    );
};

export default Menu;
