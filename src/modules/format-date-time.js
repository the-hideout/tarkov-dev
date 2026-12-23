// Locale-aware date/time and duration formatting built on the Intl APIs.

// Pick the best locale for formatting dates and numbers.
// The UI language (e.g. "en") decides the language, but if the browser reports a
// regional variant of that same language (e.g. "en-GB", "de-AT"), prefer it so the
// user gets their familiar date order, 12/24h clock, etc.
export function getDisplayLocale(language) {
    let baseLanguage;
    try {
        baseLanguage = new Intl.Locale(language).language;
    } catch {
        return undefined; // let Intl fall back to the runtime default
    }

    const browserLocales =
        typeof navigator === "undefined" ? [] : (navigator.languages ?? [navigator.language]).filter(Boolean);

    const regionalMatch = browserLocales.find((locale) => {
        try {
            return new Intl.Locale(locale).language === baseLanguage;
        } catch {
            return false;
        }
    });

    return regionalMatch ?? language;
}

// Format a date and time, e.g. "December 26, 2026 at 10:00 AM" / "26. Dezember 2026 um 10:00".
export function formatDateTime(date, locale, options = { dateStyle: "long", timeStyle: "short" }) {
    return new Intl.DateTimeFormat(locale, options).format(date);
}

const durationUnits = ["days", "hours", "minutes", "seconds"];
const singularUnits = { days: "day", hours: "hour", minutes: "minute", seconds: "second" };

// Format a duration object such as { days: 68, hours: 4, minutes: 0, seconds: 5 }
// as e.g. "68 days, 4 hours, 0 minutes, 5 seconds" in the given locale.
// Leading zero units are omitted; units after the first non-zero one are always shown,
// so a ticking countdown doesn't jump around. style is "long", "short" or "narrow".
export function formatDuration(duration, locale, style = "long") {
    const parts = Object.fromEntries(durationUnits.map((unit) => [unit, Math.max(0, duration[unit] ?? 0)]));
    const firstNonZero = durationUnits.findIndex((unit) => parts[unit] > 0);
    const shownUnits = firstNonZero === -1 ? ["seconds"] : durationUnits.slice(firstNonZero);

    if (typeof Intl.DurationFormat === "function") {
        const displayOptions = Object.fromEntries(
            durationUnits.map((unit) => [`${unit}Display`, shownUnits.includes(unit) ? "always" : "auto"]),
        );
        return new Intl.DurationFormat(locale, { style, ...displayOptions }).format(parts);
    }

    // Fallback for browsers without Intl.DurationFormat
    const formatted = shownUnits.map((unit) =>
        new Intl.NumberFormat(locale, {
            style: "unit",
            unit: singularUnits[unit],
            unitDisplay: style,
        }).format(parts[unit]),
    );

    if (typeof Intl.ListFormat === "function") {
        return new Intl.ListFormat(locale, {
            type: "unit",
            style: style === "long" ? "long" : "narrow",
        }).format(formatted);
    }
    return formatted.join(" ");
}
