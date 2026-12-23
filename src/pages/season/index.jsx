import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import ImageViewer from "react-simple-image-viewer";
import Countdown from "react-countdown";
import { CircularProgress } from "@mui/material";

import SEO from "../../components/SEO.jsx";
import SeasonPerks from "../../components/season-perks/index.jsx";

import useSeasonData from "../../features/season/index.js";
import { getDisplayLocale, formatDateTime, formatDuration } from "../../modules/format-date-time.js";

import "./index.css";

const parseDate = (value) => {
    if (value === undefined || value === null || value === "") {
        return null;
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
};

const Season = () => {
    const { t, i18n } = useTranslation();

    const { status, data: seasonData } = useSeasonData();

    const [isViewerOpen, setIsViewerOpen] = useState(false);
    const openImageViewer = useCallback(() => {
        setIsViewerOpen(true);
    }, []);
    const closeImageViewer = () => {
        setIsViewerOpen(false);
    };
    const backgroundStyle = {
        backgroundColor: "rgba(0,0,0,.9)",
        zIndex: 20,
    };

    const locale = getDisplayLocale(i18n.language);
    const startDate = parseDate(seasonData?.start);
    const endDate = parseDate(seasonData?.end);
    // Refreshed when a countdown finishes so "starts in" can switch to "time remaining"
    const [now, setNow] = useState(() => Date.now());
    const notStarted = startDate && startDate.getTime() > now;
    const countdownTarget = notStarted ? startDate : endDate;

    const renderCountdown = ({ days, hours, minutes, seconds, completed }) => {
        if (completed && !notStarted) {
            return <dd className="season-ended">{t("This season has ended")}</dd>;
        }
        return [
            <dt key="label">{notStarted ? t("Starts in") : t("Time remaining")}</dt>,
            <dd key="value">{formatDuration({ days, hours, minutes, seconds }, locale)}</dd>,
        ];
    };

    if (status === "loading" || (!seasonData && status === "idle")) {
        return <CircularProgress aria-label="Loading…" />;
    }
    if (status === "failed") {
        return <p>{t("failed")}</p>;
    }

    return [
        <SEO
            title={`${t("game_mode_pvp-season")} - ${t("Escape from Tarkov")} - ${t("Tarkov.dev")}`}
            description={t(
                "season-description",
                "Get the latest information on the current season in Escape from Tarkov.",
            )}
            key="seo-wrapper"
        />,
        <div className={"page-wrapper"} key="page-wrapper">
            <div className="display-wrapper" key="season-display-wrapper">
                <div className={"entity-page-wrapper"} key="season-page-display-wrapper">
                    <div className="entity-information-wrapper">
                        <div className="entity-top-content">
                            {seasonData.imageLink && (
                                <img
                                    alt={seasonData.name}
                                    className={"entity-information-icon"}
                                    loading="lazy"
                                    src={seasonData.imageLink}
                                    onClick={openImageViewer}
                                />
                            )}
                            <div className="title-bar">
                                <span className="type">{t("Season")}</span>
                                <h1>{seasonData.name}</h1>
                                {seasonData.wikiLink && (
                                    <span className="wiki-link-wrapper">
                                        <a href={seasonData.wikiLink} target="_blank" rel="noopener noreferrer">
                                            {t("Wiki")}
                                        </a>
                                    </span>
                                )}
                            </div>
                            <div className="main-content">
                                <dl className="season-schedule">
                                    {startDate && (
                                        <div>
                                            <dt>{t("Season start")}</dt>
                                            <dd>
                                                <time dateTime={startDate.toISOString()}>
                                                    {formatDateTime(startDate, locale)}
                                                </time>
                                            </dd>
                                        </div>
                                    )}
                                    {endDate && (
                                        <div>
                                            <dt>{t("Season end")}</dt>
                                            <dd>
                                                <time dateTime={endDate.toISOString()}>
                                                    {formatDateTime(endDate, locale)}
                                                </time>
                                            </dd>
                                        </div>
                                    )}
                                    {countdownTarget && (
                                        <div className="season-countdown">
                                            <Countdown
                                                key={countdownTarget.getTime()}
                                                date={countdownTarget}
                                                renderer={renderCountdown}
                                                onComplete={() => setNow(Date.now())}
                                            />
                                        </div>
                                    )}
                                </dl>
                            </div>
                        </div>
                        {seasonData.imageLink && (
                            <div className="entity-icon-cont">
                                <div
                                    className="entity-icon-and-link-wrapper"
                                    onClick={openImageViewer}
                                    style={{ backgroundImage: `url(${seasonData.imageLink})` }}
                                />
                            </div>
                        )}
                    </div>
                    {isViewerOpen && seasonData.imageLink && (
                        <ImageViewer
                            src={[seasonData.imageLink]}
                            currentIndex={0}
                            backgroundStyle={backgroundStyle}
                            disableScroll={true}
                            closeOnClickOutside={true}
                            onClose={closeImageViewer}
                        />
                    )}
                    <div className="center-title">
                        <SeasonPerks />
                    </div>
                </div>
            </div>
        </div>,
    ];
};

export default Season;
