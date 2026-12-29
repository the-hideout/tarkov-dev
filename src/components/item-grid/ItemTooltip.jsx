import { useTranslation } from "react-i18next";

import formatPrice from "../../modules/format-price.js";

function ItemTooltip(props) {
    const { t } = useTranslation();

    if (!props.pricePerSlot) {
        return false;
    }

    // the price can be shown in another currency than the ruble price used for the tiers
    const pricePerSlot = props.displayPricePerSlot || props.pricePerSlot;
    const currency = props.displayPricePerSlot ? props.displayCurrency : "RUB";

    return (
        <span className={"grid-item-tooltip"}>
            <div className={"grid-item-tooltip-title"}>{props.name}</div>
            <div>
                {t("Value")}: {formatPrice(pricePerSlot * props.slots, currency)}
            </div>
            <div>
                {t("Per slot")}: {formatPrice(pricePerSlot, currency)}
            </div>
            <div>
                {t("Sell to")}: {props.sellTo}
            </div>
        </span>
    );
}

export default ItemTooltip;
