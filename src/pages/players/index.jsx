import { useState, useCallback, useMemo, useRef } from "react";
import { useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router";
import { Trans, useTranslation } from "react-i18next";
import { Turnstile } from "@marsidev/react-turnstile";
import Select from "react-select";
import { Icon } from "@mdi/react";
import { mdiAccountSearch } from "@mdi/js";

import LoadingSmall from "../../components/loading-small/index.jsx";

import useTurnstileToken from "../../hooks/useTurnstileToken.jsx";

import SEO from "../../components/SEO.jsx";
import { InputFilter } from "../../components/filter/index.jsx";

import playerStats, { getTurnstileErrorMessage } from "../../modules/player-stats.mjs";
import gameModes from "../../data/game-modes.json";

import "./index.css";

function Players() {
    const [searchParams, setSearchParams] = useSearchParams();
    const { turnstileRef, onSuccess: onTurnstileSuccess, getToken } = useTurnstileToken();

    const { t } = useTranslation();

    const gameModeSetting = useSelector((state) => state.settings.gameMode);
    const defaultGameMode = useMemo(() => {
        return searchParams.get("gameMode") ?? gameModeSetting;
    }, [searchParams, gameModeSetting]);
    const [gameMode, setGameMode] = useState(defaultGameMode);
    const lastSearchRef = useRef({ name: "", gameMode });
    const latestSearchIdRef = useRef(0);

    const [nameFilter, setNameFilter] = useState("");
    const [nameSearchResult, setNameSearchResult] = useState(null);
    const [nameResultsError, setNameResultsError] = useState(false);

    const [searching, setSearching] = useState(false);

    const searchTextValid = useMemo(() => {
        const charactersValid = !!nameFilter.match(/^[a-zA-Z0-9-_]*$/);
        const lengthValid = !!nameFilter.match(/^[a-zA-Z0-9-_]{3,15}$|^TarkovCitizen\d{1,10}$/i);
        setNameResultsError(false);
        if (!charactersValid) {
            setNameResultsError(`Names can only contain letters, numbers, dashes (-), and underscores (_)`);
        }
        return charactersValid && lengthValid;
    }, [nameFilter, setNameResultsError]);

    const searchForName = useCallback(async () => {
        if (!searchTextValid) {
            return;
        }
        const searchId = ++latestSearchIdRef.current;
        if (lastSearchRef.current.name === nameFilter && lastSearchRef.current.gameMode === gameMode) {
            // A cache hit also supersedes any pending search.
            setSearching(false);
            return;
        }
        try {
            setSearching(true);
            setNameResultsError(false);
            const token = await getToken();
            if (searchId !== latestSearchIdRef.current) {
                return;
            }
            const players = await playerStats.searchPlayers(nameFilter, gameMode, token);
            if (searchId !== latestSearchIdRef.current) {
                return;
            }
            setNameSearchResult({ players: players.sort((a, b) => a.name.localeCompare(b.name)), gameMode });
            lastSearchRef.current.name = nameFilter;
            lastSearchRef.current.gameMode = gameMode;
        } catch (error) {
            if (searchId !== latestSearchIdRef.current) {
                return;
            }
            lastSearchRef.current.name = "";
            setNameSearchResult(null);
            setNameResultsError(error.message);
        } finally {
            if (searchId === latestSearchIdRef.current) {
                setSearching(false);
            }
        }
    }, [nameFilter, searchTextValid, getToken, gameMode]);

    const searchResults = useMemo(() => {
        if (!nameSearchResult || nameSearchResult.gameMode !== gameMode) {
            return "";
        }
        const { players } = nameSearchResult;
        if (players.length < 1) {
            return <p>{t("No players with this name")}</p>;
        }
        let morePlayers = "";
        if (players.length >= 5) {
            morePlayers = <p>{t("Refine your search to get better results")}</p>;
        }
        return (
            <div>
                {morePlayers}
                <ul className="name-results-list">
                    {players.map((result) => {
                        return (
                            <li key={`account-${result.aid}`}>
                                <Link to={`/players/${nameSearchResult.gameMode}/${result.aid}`}>{result.name}</Link>
                            </li>
                        );
                    })}
                </ul>
            </div>
        );
    }, [nameSearchResult, t, gameMode]);

    const gameModesWithArena = [...gameModes, "arena"];

    return [
        <SEO
            title={`${t("Players")} - ${t("Escape from Tarkov")} - ${t("Tarkov.dev")}`}
            description={t(
                "players-page-description",
                "Search Escape from Tarkov players. View player profiles and see their stats.",
            )}
            key="seo-wrapper"
        />,
        <div className={"page-wrapper"} key="players-page-wrapper">
            <div className="players-headline-wrapper" key="players-headline">
                <h1 className="players-page-title">
                    <Icon path={mdiAccountSearch} size={1.5} className="icon-with-text" />
                    {t("Players")}
                </h1>
            </div>
            <div>
                {/* prettier-ignore */}
                <Trans i18nKey={'players-page-p'}>
                    <p>Search for Escape From Tarkov players and view their profiles.</p>
                </Trans>
            </div>
            <label className={"single-filter-wrapper"} style={{ marginBottom: "1em" }}>
                <span className={"single-filter-label"}>{t("Game mode")}</span>
                <Select
                    label={t("Game mode")}
                    placeholder={t(`game_mode_${defaultGameMode}`)}
                    defaultValue={defaultGameMode}
                    options={gameModesWithArena.map((m) => {
                        return {
                            label: t(`game_mode_${m}`),
                            value: m,
                        };
                    })}
                    className="basic-multi-select game-mode"
                    classNamePrefix="select"
                    onChange={(event) => {
                        setSearchParams({ gameMode: event.value });
                        setGameMode(event.value);
                    }}
                />
            </label>
            <form
                className="search-controls"
                onSubmit={(event) => {
                    event.preventDefault();
                    void searchForName();
                }}
            >
                <InputFilter
                    label={t("Player Name")}
                    defaultValue={nameFilter}
                    placeholder={t("Between 3 and 15 characters")}
                    type="text"
                    onChange={(event) => {
                        let newNameFilter = event.target.value;
                        setNameFilter(newNameFilter);
                    }}
                    className="player-name-search"
                />
                <button className="search-button" type="submit" disabled={!searchTextValid}>
                    {searching ? <LoadingSmall /> : t("Search")}
                </button>
            </form>
            {!!nameResultsError && (
                <div>
                    <p className="error">{nameResultsError}</p>
                </div>
            )}
            <Turnstile
                ref={turnstileRef}
                className="turnstile-widget"
                siteKey="0x4AAAAAAAVVIHGZCr2PPwrR"
                onSuccess={onTurnstileSuccess}
                onError={(errorCode) => {
                    setNameResultsError(getTurnstileErrorMessage(errorCode));
                }}
                options={{ appearance: "interaction-only" }}
            />
            {!nameResultsError && searchResults}
        </div>,
    ];
}

export default Players;
