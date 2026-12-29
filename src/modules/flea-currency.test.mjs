import { describe, expect, it } from "@rstest/core";
import {
    fillRubleFleaPrices,
    getAllowedFleaCurrencies,
    getCurrencyRates,
    getDefaultFleaCurrency,
    getItemFleaPrices,
} from "./flea-currency.mjs";

const currencyItemIds = {
    RUB: "rub-item",
    USD: "usd-item",
    EUR: "eur-item",
};

const currencyItems = {
    "rub-item": { basePrice: 1, buyFromTrader: [] },
    "usd-item": { basePrice: 121, buyFromTrader: [{ priceRUB: 180 }, { priceRUB: 176 }] },
    "eur-item": { basePrice: 127, buyFromTrader: [] },
};

describe("flea currencies", () => {
    it("allows all currencies when there are no restrictions", () => {
        expect(getAllowedFleaCurrencies([])).toEqual(["RUB", "USD", "EUR"]);
        expect(getAllowedFleaCurrencies(undefined)).toEqual(["RUB", "USD", "EUR"]);
        expect(getAllowedFleaCurrencies(["EUR", "USD"])).toEqual(["USD", "EUR"]);
    });

    it("defaults to rubles unless they aren't allowed", () => {
        expect(getDefaultFleaCurrency([])).toBe("RUB");
        expect(getDefaultFleaCurrency(["USD", "RUB"])).toBe("RUB");
        expect(getDefaultFleaCurrency(["EUR"])).toBe("EUR");
    });

    it("uses the cheapest trader price or the base price as the ruble rate", () => {
        expect(getCurrencyRates(currencyItemIds, currencyItems)).toEqual({ RUB: 1, USD: 176, EUR: 127 });
        expect(getCurrencyRates(undefined, currencyItems)).toEqual({ RUB: 1 });
    });
});

describe("fillRubleFleaPrices", () => {
    const rates = { RUB: 1, USD: 176, EUR: 184 };

    it("converts the default allowed currency when the item has no ruble prices", () => {
        const item = {
            lastLowPrice: null,
            avg24hPrice: null,
            prices: {
                USD: { lastLowPrice: 10, avg24hPrice: 12 },
                EUR: { lastLowPrice: 100, avg24hPrice: 110, low24hPrice: 90, changeLast48hPercent: 5 },
            },
        };
        expect(fillRubleFleaPrices(item, ["EUR"], rates)).toBe("EUR");
        expect(item.lastLowPrice).toBe(18400);
        expect(item.avg24hPrice).toBe(20240);
        expect(item.low24hPrice).toBe(16560);
        expect(item.changeLast48hPercent).toBe(5);
        expect(item.fleaPriceCurrency).toBe("EUR");
        // converted ruble fields aren't shown as ruble prices
        expect(getItemFleaPrices(item, "RUB")).toBeUndefined();
        expect(getItemFleaPrices(item, "EUR")).toBe(item.prices.EUR);
    });

    it("leaves items with ruble prices unchanged", () => {
        const item = { lastLowPrice: 5000, avg24hPrice: 5500, prices: { EUR: { lastLowPrice: 100 } } };
        expect(fillRubleFleaPrices(item, [], rates)).toBeUndefined();
        expect(item.lastLowPrice).toBe(5000);
        expect(getItemFleaPrices(item, "RUB")).toBe(item);
    });

    it("converts the legacy fields from the default currency when it isn't rubles", () => {
        const withPrices = {
            lastLowPrice: 205,
            avg24hPrice: 210,
            prices: { EUR: { lastLowPrice: 205, avg24hPrice: 210 } },
        };
        expect(fillRubleFleaPrices(withPrices, ["EUR"], rates)).toBe("EUR");
        expect(withPrices.lastLowPrice).toBe(37720);
        expect(withPrices.avg24hPrice).toBe(38640);
        expect(withPrices.prices.EUR.lastLowPrice).toBe(205);

        // the native prices are kept when the item has no per-currency prices
        const withoutPrices = { lastLowPrice: 100, avg24hPrice: null, prices: {} };
        expect(fillRubleFleaPrices(withoutPrices, ["EUR"], rates)).toBe("EUR");
        expect(withoutPrices.lastLowPrice).toBe(18400);
        expect(withoutPrices.prices.EUR).toEqual({ lastLowPrice: 100, avg24hPrice: null });

        const noFleaPrices = { lastLowPrice: null, avg24hPrice: null, prices: {} };
        expect(fillRubleFleaPrices(noFleaPrices, ["EUR"], rates)).toBeUndefined();
    });

    it("only converts allowed currencies", () => {
        const item = { lastLowPrice: null, avg24hPrice: null, prices: { USD: { lastLowPrice: 10 } } };
        expect(fillRubleFleaPrices(item, ["EUR"], rates)).toBeUndefined();
        expect(item.lastLowPrice).toBeNull();
    });
});
