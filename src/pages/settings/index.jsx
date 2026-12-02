import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { useSelector, useDispatch } from "react-redux";
import { useTranslation, withTranslation } from "react-i18next";
import Select from "react-select";

import i18n from "#src/i18n.js";

import SEO from "#src/components/SEO.jsx";
import { InputFilter, ToggleFilter } from "#src/components/filter/index.jsx";
import StationSkillTraderSetting from "#src/components/station-skill-trader-setting/index.jsx";
import CheekiBreekiEffect from "#src/components/cheeki-breeki-effect/index.jsx";

import {
    selectAllStations,
    setPlayerLevel,
    setMinDogtagLevel,
    selectAllSkills,
    setTarkovTrackerAPIKey,
    toggleTarkovTracker,
    toggleHideRemoteControl,
    toggleHideDogtagBarters,
    setGameMode,
    setTarkovTrackerDomain,
} from "#src/features/settings/settingsSlice";
import { parseLevelInput } from "#src/features/settings/contracts";
import useHideoutData from "#src/features/hideout/index.js";
import useTradersData from "#src/features/traders/index.js";

import supportedLanguages from "#src/data/supported-languages.json";
import gameModes from "#src/data/game-modes.json";

import { getWipeData } from "#src/pages/wipe-length/index.jsx";

import "./index.css";

const trackerDomains = ["tarkovtracker.org"];

const langOptions = supportedLanguages.map((lang) => {
    return { value: lang, label: lang };
});

export function getNumericSelect(min, max) {
    let returnOptions = [];

    for (let i = min; i <= max; i = i + 1) {
        returnOptions.push({
            value: i,
            label: i.toString(),
        });
    }

    return returnOptions;
}

