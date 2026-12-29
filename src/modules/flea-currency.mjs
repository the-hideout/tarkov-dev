export const fleaCurrencies = ["RUB", "USD", "EUR"];

// an empty allowedCurrencies list means all currencies are allowed on the flea market
export function getAllowedFleaCurrencies(allowedCurrencies) {
    if (!allowedCurrencies?.length) {
        return fleaCurrencies;
    }
    return fleaCurrencies.filter((currency) => allowedCurrencies.includes(currency));
}

// RUB when it's allowed, otherwise the first allowed currency
export function getDefaultFleaCurrency(allowedCurrencies) {
    const allowed = getAllowedFleaCurrencies(allowedCurrencies);
    return allowed.includes("RUB") || allowed.length === 0 ? "RUB" : allowed[0];
}

// An item's flea prices (lastLowPrice, avg24hPrice, etc.) in the given currency, if it has any.
// The legacy item price fields are in rubles, so they're used for RUB when the item has no per-currency prices,
// unless they were filled in by converting another currency's prices.
export function getItemFleaPrices(item, currency) {
    if (item?.prices?.[currency]) {
        return item.prices[currency];
    }
    if (currency === "RUB" && item && !item.fleaPriceCurrency) {
        return item;
    }
    return undefined;
}

// The ruble value of one unit of each currency: the cheapest price a trader sells the currency item for,
// or its base price if no trader sells it. currencyItemIds maps currency codes to their item ids.
export function getCurrencyRates(currencyItemIds, items) {
    const rates = { RUB: 1 };
    for (const [currency, itemId] of Object.entries(currencyItemIds ?? {})) {
        if (currency === "RUB") {
            continue;
        }
        const currencyItem = items[itemId];
        if (!currencyItem) {
            continue;
        }
        const traderPrices = (currencyItem.buyFromTrader ?? [])
            .map((offer) => offer.priceRUB)
            .filter((price) => price > 0);
        const rate = traderPrices.length > 0 ? Math.min(...traderPrices) : currencyItem.basePrice;
        if (rate > 0) {
            rates[currency] = rate;
        }
    }
    return rates;
}

const convertedPriceFields = ["lastLowPrice", "avg24hPrice", "low24hPrice", "high24hPrice", "changeLast48h"];
const fleaPriceFields = [...convertedPriceFields, "changeLast48hPercent", "lastOfferCount", "lastScan"];

// Makes an item's legacy flea price fields (lastLowPrice, avg24hPrice, etc.) ruble values,
// so flea prices can be compared with trader prices:
// - the legacy fields are in the game mode's default flea currency, so when that isn't rubles
//   they're converted to rubles
// - when rubles are the default but the item has no ruble prices, they're filled in by converting
//   the item's prices in another allowed currency
// Returns the currency that was converted, or undefined if nothing was converted.
export function fillRubleFleaPrices(item, allowedCurrencies, rates) {
    const defaultCurrency = getDefaultFleaCurrency(allowedCurrencies);
    let currency;
    let prices;
    if (defaultCurrency !== "RUB") {
        currency = defaultCurrency;
        prices = item.prices?.[currency] ?? item;
    } else {
        if (item.lastLowPrice || item.avg24hPrice || !item.prices) {
            return undefined;
        }
        currency = getAllowedFleaCurrencies(allowedCurrencies).find(
            (allowed) => allowed !== "RUB" && item.prices[allowed],
        );
        prices = item.prices[currency];
    }
    const rate = rates[currency];
    if (!currency || !rate || !(prices.lastLowPrice || prices.avg24hPrice)) {
        return undefined;
    }
    // copy the native prices before overwriting the legacy fields they might come from
    prices = Object.fromEntries(
        fleaPriceFields.filter((field) => field in prices).map((field) => [field, prices[field]]),
    );
    if (!item.prices?.[currency]) {
        item.prices = { ...item.prices, [currency]: prices };
    }
    for (const field of convertedPriceFields) {
        if (typeof prices[field] === "number") {
            item[field] = Math.round(prices[field] * rate);
        }
    }
    if (typeof prices.changeLast48hPercent === "number") {
        item.changeLast48hPercent = prices.changeLast48hPercent;
    }
    item.fleaPriceCurrency = currency;
    return currency;
}
