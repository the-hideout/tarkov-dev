import { useMemo, useState, useEffect } from "react";
import { Tooltip } from "@mui/material";
import { useDispatch } from "react-redux";
import { useTranslation } from "react-i18next";
import { Icon } from "@mdi/react";
import { mdiTimerSand, mdiCloseBox, mdiCheckboxMarked, mdiProgressWrench } from "@mdi/js";

import BarterTooltip from "../barter-tooltip/index.jsx";
import formatPrice from "../../modules/format-price.js";

import { setCustomSellValue } from "../../features/items/index.js";

import "./index.css";

const ConditionalWrapper = ({ condition, wrapper, children }) => {
    return condition ? wrapper(children) : children;
};

function ItemCost({
    itemId,
    count,
    price = 0,
    displayPrice: shownPrice,
    displayCurrency = "RUB",
    vendor = { name: "N/A", normalizedName: "unknown" },
    priceType = "cash",
    priceDetails,
    isTool,
    allowAllSources = false,
    crafts,
    barters,
    useBarterIngredients,
    useCraftIngredients,
}) {
    const dispatch = useDispatch();
    const { t } = useTranslation();

    const [customPrice, setCustomPrice] = useState(price);
    const [editingCustomPrice, setEditingCustomPrice] = useState(false);

    useEffect(() => {
        setCustomPrice(price);
    }, [price, setCustomPrice]);

    if (barters && typeof useBarterIngredients === "undefined") {
        useBarterIngredients = true;
    }
    if (crafts && typeof useCraftIngredients === "undefined") {
        useCraftIngredients = true;
    }
    let { displayPrice, tooltip, displayImage } = useMemo(() => {
        // the price can be shown in another currency than the ruble price used for calculations
        const priceToShow = shownPrice ?? price;
        const currencyToShow = shownPrice ? displayCurrency : "RUB";
        let displayPrice = "";
        let tooltip = false;
        let displayImage = "";
        if (vendor.normalizedName !== "unknown") {
            displayImage = (
                <img
                    alt={vendor.name}
                    className="item-cost-barter-icon"
                    src={`${process.env.PUBLIC_URL}/images/traders/${vendor.normalizedName}-icon.jpg`}
                    loading="lazy"
                />
            );
        }
        if (priceType === "cached") {
            displayPrice = count;
            displayImage = <Icon path={mdiTimerSand} size={0.5} className="icon-with-text" />;
            tooltip = t("Flea market prices loading");
        } else if (isTool) {
            displayPrice = `${count} x ${formatPrice(price)} = ${formatPrice(count * price)}`;
        } else {
            displayPrice = (
                <span>
                    <span>{count} x </span>
                    <span
                        className={`no-click${editingCustomPrice ? " hidden" : ""}`}
                        onClick={(event) => {
                            setEditingCustomPrice(true);
                        }}
                    >
                        {formatPrice(priceToShow, currencyToShow)}
                        {priceType === "custom" ? "*" : ""}
                    </span>
                    <span className={`no-click${editingCustomPrice ? "" : " hidden"}`}>
                        <input
                            className="no-click item-cost-custom-price"
                            value={customPrice}
                            inputMode="numeric"
                            onChange={(e) => {
                                let sanitized = e.target.value.replaceAll(/[^0-9]/g, "");
                                if (sanitized) {
                                    sanitized = parseInt(sanitized);
                                }
                                setCustomPrice(sanitized);
                            }}
                        />
                        <span> ₽</span>
                        <Icon
                            path={mdiCheckboxMarked}
                            size={1}
                            className="icon-with-text no-click item-cost-muted-green"
                            onClick={(event) => {
                                dispatch(
                                    setCustomSellValue({
                                        itemId: itemId,
                                        price: customPrice,
                                    }),
                                );
                                setEditingCustomPrice(false);
                            }}
                        />
                        <Icon
                            path={mdiCloseBox}
                            size={1}
                            className="icon-with-text no-click item-cost-muted-red"
                            onClick={(event) => {
                                dispatch(
                                    setCustomSellValue({
                                        itemId: itemId,
                                        price: false,
                                    }),
                                );
                                setEditingCustomPrice(false);
                            }}
                        />
                    </span>
                    <span>{` = ${formatPrice(count * priceToShow, currencyToShow)}`}</span>
                </span>
            );
        }
        return { displayPrice: displayPrice, tooltip: tooltip, displayImage: displayImage };
    }, [
        dispatch,
        t,
        vendor,
        priceType,
        itemId,
        count,
        price,
        shownPrice,
        displayCurrency,
        isTool,
        customPrice,
        setCustomPrice,
        editingCustomPrice,
        setEditingCustomPrice,
    ]);

    if (priceType === "barter") {
        displayImage = (
            <img
                alt={t("Barter")}
                className="item-cost-barter-icon"
                loading="lazy"
                src={`${process.env.PUBLIC_URL}/images/icon-barter.png`}
            />
        );
        tooltip = (
            <BarterTooltip
                barter={priceDetails}
                allowAllSources={allowAllSources}
                barters={useBarterIngredients ? barters : false}
                crafts={useCraftIngredients ? crafts : false}
            />
        );
    } else if (priceType === "craft") {
        displayImage = <Icon path={mdiProgressWrench} size={0.6} className="craft-barter-icon sno-click" />;
        tooltip = (
            <BarterTooltip
                barter={priceDetails}
                allowAllSources={allowAllSources}
                barters={useBarterIngredients ? barters : false}
                crafts={useCraftIngredients ? crafts : false}
            />
        );
    } else if (priceType === "cash-sell" && !isTool && price !== 0) {
        displayPrice = <span className="item-cost-cash-sell">{displayPrice}</span>;
        tooltip = t("This item can only be sold to trader");
    }

    return (
        <ConditionalWrapper
            condition={tooltip}
            wrapper={(children) => {
                return (
                    <Tooltip placement="bottom" title={tooltip} arrow>
                        {children}
                    </Tooltip>
                );
            }}
        >
            <div>
                {displayImage}
                {displayPrice}
            </div>
        </ConditionalWrapper>
    );
}

export default ItemCost;
