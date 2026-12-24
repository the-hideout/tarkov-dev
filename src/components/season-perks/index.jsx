import React from "react";
import { useTranslation } from "react-i18next";
import { CircularProgress } from "@mui/material";
import { mdiInformation, mdiPlusMinus, mdiCheckCircle } from "@mdi/js";
import Icon from "@mdi/react";

import useSeasonData from "../../features/season/index.js";
import { getDisplayLocale } from "../../modules/format-date-time.js";

import "./index.css";

// Perks with positive points are drawbacks that earn modifier points;
// perks with negative points are bonuses that spend them.
const isDrawback = (perk) => perk.points >= 0;

const SeasonPerks = () => {
    const [selectedPerks, setSelectedPerks] = React.useState(() => []);
    const { t, i18n } = useTranslation();
    const seasonData = useSeasonData();

    const locale = getDisplayLocale(i18n.language);
    const pointsFormat = React.useMemo(() => new Intl.NumberFormat(locale, { signDisplay: "exceptZero" }), [locale]);
    const listFormat = React.useMemo(
        () => (typeof Intl.ListFormat === "function" ? new Intl.ListFormat(locale, { type: "conjunction" }) : null),
        [locale],
    );

    const personalPerks = seasonData?.data?.perks?.personal;

    const perksById = React.useMemo(
        () => new Map((personalPerks ?? []).map((perk) => [perk.id, perk])),
        [personalPerks],
    );

    const togglePerk = React.useCallback((perkId) => {
        setSelectedPerks((current) =>
            current.includes(perkId) ? current.filter((id) => id !== perkId) : [...current, perkId],
        );
    }, []);

    if (!seasonData || seasonData.status === "loading" || (!seasonData.data && seasonData.status === "idle")) {
        return <CircularProgress aria-label="Loading…" />;
    }
    if (seasonData.status === "failed") {
        return <p>{t("failed")}</p>;
    }

    const selectedPerkObjects = selectedPerks.map((id) => perksById.get(id)).filter(Boolean);
    const pointsTotal = selectedPerkObjects.reduce((total, perk) => total + perk.points, 0);

    // The selected perks (if any) that rule out this perk
    const getBlockingPerks = (perk) =>
        selectedPerkObjects.filter(
            (selected) => selected.id !== perk.id && selected.exclusiveToPerks.includes(perk.id),
        );

    const formatNames = (perks) => {
        const names = perks.map((perk) => perk.name);
        return listFormat ? listFormat.format(names) : names.join(", ");
    };

    const renderPerkCard = (perk) => {
        const selected = selectedPerks.includes(perk.id);
        const blockingPerks = selected ? [] : getBlockingPerks(perk);
        const disabled = blockingPerks.length > 0;
        const kind = isDrawback(perk) ? "drawback" : "bonus";
        const descriptionId = `perk-description-${perk.id}`;

        return (
            <li key={perk.id}>
                <button
                    type="button"
                    className={`perk-card ${kind}${selected ? " selected" : ""}`}
                    aria-pressed={selected}
                    aria-describedby={descriptionId}
                    disabled={disabled}
                    onClick={() => togglePerk(perk.id)}
                >
                    <img src={perk.imageLink} alt="" className="perk-card-image" loading="lazy" />
                    <span className="perk-card-body">
                        <span className="perk-card-header">
                            <span className="perk-card-title">{perk.name}</span>
                            <span className="perk-card-points">{pointsFormat.format(perk.points)}</span>
                        </span>
                        <span className="perk-card-description" id={descriptionId}>
                            {perk.description}
                            {disabled && (
                                <span className="perk-card-conflict">
                                    {t("Incompatible with {{perks}}", { perks: formatNames(blockingPerks) })}
                                </span>
                            )}
                        </span>
                    </span>
                    {selected && <Icon path={mdiCheckCircle} size={0.9} className="perk-card-check" aria-hidden />}
                </button>
            </li>
        );
    };

    const drawbacks = personalPerks.filter(isDrawback);
    const bonuses = personalPerks.filter((perk) => !isDrawback(perk));

    const commonPerks = [];
    for (const perk of seasonData.data.perks.common) {
        commonPerks.push(
            <span key={perk.id} className="common-perk">
                <span>
                    <img src={perk.imageLink} alt="" className="perk-image" />
                </span>
                <span>
                    <div className="perk-title">{perk.name}</div>
                    <div className="perk-description">{perk.description}</div>
                </span>
            </span>,
        );
    }

    let balanceState = "neutral";
    if (pointsTotal > 0) {
        balanceState = "positive";
    } else if (pointsTotal < 0) {
        balanceState = "negative";
    }

    return (
        <div className="display-wrapper" key="season-perks-display-wrapper">
            <div className="entity-page-wrapper" key="season-perks-display-wrapper">
                <div className="information-section common-perks">
                    <h2>
                        <Icon path={mdiInformation} size={1.5} className="icon-with-text" />
                        {t("Global Modifiers")}
                    </h2>
                    <div className="season-perks-common">{commonPerks}</div>
                </div>
                <div className="information-section personal-perks">
                    <div className="personal-perks-header">
                        <h2>
                            <Icon path={mdiPlusMinus} size={1.5} className="icon-with-text" />
                            {t("Personal Modifiers")}
                        </h2>
                        <div className="personal-perks-summary">
                            <span className={`points-balance ${balanceState}`} role="status">
                                {t("Point Balance:")} <strong>{pointsFormat.format(pointsTotal)}</strong>
                            </span>
                            <button
                                type="button"
                                className="perks-clear-button"
                                onClick={() => setSelectedPerks([])}
                                disabled={selectedPerks.length === 0}
                            >
                                {t("Clear")}
                            </button>
                        </div>
                    </div>
                    <div className="personal-perks-content">
                        <section className="perk-group drawbacks" aria-labelledby="perk-group-drawbacks">
                            <h3 id="perk-group-drawbacks">
                                {t("Drawbacks")}
                                <span className="perk-group-hint">{t("Earn modifier points")}</span>
                            </h3>
                            <ul className="perk-grid">{drawbacks.map(renderPerkCard)}</ul>
                        </section>
                        <section className="perk-group bonuses" aria-labelledby="perk-group-bonuses">
                            <h3 id="perk-group-bonuses">
                                {t("Bonuses")}
                                <span className="perk-group-hint">{t("Spend modifier points")}</span>
                            </h3>
                            <ul className="perk-grid">{bonuses.map(renderPerkCard)}</ul>
                        </section>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default SeasonPerks;
