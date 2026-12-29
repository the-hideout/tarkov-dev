// After a new deploy, hashed chunks from the previous build no longer exist on
// the server, so a page loaded before the deploy fails when it lazy-loads a
// route ("Loading chunk X failed" / "Loading CSS chunk X failed").
// Reloading fetches the new index.html (served with must-revalidate) and the
// current chunk names, which fixes it.

const STORAGE_KEY = "chunk-load-error-reload";
// Don't reload again if we already did so this recently; the error is then
// probably not caused by a stale build (e.g. the user is offline).
const RELOAD_COOLDOWN_MS = 30_000;

export function isChunkLoadError(error) {
    if (!error) {
        return false;
    }
    if (error.name === "ChunkLoadError" || error.code === "CSS_CHUNK_LOAD_FAILED") {
        return true;
    }
    const message = String(error.message ?? error).toLowerCase();
    return (
        /loading (css )?chunk .* failed/.test(message) ||
        message.includes("failed to fetch dynamically imported module") ||
        message.includes("importing a module script failed")
    );
}

/**
 * Reloads the page unless a chunk-error reload already happened within the
 * cooldown window. Returns true if a reload was started.
 */
export function reloadForChunkLoadError() {
    try {
        const lastReload = Number(window.sessionStorage.getItem(STORAGE_KEY));
        if (lastReload && Date.now() - lastReload < RELOAD_COOLDOWN_MS) {
            return false;
        }
        window.sessionStorage.setItem(STORAGE_KEY, String(Date.now()));
    } catch {
        // sessionStorage unavailable; without a loop guard, don't auto-reload
        return false;
    }
    window.location.reload();
    return true;
}

export function registerChunkLoadErrorHandler() {
    window.addEventListener("unhandledrejection", (event) => {
        if (isChunkLoadError(event.reason)) {
            reloadForChunkLoadError();
        }
    });
}
