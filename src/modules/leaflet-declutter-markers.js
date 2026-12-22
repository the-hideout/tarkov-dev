// Keeps markers that share an icon from being drawn on top of each other: when several of them would
// overlap only one is shown, and the rest appear as the map is zoomed in and there is room for them.

const HIDDEN_CLASS = "overlap-hidden";

function getIconKey(marker) {
    const icon = marker.options?.icon?.options;
    if (!icon || !marker._icon) {
        return undefined;
    }
    if (icon.iconUrl) {
        return icon.iconUrl;
    }
    // other html icons have their own text (extracts, place names...), so they are never "the same"
    return icon.className?.startsWith("boss-portrait-marker") ? icon.html : undefined;
}

// Orders the entries so each one is as far as possible from the ones before it, and stores that distance
// as the entry's room. Showing the entries whose room is at least an icon wide never overlaps two of them,
// and zooming in only ever adds markers. The distance is the larger of both axes because icons are square.
function setRoom(entries, placed) {
    const pending = [...entries];
    for (const entry of pending) {
        entry.room = Infinity;
        for (const other of placed) {
            entry.room = Math.min(
                entry.room,
                Math.max(Math.abs(entry.point.x - other.point.x), Math.abs(entry.point.y - other.point.y)),
            );
        }
    }
    while (pending.length > 0) {
        let next = 0;
        for (let i = 1; i < pending.length; i++) {
            if (pending[i].room > pending[next].room) {
                next = i;
            }
        }
        const [chosen] = pending.splice(next, 1);
        for (const entry of pending) {
            entry.room = Math.min(
                entry.room,
                Math.max(Math.abs(entry.point.x - chosen.point.x), Math.abs(entry.point.y - chosen.point.y)),
            );
        }
    }
}

export default function declutterMarkers(map) {
    const pane = map.getPane("markerPane");
    const wrapper = map.getContainer().closest(".map-page");
    let entries = [];
    let frame;

    // markers hidden by the search, the task filter or the active tasks setting don't take up any room
    const isFilteredOut = (element) =>
        element.classList.contains("not-shown") ||
        element.classList.contains("hidden-task") ||
        (element.classList.contains("inactive-quest-marker") && element.closest(".only-active-quest-markers"));

    const applyZoom = () => {
        const scale = map.getZoomScale(map.getZoom(), 0);
        // markers that still overlap at the maximum zoom are all shown, or they could never be reached
        const showAll = map.getZoom() >= map.getMaxZoom();
        for (const { marker, size, room } of entries) {
            const element = marker._icon;
            if (!element) {
                continue;
            }
            const hide = !showAll && room * scale < size && !marker.isPopupOpen();
            if (element.classList.contains(HIDDEN_CLASS) !== hide) {
                element.classList.toggle(HIDDEN_CLASS, hide);
            }
        }
        // ignore the class changes made here
        observer.takeRecords();
    };

    const refresh = () => {
        frame = undefined;
        if (!map._loaded) {
            return;
        }
        entries = [];
        const groups = {};
        map.eachLayer((marker) => {
            const key = getIconKey(marker);
            if (!key || isFilteredOut(marker._icon)) {
                return;
            }
            const icon = marker.options.icon.options;
            const entry = {
                marker,
                anchorX: icon.iconAnchor?.[0] ?? 0,
                point: map.project(marker.getLatLng(), 0),
                // a little more than the icon, as marker positions are rounded to whole pixels
                size: Math.max(...icon.iconSize) + 2,
            };
            groups[key] ??= { onLevel: [], offLevel: [] };
            groups[key][marker._icon.classList.contains("off-level") ? "offLevel" : "onLevel"].push(entry);
            entries.push(entry);
        });
        for (const { onLevel, offLevel } of Object.values(groups)) {
            // markers on the active level go first so a faded one never takes their place
            setRoom(onLevel, []);
            setRoom(offLevel, onLevel);
            // bosses sharing a point are fanned out, so the same portrait can be drawn at different offsets
            // from its point; ask for that much more room
            const group = [...onLevel, ...offLevel];
            const anchors = group.map((entry) => entry.anchorX);
            const spread = Math.max(...anchors) - Math.min(...anchors);
            for (const entry of group) {
                entry.size += spread;
            }
        }
        applyZoom();
    };

    // markers are added, removed and filtered from many places, and all of them end up changing the marker pane
    const observer = new MutationObserver(() => {
        frame ??= requestAnimationFrame(refresh);
    });
    observer.observe(pane, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    if (wrapper) {
        observer.observe(wrapper, { attributes: true, attributeFilter: ["class"] });
    }
    map.on("zoomend popupopen popupclose", applyZoom);
}
