import { useCallback, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";

import { selectFleaCurrencySetting, setFleaCurrency } from "#src/features/settings/settingsSlice";
import {
    fleaCurrencies,
    getAllowedFleaCurrencies,
    getDefaultFleaCurrency,
    getItemFleaPrices,
} from "../modules/flea-currency.mjs";

export { fleaCurrencies, getAllowedFleaCurrencies, getDefaultFleaCurrency, getItemFleaPrices };

const emptyArray = [];

// The flea market currency for the current game mode: the user's choice if it's allowed, otherwise the default.
// Reads allowed currencies from items data already in the store without triggering an items fetch;
// isLoaded is false until the items data has been loaded.
export default function useFleaCurrency() {
    const dispatch = useDispatch();
    const setting = useSelector(selectFleaCurrencySetting);
    const rawAllowedCurrencies = useSelector(
        (state) => state.items.data.handbook.fleaMarket?.allowedCurrencies ?? emptyArray,
    );
    const isLoaded = useSelector((state) => state.items.data.items.length > 0);

    const allowedCurrencies = useMemo(() => getAllowedFleaCurrencies(rawAllowedCurrencies), [rawAllowedCurrencies]);
    const defaultCurrency = getDefaultFleaCurrency(rawAllowedCurrencies);
    const fleaCurrency = setting && allowedCurrencies.includes(setting) ? setting : defaultCurrency;

    const setCurrency = useCallback(
        (currency) => {
            dispatch(setFleaCurrency(currency));
        },
        [dispatch],
    );

    return {
        fleaCurrency,
        defaultCurrency,
        allowedCurrencies,
        setFleaCurrency: setCurrency,
        isLoaded,
    };
}