function Settings() {
    const dispatch = useDispatch();
    const { t } = useTranslation();
    const allStations = useSelector(selectAllStations);
    const allSkills = useSelector(selectAllSkills);
    const useTarkovTracker = useSelector((state) => state.settings[state.settings.gameMode].useTarkovTracker);
    const hideDogtagBarters = useSelector((state) => state.settings[state.settings.gameMode].hideDogtagBarters);
    const gameMode = useSelector((state) => state.settings.gameMode);
    const trackerDomain = useSelector((state) => state.settings.tarkovTrackerDomain);
    const [selectedTrackerDomain, setSelectedTrackerDomain] = useState(trackerDomain);
    const trackerTokenRef = useRef();
    const playerLevelRef = useRef();

    const stationRefs = {
        "bitcoin-farm": useRef(null),
        "booze-generator": useRef(null),
        "christmas-tree": useRef(null),
        "intelligence-center": useRef(null),
        "lavatory": useRef(null),
        "medstation": useRef(null),
        "nutrition-unit": useRef(null),
        "water-collector": useRef(null),
        "workbench": useRef(null),
        "solar-power": useRef(null),
    };

    const { data: allTraders } = useTradersData();

    const traders = useMemo(() => {
        const skipTraders = ["lightkeeper", "btr-driver", "radio-station", "taran", "mr-kerman", "voevoda", "survivor"];
        return allTraders.filter((t) => !skipTraders.includes(t.normalizedName));
    }, [allTraders]);

    const { data: hideout } = useHideoutData();

    const stations = useMemo(() => {
        return hideout
            .filter((s) => s.crafts?.length || s.normalizedName === "solar-power")
            .sort((a, b) => {
                return a.name.localeCompare(b.name);
            });
    }, [hideout]);

    useEffect(() => {
        if (useTarkovTracker) {
            for (const stationKey in allStations) {
                if (!stationRefs[stationKey]) {
                    continue;
                }

                stationRefs[stationKey].current?.setValue({
                    value: allStations[stationKey],
                    label: allStations[stationKey] ? allStations[stationKey].toString() : t("Not built"),
                });
            }
        }
    }, [useTarkovTracker, allStations]);

    const hideRemoteControlValue = useSelector((state) => state.settings.hideRemoteControl);
    const handleHideRemoteValueToggle = useCallback(() => {
        dispatch(toggleHideRemoteControl());
    }, [dispatch]);

    const handleTrackerDomainChange = useCallback(
        (event) => {
            setSelectedTrackerDomain(event.value);
            dispatch(setTarkovTrackerDomain(event.value));
            trackerTokenRef.current.value = "";
        },
        [dispatch],
    );

    // Setup language selector
    const [language, setLanguage] = useState("id");
    const handleLangChange = (event) => {
        const lang = event.value;
        setLanguage(lang);
        i18n.changeLanguage(lang);
    };

    // cheeki breeki
    const [isShown, setIsShown] = useState(false);

    let audio = new Audio("/audio/killa.mp3");
    const handleClick = () => {
        if (!isShown) {
            audio.play();
            setIsShown((current) => !current);
        }
    };
    audio.addEventListener("ended", () => {
        setIsShown((current) => !current);
    });

    // end cheeki breeki

    const wipeLength = getWipeData()[0].lengthDays;
    const estimatedAvgPlayerLevel = Math.round(30 * Math.atan(wipeLength / 38));

    return (
        <>
            <SEO
                title={`${t("Settings")} - ${t("Tarkov.dev")}`}
                description={t("settings-page-description", "This page contains user settings on Tarkov.dev.")}
            />
            <div className={"page-wrapper"}>
                <h1>{t("Settings")}</h1>
                <div className={"settings-group-wrapper"}>
                    <h2>{t("General")}</h2>
                    <label className={"single-filter-wrapper language-toggle-wrapper"}>
                        <span className={"single-filter-label"}>{t("Language")}</span>
                        <Select
                            placeholder={i18n.language}
                            options={langOptions}
                            className="basic-multi-select language"
                            classNamePrefix="select"
                            onChange={(event) => {
                                handleLangChange({
                                    target: language,
                                    value: event.value,
                                });
                            }}
                        />
                    </label>
                    <label className={"single-filter-wrapper"}>
                        <span className={"single-filter-label"}>{t("Game mode")}</span>
                        <Select
                            label={t("Game mode")}
                            placeholder={t(`game_mode_${gameMode}`)}
                            value={gameMode}
                            options={gameModes.map((m) => {
                                return {
                                    label: t(`game_mode_${m}`),
                                    value: m,
                                };
                            })}
                            className="basic-multi-select game-mode"
                            classNamePrefix="select"
                            onChange={(event) => {
                                dispatch(setGameMode(event.value));
                                window.location.reload();
                            }}
                        />
                    </label>
                    <InputFilter
                        parentRef={playerLevelRef}
                        label={t("Player level")}
                        defaultValue={useSelector((state) => state.settings[state.settings.gameMode].playerLevel)}
                        type="text"
                        placeholder={t("Level")}
                        onChange={(event) => {
                            const level = parseLevelInput(event.target.value);
                            if (level !== undefined) {
                                dispatch(setPlayerLevel(level));
                            }
                        }}
                        isDisabled={useTarkovTracker}
                    />
                </div>
                <div className={"settings-group-wrapper"}>
                    <ToggleFilter
                        label={t("Use TarkovTracker")}
                        onChange={() => dispatch(toggleTarkovTracker(!useTarkovTracker))}
                        checked={useTarkovTracker}
                    />
                    <InputFilter
                        parentRef={trackerTokenRef}
                        label={
                            <a
                                href={`https://${selectedTrackerDomain}/settings#api`}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {t("TarkovTracker API Token")}
                            </a>
                        }
                        defaultValue={useSelector(
                            (state) => state.settings[state.settings.gameMode].tarkovTrackerAPIKey,
                        )}
                        type="text"
                        placeholder={t("API Token")}
                        onChange={(event) => {
                            dispatch(setTarkovTrackerAPIKey(event.target.value));
                        }}
                    />
                    <label className={"single-filter-wrapper"}>
                        <span className={"single-filter-label"}>{t("Tracker Service")}</span>
                        <Select
                            isDisabled={true}
                            label={t("Tracker Service")}
                            value={selectedTrackerDomain}
                            defaultValue={trackerDomain}
                            placeholder={selectedTrackerDomain}
                            options={trackerDomains.map((d) => {
                                return {
                                    label: d,
                                    value: d,
                                };
                            })}
                            className="basic-multi-select tracker-domain"
                            classNamePrefix="select"
                            onChange={handleTrackerDomainChange}
                        />
                    </label>
                </div>
                <div className="settings-group-wrapper">
                    <h2>{t("Traders")}</h2>
                    {traders.map((trader) => {
                        return (
                            <StationSkillTraderSetting
                                key={trader.normalizedName}
                                label={trader.name}
                                type="trader"
                                stateKey={trader.normalizedName}
                            />
                        );
                    })}
                </div>
                <div className="settings-group-wrapper">
                    <h2>{t("Stations")}</h2>
                    {stations.map((station) => {
                        return (
                            <StationSkillTraderSetting
                                key={station.normalizedName}
                                label={station.name}
                                type="station"
                                stateKey={station.normalizedName}
                                ref={stationRefs[station.normalizedName]}
                                isDisabled={useTarkovTracker}
                                image={station.imageLink}
                            />
                        );
                    })}
                </div>
                <div className="settings-group-wrapper">
                    <h2>{t("Skills")}</h2>
                    {Object.keys(allSkills).map((skillKey) => {
                        return <StationSkillTraderSetting key={skillKey} type="skill" stateKey={skillKey} />;
                    })}
                </div>
                <div className="settings-group-wrapper">
                    <h2>{t("Dogtag Barters")}</h2>
                    <ToggleFilter
                        checked={hideDogtagBarters}
                        label={t("Exclude")}
                        onChange={() => dispatch(toggleHideDogtagBarters(!hideDogtagBarters))}
                        tooltipContent={
                            <>
                                {t(
                                    'The true "cost" of barters using Dogtags is difficult to estimate, so you may want to exclude dogtag barters',
                                )}
                            </>
                        }
                    />
                    <InputFilter
                        label={t("Minimum dogtag level")}
                        defaultValue={useSelector((state) => state.settings[state.settings.gameMode].minDogtagLevel)}
                        type="text"
                        inputMode="numeric"
                        placeholder={t("Level")}
                        onChange={(event) => {
                            event.target.value = event.target.value.replaceAll(/[^0-9]/g, "");
                            const level = parseLevelInput(event.target.value);
                            if (level !== undefined) {
                                dispatch(setMinDogtagLevel(level));
                            }
                        }}
                        tooltip={
                            <div>
                                <div>
                                    {t("Minimum dogtag level to use for calculating the cost of dogtag barter trades")}
                                </div>
                                <div>
                                    {t(`The current estimated average player level is {{avgPlayerLevel}}`, {
                                        avgPlayerLevel: estimatedAvgPlayerLevel,
                                    })}
                                </div>
                            </div>
                        }
                    />
                    <h2>{t("Miscellaneous")}</h2>
                    <ToggleFilter
                        label={t("Hide remote control")}
                        onChange={handleHideRemoteValueToggle}
                        checked={hideRemoteControlValue}
                    />
                </div>
                {/* cheeki breeki */}
                <div>
                    <button className="cheeki-breeki-button" onClick={handleClick}>
                        cheeki breeki
                    </button>
                    {isShown && <CheekiBreekiEffect />}
                </div>
                {/* end cheeki breeki */}
            </div>
        </>
    );
}

export default withTranslation()(Settings);
