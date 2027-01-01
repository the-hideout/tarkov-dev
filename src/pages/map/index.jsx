import { useEffect, useRef, useMemo, useCallback, useLayoutEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useParams, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
//import ResizeObserver from "resize-observer-polyfill";

import L from "leaflet";
// Imported before leaflet.css so Leaflet's rules take precedence, as they did when this was in App.css
import "../../styles/mapSearch.css";
import "leaflet/dist/leaflet.css";
import "leaflet-fullscreen/dist/Leaflet.fullscreen.js";
import "leaflet-fullscreen/dist/leaflet.fullscreen.css";
import "../../modules/leaflet-control-coordinates.js";
import "../../modules/leaflet-control-groupedlayer.js";
import "../../modules/leaflet-control-raid-info.js";
import "../../modules/leaflet-control-map-search.js";
import "../../modules/leaflet-control-map-settings.js";
import "../../styles/mapSettings.css";

import { setPlayerPosition } from "#src/features/settings/settingsSlice";

import { useMapImages } from "../../features/maps/index.js";
import useItemsData, { useHandbookData } from "../../features/items/index.js";
import useQuestsData from "../../features/quests/index.js";

import staticMapMarkers from "../../data/maps_static.json";
import rawMapsData from "../../data/maps.json";

import Time from "../../components/Time.jsx";
import SEO from "../../components/SEO.jsx";

import ErrorPage from "../error-page/index.jsx";

import useStateWithLocalStorage from "../../hooks/useStateWithLocalStorage.jsx";

import "./index.css";
import images from "./map-images.mjs";

const showStaticMarkers = false;
const showMarkersBounds = false;
const showTestPlayerMarker = false;
const showElevation = false;
const svgFromGit = false;

function getCRS(mapData) {
    let scaleX = 1;
    let scaleY = 1;
    let marginX = 0;
    let marginY = 0;
    if (mapData) {
        if (mapData.transform) {
            scaleX = mapData.transform[0];
            scaleY = mapData.transform[2] * -1;
            marginX = mapData.transform[1];
            marginY = mapData.transform[3];
        }
    }
    return L.extend({}, L.CRS.Simple, {
        transformation: new L.Transformation(scaleX, marginX, scaleY, marginY),
        projection: L.extend({}, L.Projection.LonLat, {
            project: (latLng) => {
                return L.Projection.LonLat.project(applyRotation(latLng, mapData.coordinateRotation));
            },
            unproject: (point) => {
                return applyRotation(L.Projection.LonLat.unproject(point), mapData.coordinateRotation * -1);
            },
        }),
    });
}

function applyRotation(latLng, rotation) {
    if (!latLng.lng && !latLng.lat) {
        return L.latLng(0, 0);
    }
    if (!rotation) {
        return latLng;
    }

    const angleInRadians = (rotation * Math.PI) / 180;
    const cosAngle = Math.cos(angleInRadians);
    const sinAngle = Math.sin(angleInRadians);

    const { lng: x, lat: y } = latLng;
    const rotatedX = x * cosAngle - y * sinAngle;
    const rotatedY = x * sinAngle + y * cosAngle;
    return L.latLng(rotatedY, rotatedX);
}

function pos(position) {
    return [position.z, position.x];
}

function getScaledBounds(bounds, scaleFactor) {
    // Calculate the center point of the bounds
    const centerX = (bounds[0][0] + bounds[1][0]) / 2;
    const centerY = (bounds[0][1] + bounds[1][1]) / 2;

    // Calculate the new width and height
    const width = bounds[1][0] - bounds[0][0];
    const height = bounds[1][1] - bounds[0][1];
    const newWidth = width * scaleFactor;
    const newHeight = height * scaleFactor;

    // Update the coordinates of the two points defining the bounds
    const newBounds = [
        [centerY - newHeight / 2, centerX - newWidth / 2],
        [centerY + newHeight / 2, centerX + newWidth / 2],
    ];

    // console.log("Initial Rectangle:", bounds);
    // console.log("Scaled Rectangle:", newBounds);
    // console.log("Center:", L.bounds(bounds).getCenter(true));

    return newBounds;
}

function checkMarkerBounds(position, markerBounds) {
    if (position.x < markerBounds.TL.x) {
        markerBounds.TL.x = position.x;
    }
    if (position.z > markerBounds.TL.z) {
        markerBounds.TL.z = position.z;
    }
    if (position.x > markerBounds.BR.x) {
        markerBounds.BR.x = position.x;
    }
    if (position.z < markerBounds.BR.z) {
        markerBounds.BR.z = position.z;
    }
}

function getBounds(bounds) {
    if (!bounds) {
        return undefined;
    }
    return L.latLngBounds([bounds[0][1], bounds[0][0]], [bounds[1][1], bounds[1][0]]);
    //return [[bounds[0][1], bounds[0][0]], [bounds[1][1], bounds[1][0]]];
}

function markerIsOnLayer(marker, layer) {
    if (!layer?.options?.extents) {
        return true;
    }
    var top = marker.options.top || marker.options.position.y;
    var bottom = marker.options.bottom || marker.options.position.y;
    for (const extent of layer.options.extents) {
        if (top >= extent.height[0] && bottom < extent.height[1]) {
            let containedType = "partial";
            if (bottom >= extent.height[0] && top <= extent.height[1]) {
                containedType = "full";
            }
            if (extent.bounds) {
                for (const boundsArray of extent.bounds) {
                    const bounds = getBounds(boundsArray);
                    if (bounds.contains(pos(marker.options.position))) {
                        return containedType;
                    }
                }
            } else {
                return containedType;
            }
        }
    }
    return false;
}

function markerIsOnActiveLayer(marker) {
    if (!marker.options.position) {
        return true;
    }

    const map = marker._map;

    // check if marker is completely contained by inactive layer
    const overlays = map.layerControl._layers
        .map((l) => l.layer)
        .filter((l) => Boolean(l.options.extents) && l.options.overlay);
    for (const layer of overlays) {
        for (const extent of layer.options.extents) {
            if (markerIsOnLayer(marker, layer) === "full" && !map.hasLayer(layer) && extent.bounds) {
                return false;
            }
        }
    }

    // check if marker is on active overlay
    const activeOverlay = Object.values(map._layers).find((l) => l.options?.extents && l.options?.overlay);
    if (activeOverlay && markerIsOnLayer(marker, activeOverlay)) {
        return true;
    }

    // check if marker is on base layer
    const baseLayer = Object.values(map._layers).find((l) => l.options?.extents && !L.options?.overlay);
    if (!activeOverlay && markerIsOnLayer(marker, baseLayer)) {
        return true;
    }

    return false;
}

function checkMarkerForActiveLayers(event) {
    const marker = event.target || event;
    const outline = marker.options.outline;
    const onLevel = markerIsOnActiveLayer(marker);
    if (onLevel) {
        marker._icon?.classList.remove("off-level");
        if (outline) {
            outline._path?.classList.remove("off-level");
        }
    } else {
        marker._icon?.classList.add("off-level");
        if (outline) {
            outline._path?.classList.add("off-level");
        }
    }
    /*if (marker.options.activeQuest === true) {
        marker._icon.classList.add('active-quest-marker');
        marker._icon.classList.remove('inactive-quest-marker');
    } else if (marker.options.activeQuest === false) {
        marker._icon.classList.remove('active-quest-marker');
        marker._icon.classList.add('inactive-quest-marker');
    }*/
}

function mouseHoverOutline(event) {
    const outline = event.target.options.outline;
    if (event.originalEvent.type === "mouseover") {
        outline._path.classList.remove("not-shown");
    } else if (!outline._path.classList.contains("force-show")) {
        outline._path.classList.add("not-shown");
    }
}

function toggleForceOutline(event) {
    const outline = event.target.options.outline;
    outline._path.classList.toggle("force-show");
    if (outline._path.classList.contains("force-show")) {
        outline._path.classList.remove("not-shown");
    }
    activateMarkerLayer(event);
}

function activateMarkerLayer(event) {
    const marker = event.target || event;
    if (markerIsOnActiveLayer(marker)) {
        return;
    }
    const activeLayers = Object.values(marker._map._layers).filter((l) => l.options?.extents && l.options?.overlay);
    for (const layer of activeLayers) {
        layer.removeFrom(marker._map);
    }
    const heightLayers = marker._map.layerControl._layers
        .filter((l) => l.layer.options.extents && l.layer.options.overlay)
        .map((l) => l.layer);
    for (const layer of heightLayers) {
        if (markerIsOnLayer(marker, layer)) {
            layer.addTo(marker._map);
            break;
        }
    }
}

function outlineToPoly(outline) {
    if (!outline) {
        return [];
    }
    return outline.map((vector) => [vector.z, vector.x]);
}

function addElevation(item, popup) {
    if (!showElevation) {
        return;
    }
    const elevationContent = L.DomUtil.create("div", undefined, popup);
    elevationContent.textContent = `Elevation: ${item.position.y.toFixed(2)}`;
    if (item.top && item.bottom && item.top !== item.position.y && item.bottom !== item.position.y) {
        const heightContent = L.DomUtil.create("div", undefined, popup);
        heightContent.textContent = `Top ${item.top.toFixed(2)}, bottom: ${item.bottom.toFixed(2)}`;
    }
}

// each boss gets its own outline colour, derived from a hash of its id so the same boss always has the
// same colour on every map without new bosses needing a colour assigned by hand
function bossOutlineColor(bossId) {
    // 32-bit FNV-1a
    let hash = 0x811c9dc5;
    for (let i = 0; i < bossId.length; i++) {
        hash ^= bossId.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    // finalize (murmur3 fmix32) so ids that differ by a character or two still land far apart
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x85ebca6b);
    hash ^= hash >>> 13;
    hash = Math.imul(hash, 0xc2b2ae35);
    hash ^= hash >>> 16;
    hash >>>= 0;
    const hue = hash % 360;
    // a few lightness steps so bosses with similar hues are still told apart
    const lightness = [50, 62, 74][Math.floor(hash / 360) % 3];
    return `hsl(${hue} 80% ${lightness}%)`;
}

// bosses that share a spawn point are stacked: the first visible boss shows a badge with the count,
// and hovering (or tapping) it fans the other bosses out around it so each can be clicked
const bossStackIconSize = 28;
const bossStackPopupOffset = [0, 7]; // Leaflet's default popup offset
const bossStackCollapseDelay = 250;

// the collapsed stack's icon: a pie with a wedge of each visible boss's portrait, ringed by their colours
function renderBossStackPie(inner, members) {
    let pie = inner.querySelector(".boss-stack-pie");
    if (members.length < 2) {
        pie?.remove();
        inner.classList.remove("boss-stack-has-pie");
        return;
    }
    const signature = members.map((marker) => marker.bossStackSlice.key).join(",");
    inner.classList.add("boss-stack-has-pie");
    if (pie?.dataset.signature === signature) {
        return;
    }
    pie?.remove();
    pie = L.DomUtil.create("div", "boss-stack-pie");
    pie.dataset.signature = signature;
    inner.prepend(pie);

    const sliceAngle = 360 / members.length;
    // the ring: one arc in each boss's colour, starting at the top and going clockwise like the wedges
    const stops = members.map((marker, index) => {
        const color = marker.bossStackSlice.color || "#d94a4a";
        return `${color} ${index * sliceAngle}deg ${(index + 1) * sliceAngle}deg`;
    });
    pie.style.background = `conic-gradient(${stops.join(", ")})`;

    const slices = L.DomUtil.create("div", "boss-stack-pie-slices", pie);
    members.forEach((marker, index) => {
        const start = index * sliceAngle;
        const end = start + sliceAngle;
        // the wedge, with points around its arc well outside the circle, which the round container then trims
        const points = ["50% 50%"];
        const steps = Math.max(1, Math.ceil(sliceAngle / 30));
        for (let step = 0; step <= steps; step++) {
            const angle = ((start + ((end - start) * step) / steps) * Math.PI) / 180;
            points.push(`${50 + 75 * Math.sin(angle)}% ${50 - 75 * Math.cos(angle)}%`);
        }
        const wedge = L.DomUtil.create("div", "boss-stack-pie-slice", slices);
        wedge.style.clipPath = `polygon(${points.join(", ")})`;
        const image = L.DomUtil.create("img", undefined, wedge);
        image.src = marker.bossStackSlice.image;
        image.alt = "";
        if (!marker.bossStackSlice.portrait) {
            image.classList.add("no-portrait");
        }
        // every portrait stays centred on the whole icon, so the wedges read as one face split between the bosses
    });
}

function layoutBossStack(stack) {
    const visible = stack.members.filter((marker) => marker._icon);
    if (visible.length < 2) {
        stack.expanded = false;
    }
    const others = visible.length - 1;
    // keep neighbouring icons from overlapping when there are many bosses around the circle
    const radius = Math.round(
        others > 2 ? Math.max(34, (bossStackIconSize + 4) / (2 * Math.sin(Math.PI / others))) : 34,
    );
    visible.forEach((marker, index) => {
        const icon = marker._icon;
        const primary = index === 0;
        let dx = 0;
        let dy = 0;
        if (!primary && stack.expanded) {
            const angle = -Math.PI / 2 + ((index - 1) * 2 * Math.PI) / others;
            dx = Math.round(Math.cos(angle) * radius);
            dy = Math.round(Math.sin(angle) * radius);
        }
        icon.classList.toggle("boss-stack-primary", primary);
        icon.classList.toggle("boss-stack-hidden", !primary && !stack.expanded);
        icon.classList.toggle("boss-stack-expanded", stack.expanded);
        icon.style.setProperty("--boss-stack-radius", `${radius}px`);
        const inner = icon.querySelector(".boss-stack-icon");
        if (inner) {
            inner.style.transform = dx || dy ? `translate(${dx}px, ${dy}px)` : "";
            // once fanned out, the first boss shows just its own portrait again
            renderBossStackPie(inner, primary && !stack.expanded ? visible : []);
        }
        const badge = icon.querySelector(".boss-stack-badge");
        if (badge) {
            badge.textContent = primary && visible.length > 1 ? String(visible.length) : "";
        }
        const popup = marker.getPopup();
        if (popup) {
            popup.options.offset = L.point(bossStackPopupOffset[0] + dx, bossStackPopupOffset[1] + dy);
        }
        // raise the fanned out bosses above nearby markers, and above the first boss and its backdrop
        // even when riseOnHover lifts the first boss by its riseOffset
        marker.setZIndexOffset(stack.expanded ? (primary ? 10000 : 20000) : 0);
    });
}

function expandBossStack(stack) {
    clearTimeout(stack.collapseTimer);
    if (stack.expanded || stack.members.filter((marker) => marker._icon).length < 2) {
        return;
    }
    stack.expanded = true;
    layoutBossStack(stack);
}

function collapseBossStack(stack) {
    clearTimeout(stack.collapseTimer);
    if (!stack.expanded) {
        return;
    }
    stack.expanded = false;
    stack.members.forEach((marker) => marker.closePopup());
    layoutBossStack(stack);
}

function scheduleBossStackCollapse(stack) {
    clearTimeout(stack.collapseTimer);
    stack.collapseTimer = setTimeout(() => {
        // stay open while the popup of one of the bosses is showing
        if (stack.hovered || stack.members.some((marker) => marker.isPopupOpen())) {
            return;
        }
        collapseBossStack(stack);
    }, bossStackCollapseDelay);
}

function addMarkerToBossStack(stack, marker) {
    stack.members.push(marker);
    marker.on("add remove", () => layoutBossStack(stack));
    marker.on("mouseover", () => {
        stack.hovered = true;
        expandBossStack(stack);
    });
    marker.on("mouseout", () => {
        stack.hovered = false;
        scheduleBossStackCollapse(stack);
    });
    // touch screens have no hover, so a tap opens the stack too
    marker.on("click", () => expandBossStack(stack));
    marker.on("popupclose", () => scheduleBossStackCollapse(stack));
}

function Map() {
    let { currentMap } = useParams();
    const [searchParams] = useSearchParams();

    const settings = useSelector((state) => state.settings[state.settings.gameMode]);

    const focusItem = useRef(searchParams.get("q") ? searchParams.get("q").split(",") : []);

    const { t } = useTranslation();
    const dispatch = useDispatch();
    const tMaps = useCallback(
        (string) => {
            return t(string, { ns: "maps" });
        },
        [t],
    );

    const [savedMapSettings, setSavedMapSettings] = useStateWithLocalStorage("savedMapSettings", {
        style: "svg",
        hiddenGroups: [],
        hiddenLayers: [],
        collapsedGroups: [],
        showOnlyActiveTasks: false,
        expandMapLegend: false,
        expandSearch: false,
        alwaysShowSnipers: true,
        alwaysShowExtracts: false,
        alwaysShowHazardBounds: false,
        hiddenTasks: [],
    });

    const mapSettingsRef = useRef(savedMapSettings);
    const updateSavedMapSettings = useCallback(() => {
        setSavedMapSettings({ ...mapSettingsRef.current });
    }, [setSavedMapSettings]);

    const markerBoundsRef = useRef({});

    const getViewableHeight = () => {
        const menuHeight = document.querySelector(".navigation")?.offsetHeight || 0;
        const bannerHeight = document.querySelector(".MuiBox-root")?.offsetHeight || 0;
        const cookieConsentHeight = document.querySelector(".CookieConsent")?.offsetHeight || 0;
        let viewableHeight = window.innerHeight - menuHeight - bannerHeight - cookieConsentHeight;
        if (viewableHeight < 100) {
            viewableHeight = window.innerHeight;
        }
        return viewableHeight;
    };

    useEffect(() => {
        const viewableHeight = getViewableHeight();

        document.documentElement.style.setProperty("--display-height", `${viewableHeight}px`);

        return function cleanup() {
            document.documentElement.style.setProperty("--display-height", `auto`);
        };
    });

    const playerPosition = useSelector((state) => state.settings.playerPosition);
    // if playerPosition is set, user already has used TarkovMonitor
    // so we can hide the TarkovMonitor link in the settings control
    const playerPositionUsedRef = useRef(!!playerPosition);

    const ref = useRef();
    const mapRef = useRef(null);

    const [mapHeight, setMapHeight] = useState(500); // stores the maximum size of the map canvas

    // when the window resizes, update the size of the maximum map canvas
    useLayoutEffect(() => {
        function updateSize() {
            const viewableHeight = getViewableHeight();
            setMapHeight(viewableHeight);
        }
        window.addEventListener("resize", updateSize);
        updateSize();
        return () => window.removeEventListener("resize", updateSize);
    }, []);

    // when the maximum map canvas size changes, update the map container height
    useEffect(() => {
        const mapContainer = document.getElementById("leaflet-map");
        if (mapContainer) {
            mapContainer.style.height = `${mapHeight}px`;
        }
    }, [mapHeight]);

    const onMapContainerRefChange = useCallback(
        (node) => {
            if (node) {
                node.style.height = `${mapHeight}px`;
            }
            if (mapRef.current) {
                mapRef.current.invalidateSize({ animate: false });
            }
        },
        [mapHeight],
    );

    useEffect(() => {
        ref?.current?.resetTransform();
    }, [currentMap]);

    const { data: items } = useItemsData();
    const { data: quests } = useQuestsData();
    const { data: handbook } = useHandbookData();

    let allMaps = useMapImages();

    const mapData = useMemo(() => {
        if (allMaps[currentMap]) {
            return allMaps[currentMap];
        }
        // fallback to map-2d if interactive map not available
        for (const key in allMaps) {
            if (key.startsWith(currentMap)) {
                return allMaps[key];
            }
        }
    }, [allMaps, currentMap]);

    // create the leaflet map on first page render
    useEffect(() => {
        if (mapRef.current) {
            return;
        }
        const map = L.map("leaflet-map", {
            zoomSnap: 0.1,
            scrollWheelZoom: true,
            wheelPxPerZoomLevel: 120,
            attributionControl: false,
            crs: L.CRS.Simple,
            maxBounds: [
                [0, 0],
                [10, 10],
            ],
            minZoom: 1,
            maxZoom: 1,
        });
        if (playerPositionUsedRef.current) {
            map._container.classList.add("player-position-shown");
        }

        const layerControl = L.control
            .groupedLayers(null, null, {
                position: "topleft",
                collapsed: !mapSettingsRef.current.expandMapLegend,
                groupCheckboxes: true,
                groupsCollapsable: true,
                exclusiveOptionalGroups: [tMaps("Levels")],
                sortLayers: false,
            })
            .addTo(map);
        layerControl.on("layerToggle", (e) => {
            const layerState = e.detail;
            if (!layerState.checked) {
                mapSettingsRef.current.hiddenLayers.push(layerState.key);
            } else {
                mapSettingsRef.current.hiddenLayers = mapSettingsRef.current.hiddenLayers.filter(
                    (key) => key !== layerState.key,
                );
            }
            updateSavedMapSettings();
        });
        layerControl.on("groupToggle", (e) => {
            const groupState = e.detail;
            for (const groupLayer of layerControl._layers) {
                if (groupLayer.group?.key !== groupState.key) {
                    continue;
                }
                if (!groupState.checked) {
                    mapSettingsRef.current.hiddenLayers.push(groupLayer.key);
                } else {
                    mapSettingsRef.current.hiddenLayers = mapSettingsRef.current.hiddenLayers.filter(
                        (key) => key !== groupLayer.key,
                    );
                }
            }
            if (!groupState.checked) {
                mapSettingsRef.current.hiddenGroups.push(groupState.key);
            } else {
                mapSettingsRef.current.hiddenGroups = mapSettingsRef.current.hiddenGroups.filter(
                    (key) => key !== groupState.key,
                );
            }
            updateSavedMapSettings();
        });
        layerControl.on("groupCollapseToggle", (e) => {
            const groupState = e.detail;
            if (groupState.collapsed) {
                mapSettingsRef.current.collapsedGroups.push(groupState.key);
            } else {
                mapSettingsRef.current.collapsedGroups = mapSettingsRef.current.collapsedGroups.filter(
                    (key) => key !== groupState.key,
                );
            }
            updateSavedMapSettings();
        });

        map.on("overlayremove", (e) => {
            if (e.group?.key !== "Loose Loot") {
                return;
            }
            for (const id in e.layer._layers) {
                const marker = e.layer._layers[id];
                const categories = marker.options.categories;
                categoryLoop: for (const category of categories) {
                    if (category === e.layer.key) {
                        continue;
                    }
                    for (const groupLayer of layerControl._layers) {
                        if (groupLayer.key !== category) {
                            continue;
                        }
                        if (groupLayer.layer._map) {
                            marker.addTo(map);
                            break categoryLoop;
                        }
                    }
                }
            }
        });

        map.layerControl = layerControl;

        map.addControl(
            new L.Control.Fullscreen({
                title: {
                    false: tMaps("View Fullscreen"),
                    true: tMaps("Exit Fullscreen"),
                },
            }),
        );

        L.control
            .coordinates({
                decimals: 2,
                labelTemplateLat: "z: {y}",
                labelTemplateLng: "x: {x}",
                enableUserInput: false,
                wrapCoordinate: false,
                position: "bottomright",
                customLabelFcn: (latLng, opts) => {
                    return `x: ${latLng.lng.toFixed(2)} z: ${latLng.lat.toFixed(2)}`;
                },
            })
            .addTo(map);

        map.settingsControl = L.control
            .mapSettings({
                hidden: false,
                position: "bottomright",
                activeTasksChecked: mapSettingsRef.current.showOnlyActiveTasks,
                activeTasksLabel: tMaps("Only show markers for active tasks"),
                expandMapLegendChecked: mapSettingsRef.current.expandMapLegend,
                expandMapLegendLabel: tMaps("Don't collapse layers control"),
                expandSearchChecked: mapSettingsRef.current.expandSearch,
                expandSearchLabel: tMaps("Don't collapse search control"),
                playerLocationLabel: tMaps("Use TarkovMonitor to show your position"),
                alwaysShowSnipers: mapSettingsRef.current.alwaysShowSnipers ?? true,
                alwaysShowSnipersLabel: tMaps("Always show snipers"),
                alwaysShowExtracts: !!mapSettingsRef.current.alwaysShowExtracts,
                alwaysShowExtractsLabel: tMaps("Always show extracts"),
                alwaysShowHazardBounds: mapSettingsRef.current.alwaysShowHazardBounds ?? false,
                alwaysShowHazardBoundsLabel: tMaps("Always show hazard outlines"),
                collapsed: true,
            })
            .addTo(map);
        map.settingsControl.on("settingChanged", (e) => {
            if (e.settingName === "expandMapLegend") {
                layerControl.setCollapse(!e.settingValue);
            }
            if (e.settingName === "expandSearch") {
                map.searchControl.setCollapse(!e.settingValue);
            }
            if (e.settingName === "alwaysShowSnipers") {
                if (e.settingValue) {
                    map._container.classList.add("always-show-snipers");
                } else {
                    map._container.classList.remove("always-show-snipers");
                }
            }
            if (e.settingName === "alwaysShowExtracts") {
                if (e.settingValue) {
                    map._container.classList.add("always-show-extracts");
                } else {
                    map._container.classList.remove("always-show-extracts");
                }
            }
            if (e.settingName === "alwaysShowHazardBounds") {
                if (e.settingValue) {
                    map._container.classList.add("always-show-hazard-bounds");
                } else {
                    map._container.classList.remove("always-show-hazard-bounds");
                }
            }
            mapSettingsRef.current[e.settingName] = e.settingValue;
            updateSavedMapSettings();
        });
        if (mapSettingsRef.current.alwaysShowSnipers ?? true) {
            map._container.classList.add("always-show-snipers");
        }
        if (mapSettingsRef.current.alwaysShowExtracts ?? false) {
            map._container.classList.add("always-show-extracts");
        }
        if (mapSettingsRef.current.alwaysShowHazardBounds ?? false) {
            map._container.classList.add("always-show-hazard-bounds");
        }

        map.raidInfoControl = L.control
            .raidInfo({
                position: "topright",
                durationLabel: t("Duration"),
                playersLabel: t("Players"),
                bylabel: t("By"),
            })
            .addTo(map);

        map.searchControl = L.control
            .mapSearch({
                searchTitle: tMaps("Search"),
                placeholderText: tMaps("Task, item or container..."),
                descriptionText: tMaps("Supports multisearch (e.g. 'labs, ledx, bitcoin')"),
                taskFilterTitle: tMaps("Task Filter"),
                taskFilterPlaceholderText: tMaps("Task name"),
                showAllButtonText: tMaps("All"),
                hideAllButtonText: tMaps("None"),
                collapsed: !mapSettingsRef.current.expandSearch,
                hiddenTasks: mapSettingsRef.current.hiddenTasks,
            })
            .addTo(map);

        map.searchControl.on("hiddenTasksChanged", (e) => {
            mapSettingsRef.current.hiddenTasks = e.tasks;
            updateSavedMapSettings();
        });
        //L.control.scale({position: 'bottomright'}).addTo(map);

        mapRef.current = map;

        const mapDiv = document.getElementById("leaflet-map");
        const resizeObserver = new ResizeObserver(() => {
            //map.invalidateSize();
            //window.dispatchEvent(new Event('resize'));
        });
        resizeObserver.observe(mapDiv);

        // Get the map container element
        const mapContainer = map.getContainer();

        // Add a 'wheel' event listener to the map container
        mapContainer.addEventListener(
            "wheel",
            function (event) {
                // Check if the Ctrl key is pressed
                if (!event.ctrlKey) {
                    return;
                }
                // Prevent default map zooming behavior if desired
                L.DomEvent.preventDefault(event);
                L.DomEvent.stopPropagation(event);

                // Your custom logic for Ctrl + mousewheel goes here
                const increase = event.wheelDeltaY > 0;
                const levels = Object.values(layerControl._layers)
                    .filter((l) => l.layer.options.layerType === "level")
                    .map((l) => l.layer);
                let activeIndex = -1;
                for (let i = 0; i < levels.length; i++) {
                    const level = levels[i];
                    if (level._map) {
                        // we've found the active level, so we store the index and remove it from the map
                        activeIndex = i;
                        level.removeFrom(map);
                        break;
                    }
                }
                if (activeIndex === -1) {
                    // there was no active index, so we set the active index manually
                    if (increase) {
                        activeIndex = 0;
                    } else {
                        activeIndex = levels.length - 1;
                    }
                } else if (increase) {
                    activeIndex++;
                } else {
                    activeIndex--;
                }
                if (activeIndex < 0) {
                    // active index went down from the first level, so don't display a level and just show the main map
                    return;
                }
                if (activeIndex > levels.length - 1) {
                    // active index went up from the last level, so don't display a level and just show the main map
                    return;
                }
                levels[activeIndex].addTo(map);
            },
            { capture: true },
        );
    }, [t, tMaps, updateSavedMapSettings]);

    useEffect(() => {
        if (!mapRef.current?.searchControl) {
            return;
        }
        mapRef.current.searchControl.options.quests = quests;
    }, [quests]);

    useEffect(() => {
        mapRef.current?.settingsControl?.setActiveTasksSettingVisible(settings.useTarkovTracker);
    }, [settings.useTarkovTracker]);

    // active tasks are only known when using TarkovTracker, so the saved setting is ignored without it
    const showOnlyActiveTasks = settings.useTarkovTracker && savedMapSettings.showOnlyActiveTasks;

    useEffect(() => {
        mapRef.current?.searchControl?.setOnlyActiveTasks(showOnlyActiveTasks);
    }, [showOnlyActiveTasks]);

    const categories = useMemo(() => {
        return {
            "extract_pmc": tMaps("PMC"),
            "extract_shared": tMaps("Shared"),
            "extract_scav": tMaps("Scav"),
            "extract_transit": tMaps("Transit"),
            "spawn_sniper_scav": tMaps("Sniper Scav"),
            "spawn_pmc": tMaps("PMC"),
            "spawn_scav": tMaps("Scav"),
            "spawn_boss": tMaps("Boss"),
            "quest_item": tMaps("Item"),
            "quest_objective": tMaps("Objective"),
            "lock": tMaps("Locks"),
            "lever": tMaps("Lever"),
            "stationarygun": tMaps("Stationary Gun"),
            "switch": tMaps("Switch"),
            "place-names": tMaps("Place Names"),
            "btr-stop": tMaps("BTR Stop"),
            "player-position": tMaps("Player Position"),
        };
    }, [tMaps]);

    const getLayerOptions = useCallback(
        (layerKey, groupKey, layerName, imageUrl) => {
            return {
                groupKey,
                layerKey,
                groupName: tMaps(groupKey),
                layerName: layerName || categories[layerKey] || layerKey,
                groupHidden: Boolean(mapSettingsRef.current.hiddenGroups?.includes(groupKey)),
                layerHidden: Boolean(mapSettingsRef.current.hiddenLayers?.includes(layerKey)),
                image: (imageUrl ??= images[layerKey]
                    ? `${process.env.PUBLIC_URL}/maps/interactive/${images[layerKey]}.png`
                    : undefined),
                groupCollapsed: Boolean(mapSettingsRef.current.collapsedGroups?.includes(groupKey)),
            };
        },
        [tMaps, categories],
    );

    const addLayer = useCallback(
        // extraOptions: more layer control options, such as a parent layer or an imageStyle for the legend image
        (layer, layerKey, groupKey, layerName, imageUrl, extraOptions) => {
            /*for (const layerId in layer._layers) {
            const l = layer._layers[layerId];
            l.options.layerKey = layerKey;
            l.options.groupKey = groupKey;
        };*/
            layer.key = layerKey;
            const layerOptions = { ...getLayerOptions(layerKey, groupKey, layerName, imageUrl), ...extraOptions };
            if (!layerOptions.layerHidden) {
                layer.addTo(mapRef.current);
            }
            mapRef.current.layerControl.addOverlay(layer, layerOptions.layerName, layerOptions);
        },
        [getLayerOptions],
    );

    const getReactLink = (path, contents) => {
        const a = L.DomUtil.create("a");
        a.setAttribute("href", path);
        a.setAttribute("target", "_blank");
        a.append(contents);
        // a.addEventListener('click', (event) => {
        //     navigate(path);
        //     event.preventDefault();
        // });
        return a;
    };

    const focusOnPoi = (id) => {
        for (const marker of Object.values(mapRef.current._layers)) {
            // lock markers use their key's id, so an individual lock is found by its lockId
            if (marker.options.id !== id && marker.options.lockId !== id) {
                continue;
            }
            mapRef.current.flyTo(pos(marker.options.position));
            marker.fire("click");
            return true;
        }
        return false;
    };

    const getPoiLinkElement = useCallback((id, imageName) => {
        const spanEl = L.DomUtil.create("div");
        spanEl.classList.add("poi-link");
        spanEl.addEventListener("click", () => {
            focusOnPoi(id);
        });
        const imgEl = L.DomUtil.create("img");
        imgEl.setAttribute("src", `${process.env.PUBLIC_URL}/maps/interactive/${imageName}.png`);
        //imgEl.setAttribute('title', id);
        imgEl.classList.add("poi-image");
        spanEl.append(imgEl);
        return spanEl;
    }, []);

    const positionIsInBounds = (position) => {
        const bounds = getBounds(mapRef.current.options.baseData.bounds);
        return bounds.contains(pos(position));
    };

    const refreshMapSearch = () => {
        const searchBar = mapRef.current?.searchControl?._container.getElementsByClassName(
            "maps-search-wrapper-search-bar",
        )[0];
        if (!searchBar) {
            return;
        }
        searchBar.dispatchEvent(new Event("input"));
    };

    // load base layers when map changed
    useEffect(() => {
        if (!currentMap || !mapRef.current) {
            return;
        }
        if (mapRef.current.options.id === currentMap) {
            return;
        }
        const interactiveMaps = rawMapsData.reduce((interactive, current) => {
            const int = current.maps.find((m) => m.projection === "interactive");
            if (int) {
                interactive.push(int);
            }
            return interactive;
        }, []);
        const mapData = interactiveMaps.find((m) => m.key === currentMap || m.altMaps?.includes(currentMap));
        if (!mapData) {
            return;
        }

        const maxZoom = Math.max(7, mapData.maxZoom);
        const map = mapRef.current;
        map.options.baseData = mapData;
        const layerControl = map.layerControl;

        map.options.maxBounds = getScaledBounds(mapData.bounds, 1.5);
        map.setMaxBounds(map.options.maxBounds);
        map.options.minZoom = mapData.minZoom;
        map.setMinZoom(mapData.minZoom);
        map.options.maxZoom = maxZoom;
        map.setMaxZoom(maxZoom);
        map.options.crs = getCRS(mapData);
        map.options.id = currentMap;

        const bounds = getBounds(mapData.bounds);

        map.eachLayer((layer) => {
            if (layer.options.type !== "map-layer") {
                return;
            }
            layer.removeFrom(map);
        });
        map.layerControl.updateBadge();

        const layerOptions = (map.options.layerOptions = {
            maxZoom: maxZoom,
            maxNativeZoom: mapData.maxZoom,
            extents: [
                {
                    height: mapData.heightRange || [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
                    bounds: [mapData.bounds],
                },
            ],
            type: "map-layer",
            layerType: "main",
        });
        let tileLayer = false;
        const baseLayers = [];
        const tileSize = mapData.tileSize || 256;
        if (mapData.tilePath) {
            tileLayer = L.tileLayer(mapData.tilePath, {
                tileSize,
                bounds,
                ...layerOptions,
            });
            baseLayers.push(tileLayer);
        }

        let svgLayer = false;
        let svgLoaded = Promise.resolve();
        let svgElement = false;
        const svgBounds = mapData.svgBounds ? getBounds(mapData.svgBounds) : bounds;
        if (mapData.svgPath) {
            if (svgFromGit) {
                mapData.svgPath = mapData.svgPath.replace(
                    "https://assets.tarkov.dev/maps/svg",
                    "https://raw.githubusercontent.com/the-hideout/tarkov-dev-svg-maps/refs/heads/main",
                );
            }

            svgElement = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            svgElement.setAttribute("xmlns", "http://www.w3.org/2000/svg");
            svgLoaded = fetch(mapData.svgPath)
                .then((response) => response.text())
                .then((svgText) => {
                    svgElement.innerHTML = svgText;
                    svgElement.setAttribute("viewBox", svgElement.children[0].getAttribute("viewBox"));
                    // layer groups are the svg's top-level children that are: (1) g nodes (2) with ids set
                    const layerGroups = [...svgElement.children[0].children].filter(
                        (c) => c.nodeName === "g" && !!c.id,
                    );
                    // mark the base layer as base-layer
                    // mark other layer groups as overlays
                    // if a layer is marked to keep with base layer, mark it as base layer
                    for (const layerGroup of layerGroups) {
                        if (
                            layerGroup.id === mapData.svgLayer ||
                            layerGroup.dataset["keepWithGroup"] === mapData.svgLayer
                        ) {
                            layerGroup.classList.add("base-layer");
                        } else {
                            layerGroup.classList.add("hidden-layer", "overlay-layer");
                        }
                    }
                });
            svgLayer = L.svgOverlay(svgElement, svgBounds, {
                ...layerOptions,
                className: "base-layer",
                layerName: mapData.svgLayer,
            });
            baseLayers.push(svgLayer);
        }

        // only add selector if there are multiple
        if (tileLayer && svgLayer) {
            layerControl.addBaseLayer(tileLayer, tMaps("Satellite"));
            layerControl.addBaseLayer(svgLayer, tMaps("Abstract"));
            layerControl._baseLayersList?.classList.remove("not-shown");
            layerControl._separator?.classList.remove("not-shown");
        } else {
            layerControl._baseLayersList?.classList.add("not-shown");
            layerControl._separator?.classList.add("not-shown");
        }

        for (const baseLayer of baseLayers) {
            let selectedLayer = "";
            if (mapData.layers?.length === 0) {
                // remove added height layers
                // layerControl.addOverlay(heightLayer, tMaps(layer.name), { groupName: tMaps("Levels") });
                const existingLayers = Object.values(layerControl._layers)
                    .filter((l) => l.layer.options.type === "map-layer" && !baseLayers.includes(l.layer))
                    .map((l) => l.layer);
                for (const existingLayer of existingLayers) {
                    layerControl.removeLayer(existingLayer);
                    if (map.hasLayer(existingLayer)) {
                        map.removeLayer(existingLayer);
                        selectedLayer = existingLayer.options.name;
                    }
                }
                break;
            }

            baseLayer.on("add", () => {
                const svgParent = baseLayer._url.nodeName === "svg";
                if (tileLayer && svgLayer) {
                    const selectedStyle = svgParent ? "svg" : "tile";
                    if (mapSettingsRef.current.style !== selectedStyle) {
                        mapSettingsRef.current.style = selectedStyle;
                        updateSavedMapSettings();
                    }
                }
                const existingLayers = Object.values(layerControl._layers)
                    .filter((l) => l.layer.options.type === "map-layer" && !baseLayers.includes(l.layer))
                    .map((l) => l.layer);
                for (const existingLayer of existingLayers) {
                    layerControl.removeLayer(existingLayer);
                    if (map.hasLayer(existingLayer)) {
                        map.removeLayer(existingLayer);
                        if (existingLayer.options.layerType === "level") {
                            selectedLayer = existingLayer.options.name;
                        }
                    }
                }
                if (!mapData.layers) {
                    return;
                }

                // if the main map layer has a label, list it with the levels as a level that can't be un-selected
                // the layer itself is an empty placeholder; it's "on" whenever no other level is shown
                let baseLevelLayer;
                if (mapData.layerLabel) {
                    baseLevelLayer = L.layerGroup([], {
                        type: "map-layer",
                        layerType: "base-level",
                        preventUncheck: true,
                    });
                    baseLevelLayer.on("add", () => {
                        layerControl.updateBadge(tMaps(mapData.layerLabel));
                    });
                    layerControl.addOverlay(baseLevelLayer, tMaps(mapData.layerLabel), {
                        groupName: tMaps("Levels"),
                    });
                }
                const showBaseLevel = () => {
                    if (!baseLevelLayer || map.hasLayer(baseLevelLayer) || !map.hasLayer(baseLayer)) {
                        return;
                    }
                    if (!layerControl._getLayer(L.Util.stamp(baseLevelLayer))) {
                        // a different map or map style has replaced this one
                        return;
                    }
                    const levelShown = Object.values(map._layers).some((l) => l.options?.layerType === "level");
                    if (levelShown) {
                        return;
                    }
                    baseLevelLayer.addTo(map);
                    if (layerControl._handlingClick) {
                        // the control skips redrawing while it handles a click, so redraw once the click is done
                        // to show the base level as selected
                        setTimeout(() => layerControl._update(), 0);
                    }
                };

                for (const layer of mapData.layers) {
                    let heightLayer;

                    const layerOptions = {
                        name: layer.name,
                        extents: layer.extents || baseLayer.options?.extents,
                        type: "map-layer",
                        layerType: "level",
                        overlay: Boolean(layer.extents),
                    };

                    let usedStyle = svgParent ? "svg" : "tile";
                    if (!layer.svgLayer) {
                        usedStyle = "tile";
                    }
                    if (!layer.tilePath) {
                        usedStyle = "svg";
                    }
                    if (!layer.svgLayer && !layer.tilePath) {
                        continue;
                    }
                    if (usedStyle === "svg" && !svgParent) {
                        if (!svgElement) {
                            continue;
                        }
                        // base layer is a tile layer, so we need an actual svg overlay
                        // containing only this level's layer group(s) from the map svg
                        const levelSvgElement = document.createElementNS("http://www.w3.org/2000/svg", "svg");
                        levelSvgElement.setAttribute("xmlns", "http://www.w3.org/2000/svg");
                        svgLoaded
                            .then(() => {
                                const innerSvg = svgElement.children[0]?.cloneNode(true);
                                if (!innerSvg) {
                                    return;
                                }
                                for (const child of [...innerSvg.children]) {
                                    const keep =
                                        child.nodeName === "defs" ||
                                        child.nodeName === "style" ||
                                        (child.nodeName === "g" &&
                                            !!child.id &&
                                            (child.id === layer.svgLayer ||
                                                child.dataset?.["keepWithGroup"] === layer.svgLayer));
                                    if (!keep) {
                                        child.remove();
                                        continue;
                                    }
                                    child.classList?.remove("hidden-layer", "base-layer");
                                }
                                levelSvgElement.appendChild(innerSvg);
                                levelSvgElement.setAttribute("viewBox", innerSvg.getAttribute("viewBox"));
                            })
                            .catch(() => {});
                        heightLayer = L.svgOverlay(levelSvgElement, svgBounds, {
                            ...layerOptions,
                            className: "level-layer",
                        });
                    } else if (usedStyle === "svg") {
                        // create dummy layer for leaflet to remove
                        // actual layer display changes are handled in the layer add and remove events
                        const svgElement = document.createElementNS("http://www.w3.org/2000/svg", "svg");
                        svgElement.setAttribute("xmlns", "http://www.w3.org/2000/svg");
                        heightLayer = L.svgOverlay(svgElement, bounds, { ...layerOptions, className: "level-layer" });
                    } else if (usedStyle === "tile") {
                        heightLayer = L.tileLayer(layer.tilePath, {
                            tileSize,
                            bounds,
                            maxZoom,
                            maxNativeZoom: mapData.maxZoom,
                            ...layerOptions,
                        });
                    }

                    heightLayer.on("add", () => {
                        if (layer.extents) {
                            for (const marker of Object.values(map._layers)) {
                                checkMarkerForActiveLayers(marker);
                            }
                        }
                        // if baseLayer._image is set, it's an svg map
                        // since we're adding a height layer, we set base layer to off level
                        if (baseLayer._image && !layer.show) {
                            baseLayer._image.classList.add("off-level");
                        } else if (baseLayer._container && !layer.show) {
                            baseLayer._container.classList.add("off-level");
                        }
                        if (baseLayer._image) {
                            // remove the hidden-layer class from the added layer
                            // we wrap it in the svg loading promsise to make sure the svg file has finished loading
                            svgLoaded.finally(() => {
                                if (!baseLayer._image.children[0]?.children) {
                                    return;
                                }
                                for (const layerGroup of baseLayer._image.children[0].children) {
                                    if (layerGroup.id !== layer.svgLayer) {
                                        // hide all layers that weren't just added
                                        layerGroup?.classList.add("hidden-layer");
                                        continue;
                                    }
                                    // un-hide added layer
                                    layerGroup?.classList.remove("hidden-layer");
                                }
                            });
                        }
                        map.layerControl.updateBadge(tMaps(layer.name));
                        if (baseLevelLayer && map.hasLayer(baseLevelLayer)) {
                            baseLevelLayer.removeFrom(map);
                        }
                    });
                    heightLayer.on("remove", () => {
                        /*const heightLayer = Object.values(map._layers).findLast((l) => l.options?.extents);
                        if (!heightLayer) {
                            return;
                        }*/
                        for (const marker of Object.values(map._layers)) {
                            checkMarkerForActiveLayers(marker);
                        }
                        const layers = Object.values(map._layers).filter(
                            (l) => l.options.type === "map-layer" && l.options.layerType !== "base-level",
                        );
                        if (layers.length !== 1) {
                            return;
                        }
                        // selecting the base level adds it before removing the previous level, so keep its badge
                        map.layerControl.updateBadge(
                            baseLevelLayer && map.hasLayer(baseLevelLayer) ? tMaps(mapData.layerLabel) : undefined,
                        );
                        if (baseLayer._image) {
                            baseLayer._image.classList.remove("off-level");
                        } else if (baseLayer._container) {
                            baseLayer._container.classList.remove("off-level");
                        }
                        if (baseLayer._image?.children[0]) {
                            // add the hidden-layer class to the removed layer
                            for (const layerGroup of baseLayer._image.children[0].children) {
                                if (layerGroup.id !== layer.svgLayer) {
                                    continue;
                                }
                                layerGroup.classList.add("hidden-layer");
                                break;
                            }
                        }
                        showBaseLevel();
                    });

                    const activateLayer = selectedLayer === layer.name || (!selectedLayer && layer.show);
                    if (activateLayer) {
                        heightLayer.addTo(map);
                    }

                    layerControl.addOverlay(heightLayer, tMaps(layer.name), { groupName: tMaps("Levels") });
                }
                showBaseLevel();
            });
        }

        let baseLayer = svgLayer ? svgLayer : tileLayer;
        if (baseLayer === svgLayer && tileLayer && mapSettingsRef.current.style === "tile") {
            baseLayer = tileLayer;
        }

        baseLayer.addTo(map);

        layerControl.removeGroupFromMap("Landmarks");

        markerBoundsRef.current = {
            TL: { x: Number.MAX_SAFE_INTEGER, z: Number.MIN_SAFE_INTEGER },
            BR: { x: Number.MIN_SAFE_INTEGER, z: Number.MAX_SAFE_INTEGER },
        };

        // Add labels
        if (mapData.labels?.length > 0) {
            const labelsGroup = L.layerGroup();
            const mainLayerVerticalMidpoint =
                (layerOptions.extents[0].height[1] - layerOptions.extents[0].height[0]) / 2 +
                layerOptions.extents[0].height[0];
            for (const label of mapData.labels) {
                let positionY = mainLayerVerticalMidpoint;
                if (label.position.length > 2) {
                    // if a position is expressly provided, use it
                    positionY = label.position[2];
                } else if (typeof label.top !== "undefined" && typeof label.bottom !== "undefined") {
                    // calculate position as midpoint between top and bottom
                    positionY = (label.top - label.bottom) / 2 + label.bottom;
                }
                const fontSize = label.size ? label.size : 100;
                const rotation = label.rotation ? label.rotation : 0;
                const labelMarker = L.marker(pos({ x: label.position[0], z: label.position[1] }), {
                    icon: L.divIcon({
                        html: `<div class="label" style="font-size: ${fontSize}%; transform: translate3d(-50%, -50%, 0) rotate(${rotation}deg)">${tMaps(label.text)}</div>`,
                        className: "map-area-label",
                        //layers: baseLayers,
                    }),
                    interactive: false,
                    zIndexOffset: -100000,
                    position: {
                        x: label.position[0],
                        y: positionY,
                        z: label.position[1],
                    },
                    top: label.top ?? 1000,
                    bottom: label.bottom ?? -1000,
                    group: "place-names",
                });
                labelMarker.position = labelMarker.options.position;
                labelMarker.on("add", checkMarkerForActiveLayers);
                labelMarker.addTo(labelsGroup);
                checkMarkerBounds(label.position, markerBoundsRef.current);
            }
            addLayer(labelsGroup, "place-names", "Landmarks");
        }

        // Add static items
        if (showStaticMarkers) {
            for (const category in staticMapMarkers[mapData.normalizedName]) {
                const markerLayer = L.layerGroup();

                const items = staticMapMarkers[mapData.normalizedName][category];
                for (const item of items) {
                    const itemIcon = L.icon({
                        iconUrl: `${process.env.PUBLIC_URL}/maps/interactive/${category}.png`,
                        iconSize: [24, 24],
                        popupAnchor: [0, -12],
                        //className: layerIncludesMarker(heightLayer, item) ? '' : 'off-level',
                    });
                    L.marker(pos(item.position), { icon: itemIcon, position: item.position })
                        .bindPopup(L.popup().setContent(`${item.name}<br>Elevation: ${item.position.y}`))
                        .addTo(markerLayer);

                    checkMarkerBounds(item.position, markerBoundsRef.current);
                }

                if (items.length > 0) {
                    var section;
                    if (category.startsWith("extract")) {
                        section = tMaps("Extracts");
                    } else if (category.startsWith("spawn")) {
                        section = tMaps("Spawns");
                    } else {
                        section = tMaps("Lootable Items");
                    }
                    markerLayer.addTo(map);
                    addLayer(markerLayer, category, section);
                    // layerControl.addOverlay(markerLayer, `<img src='${process.env.PUBLIC_URL}/maps/interactive/${category}.png' class='control-item-image' /> ${categories[category] || category}`, section);
                }
            }
        }

        if (showTestPlayerMarker) {
            const positionLayer = L.layerGroup();
            const rotation = 45;
            const image = "player-position.png";
            const playerIcon = L.divIcon({
                //iconUrl: `${process.env.PUBLIC_URL}/maps/interactive/player-position.png`,
                className: "marker",
                html: `<img src="${process.env.PUBLIC_URL}/maps/interactive/${image}" style="width: 24px; height: 24px; rotate: ${rotation}deg;"/>`,
                iconSize: [24, 24],
                iconAnchor: [12, 12],
                popupAnchor: [0, -12],
                //className: layerIncludesMarker(heightLayer, item) ? '' : 'off-level',
            });

            const positionMarker = L.marker([0, 0], { icon: playerIcon, position: { x: 0, y: 0, z: 0 } }).addTo(
                positionLayer,
            );
            const closeButton = L.DomUtil.create("a");
            closeButton.innerHTML = tMaps("Clear");
            closeButton.addEventListener("click", () => {
                positionLayer.remove(positionMarker);
            });
            positionMarker.bindPopup(L.popup().setContent(closeButton));
            positionLayer.addTo(map);
            layerControl.addOverlay(positionLayer, tMaps("Player"), tMaps("Misc"));
        }

        //map.fitWorld({maxZoom: 0, animate: false});
        //map.setView(L.latLngBounds(bounds).getCenter(), 2, {animate: false});
        map.fitBounds(L.latLngBounds(bounds));
    }, [currentMap, tMaps, updateSavedMapSettings, addLayer]);

    // load markers from API maps data
    useEffect(() => {
        if (!mapData || mapData.projection !== "interactive") {
            return;
        }
        const map = mapRef.current;
        if (!map.options.baseData) {
            return;
        }
        //console.log('loading api map data', mapData.normalizedName);

        map.raidInfoControl.options.map = mapData;
        map.raidInfoControl.refreshMapData();

        // remove old markers
        const groupIds = ["Extracts", "Hazards", "Lootable Items", "Spawns"];
        for (const groupId of groupIds) {
            map.layerControl.removeGroupFromMap(groupId);
        }
        const layerIds = ["stationarygun", "switch", "btr-stop"];
        for (const layerId of layerIds) {
            map.layerControl.removeLayerFromMap(layerId);
        }

        // Add spawns
        if (mapData.spawns.length > 0) {
            const spawnLayers = {
                "pmc": L.layerGroup(),
                "scav": L.layerGroup(),
                "sniper_scav": L.layerGroup(),
                "boss": L.layerGroup(),
                "cultist-priest": L.layerGroup(),
                "rogue": L.layerGroup(),
                "black-div": L.layerGroup(),
                "af": L.layerGroup(),
                "bloodhound": L.layerGroup(),
            };
            const bossSpawnLayers = {};
            const bossStacks = [];
            // close any open boss stacks when the map itself is clicked (or tapped)
            if (map.collapseBossStacks) {
                map.off("click", map.collapseBossStacks);
            }
            map.collapseBossStacks = () => bossStacks.forEach(collapseBossStack);
            map.on("click", map.collapseBossStacks);
            // in PvE the game spawns AI PMC squads through boss waves, so the API lists them as bosses;
            // they roam the whole map, so their spawn points are left out
            const aiPmcKeys = ["bear", "usec"];
            const mapBosses = mapData.bosses.filter((boss) => !aiPmcKeys.includes(boss.normalizedName));
            const hasAiPmcs = mapBosses.length < mapData.bosses.length;
            // some bosses come under more than one id (e.g. Rogues), but they share one layer, so the
            // layer's colour comes from the lowest of those ids to keep its markers and legend entry alike
            const bossColors = {};
            const bossColorIds = {};
            for (const boss of mapBosses) {
                const current = bossColorIds[boss.normalizedName];
                if (boss.id && (!current || boss.id < current)) {
                    bossColorIds[boss.normalizedName] = boss.id;
                }
            }
            for (const [bossKey, bossId] of Object.entries(bossColorIds)) {
                bossColors[bossKey] = bossOutlineColor(bossId);
            }
            for (const spawn of mapData.spawns) {
                if (!positionIsInBounds(spawn.position)) {
                    continue;
                }
                let spawnType = "";
                let bosses = [];
                let markerClass;

                if (spawn.categories.includes("boss")) {
                    bosses = mapBosses.filter((boss) =>
                        boss.spawnLocations.some((sl) => sl.spawnKey === spawn.zoneName),
                    );
                    bosses = bosses.reduce((unique, current) => {
                        if (!unique.some((b) => b.normalizedName === current.normalizedName)) {
                            unique.push(current);
                        }
                        return unique;
                    }, []);
                    if (bosses.length === 0) {
                        if (spawn.categories.includes("bot") && spawn.sides.includes("scav")) {
                            spawnType = "scav";
                        } else {
                            //console.error(`Unusual spawn: ${spawn.sides}, ${spawn.categories}`);
                            continue;
                        }
                    } else if (
                        bosses.length === 1 &&
                        (bosses[0].normalizedName === "cultist-priest" ||
                            bosses[0].normalizedName === "rogue" ||
                            bosses[0].normalizedName === "black-div" ||
                            bosses[0].normalizedName === "af" ||
                            bosses[0].normalizedName === "bloodhound")
                    ) {
                        spawnType = bosses[0].normalizedName;
                    } else {
                        spawnType = "boss";
                    }
                } else if (hasAiPmcs && spawn.categories.includes("botpmc") && !spawn.categories.includes("bot")) {
                    // spawn point the game marks for AI PMCs
                    continue;
                } else if (spawn.categories.includes("player")) {
                    if (spawn.sides.includes("pmc") || spawn.sides.includes("all")) {
                        spawnType = "pmc";
                    } else if (spawn.sides.includes("scav")) {
                        // player scav spawn points, most of which are bot scav spawns too
                        if (spawn.categories.includes("sniper")) {
                            spawnType = "sniper_scav";
                            markerClass = "sniper-spawn";
                        } else {
                            spawnType = "scav";
                        }
                    } else {
                        //console.error(`Unusual spawn: ${spawn.sides}, ${spawn.categories}`);
                        continue;
                    }
                } else if (spawn.categories.includes("sniper")) {
                    spawnType = "sniper_scav";
                    markerClass = "sniper-spawn";
                } else if (spawn.sides.includes("scav")) {
                    if (spawn.categories.includes("bot") || spawn.categories.includes("all")) {
                        spawnType = "scav";
                    } else {
                        //console.error(`Unusual spawn: ${spawn.sides}, ${spawn.categories}`);
                        continue;
                    }
                } else {
                    //console.error(`Unusual spawn: ${spawn.sides}, ${spawn.categories}`);
                    continue;
                }

                const spawnIcon = L.icon({
                    iconUrl: `${process.env.PUBLIC_URL}/maps/interactive/spawn_${spawnType}.png`,
                    iconSize: [24, 24],
                    popupAnchor: [0, -12],
                    className: markerClass,
                });

                if (spawnType === "pmc") {
                    spawnIcon.iconAnchor = [12, 24];
                    spawnIcon.popupAnchor = [0, -24];
                }

                for (const boss of bosses) {
                    if (!categories[`spawn_${boss.normalizedName}`]) {
                        categories[`spawn_${boss.normalizedName}`] = boss.name;
                    }
                }

                // each boss's marker gets a popup naming only that boss
                const createPopupContent = (popupBosses) => {
                    const content = L.DomUtil.create("div");
                    if (spawn.categories.includes("boss") && popupBosses.length > 0) {
                        const bossList = L.DomUtil.create("div", undefined, content);
                        for (const boss of popupBosses) {
                            if (bossList.childNodes.length > 0) {
                                const comma = L.DomUtil.create("span", undefined, bossList);
                                comma.textContent = ", ";
                            }
                            bossList.append(
                                getReactLink(
                                    `/boss/${boss.normalizedName}`,
                                    `${boss.name} (${Math.round(boss.spawnChance * 100)}%)`,
                                ),
                            );
                        }
                    } else {
                        const spawnDiv = L.DomUtil.create("div", undefined, content);
                        spawnDiv.textContent = categories[`spawn_${spawnType}`];
                    }
                    addElevation(spawn, content);
                    return content;
                };

                const createSpawnMarker = (content, icon = spawnIcon, title = undefined) => {
                    const marker = L.marker(pos(spawn.position), {
                        icon,
                        title,
                        position: spawn.position,
                        riseOnHover: true,
                    });
                    if (content.childNodes.length > 0) {
                        marker.bindPopup(L.popup().setContent(content));
                    }
                    marker.position = spawn.position;
                    marker.on("add", checkMarkerForActiveLayers);
                    marker.on("click", activateMarkerLayer);
                    return marker;
                };

                if (bosses.length > 0) {
                    // one marker per boss so each boss can be toggled on its own layer
                    const bossStack = bosses.length > 1 ? { members: [], expanded: false, hovered: false } : null;
                    if (bossStack) {
                        bossStacks.push(bossStack);
                    }
                    bosses.forEach((boss) => {
                        if (!bossSpawnLayers[boss.normalizedName]) {
                            bossSpawnLayers[boss.normalizedName] = { name: boss.name, layer: L.layerGroup() };
                        }
                        let bossIcon = spawnIcon;
                        if (boss.imagePortraitLink) {
                            bossSpawnLayers[boss.normalizedName].image = boss.imagePortraitLink;
                            if (bossColors[boss.normalizedName]) {
                                bossSpawnLayers[boss.normalizedName].imageStyle =
                                    `border: 2px solid ${bossColors[boss.normalizedName]}`;
                            }
                        } else if (spawnType !== "boss") {
                            // bosses with their own marker icon show it in the layer list
                            bossSpawnLayers[boss.normalizedName].image =
                                `${process.env.PUBLIC_URL}/maps/interactive/spawn_${spawnType}.png`;
                        }
                        if (boss.imagePortraitLink || bossStack) {
                            // the boss's face in a circle, or the plain boss icon when there's no portrait
                            const image =
                                boss.imagePortraitLink ||
                                `${process.env.PUBLIC_URL}/maps/interactive/spawn_${spawnType}.png`;
                            // stacked bosses share one size so the collapsed pie fits whichever boss is first
                            const iconSize = boss.imagePortraitLink || bossStack ? bossStackIconSize : 24;
                            const outlineStyle = bossColors[boss.normalizedName]
                                ? ` style="--boss-outline: ${bossColors[boss.normalizedName]}"`
                                : "";
                            bossIcon = L.divIcon({
                                html: `<div class="boss-stack-icon"${outlineStyle}><img src="${image}" alt="" /><span class="boss-stack-badge"></span></div>`,
                                className: `boss-stack-marker${boss.imagePortraitLink ? " boss-portrait-marker" : ""}`,
                                iconSize: [iconSize, iconSize],
                                iconAnchor: [iconSize / 2, iconSize / 2],
                                popupAnchor: [0, -iconSize / 2],
                            });
                        }
                        // name and spawn chance on hover, without needing a click
                        const marker = createSpawnMarker(
                            createPopupContent([boss]),
                            bossIcon,
                            `${boss.name} (${Math.round(boss.spawnChance * 100)}%)`,
                        );
                        if (bossStack) {
                            // what the collapsed stack's pie shows for this boss
                            marker.bossStackSlice = {
                                key: boss.normalizedName,
                                image:
                                    boss.imagePortraitLink ||
                                    `${process.env.PUBLIC_URL}/maps/interactive/spawn_${spawnType}.png`,
                                portrait: Boolean(boss.imagePortraitLink),
                                color: bossColors[boss.normalizedName],
                            };
                            addMarkerToBossStack(bossStack, marker);
                        }
                        marker.addTo(bossSpawnLayers[boss.normalizedName].layer);
                    });
                } else {
                    createSpawnMarker(createPopupContent(bosses)).addTo(spawnLayers[spawnType]);
                }

                checkMarkerBounds(spawn.position, markerBoundsRef.current);
            }

            // settings saved before each boss had its own layer used the shared "spawn_boss" key
            // or a "spawn_<boss>" key for bosses with their own icon
            const hiddenLayers = mapSettingsRef.current.hiddenLayers;
            const oldBossLayerKeys = ["spawn_boss", ...Object.keys(bossSpawnLayers).map((key) => `spawn_${key}`)];
            if (hiddenLayers.some((key) => oldBossLayerKeys.includes(key))) {
                const migratedHiddenLayers = Object.keys(bossSpawnLayers)
                    .filter((key) => hiddenLayers.includes("spawn_boss") || hiddenLayers.includes(`spawn_${key}`))
                    .map((key) => `spawn_boss_${key}`)
                    .filter((key) => !hiddenLayers.includes(key));
                mapSettingsRef.current.hiddenLayers = [
                    ...hiddenLayers.filter((key) => !oldBossLayerKeys.includes(key)),
                    ...migratedHiddenLayers,
                ];
                updateSavedMapSettings();
            }

            const bossEntries = Object.entries(bossSpawnLayers);
            for (const key in spawnLayers) {
                if (key === "boss") {
                    const bossParent = {
                        parentKey: "spawn_boss",
                        parentName: bossEntries.length > 1 ? t("Bosses") : tMaps("Boss"),
                        parentImage: `${process.env.PUBLIC_URL}/maps/interactive/spawn_boss.png`,
                        parentCollapsed: Boolean(mapSettingsRef.current.collapsedGroups?.includes("spawn_boss")),
                    };
                    for (const [bossKey, bossLayer] of bossEntries) {
                        addLayer(bossLayer.layer, `spawn_boss_${bossKey}`, "Spawns", bossLayer.name, bossLayer.image, {
                            ...bossParent,
                            imageStyle: bossLayer.imageStyle,
                        });
                    }
                    continue;
                }
                if (Object.keys(spawnLayers[key]._layers).length > 0) {
                    addLayer(spawnLayers[key], `spawn_${key}`, "Spawns");
                }
            }
        }

        //add loot containers
        if (mapData.lootContainers.length > 0) {
            const containerLayers = {};
            const containerNames = {};
            for (const containerPosition of mapData.lootContainers) {
                if (!positionIsInBounds(containerPosition.position)) {
                    continue;
                }
                const containerIcon = L.icon({
                    iconUrl: `${process.env.PUBLIC_URL}/maps/interactive/${images[`container_${containerPosition.lootContainer.normalizedName}`]}.png`,
                    iconSize: [24, 24],
                    popupAnchor: [0, -12],
                });

                const containerMarker = L.marker(pos(containerPosition.position), {
                    icon: containerIcon,
                    title: containerPosition.lootContainer.name,
                    position: containerPosition.position,
                    riseOnHover: true,
                });
                if (!containerLayers[containerPosition.lootContainer.normalizedName]) {
                    containerLayers[containerPosition.lootContainer.normalizedName] = L.layerGroup();
                }

                const popup = L.DomUtil.create("div");
                const popupDiv = L.DomUtil.create("div", undefined, popup);
                popupDiv.textContent = containerPosition.lootContainer.name;
                addElevation(containerPosition, popup);
                containerMarker.bindPopup(L.popup().setContent(popup));

                containerMarker.on("add", checkMarkerForActiveLayers);
                containerMarker.on("click", activateMarkerLayer);
                containerMarker.addTo(containerLayers[containerPosition.lootContainer.normalizedName]);
                containerNames[containerPosition.lootContainer.normalizedName] = containerPosition.lootContainer.name;
            }
            for (const key in containerLayers) {
                if (Object.keys(containerLayers[key]._layers).length > 0) {
                    addLayer(containerLayers[key], `container_${key}`, "Lootable Items", containerNames[key]);
                }
            }
        }

        //add switches
        if (mapData.switches.length > 0) {
            const switches = L.layerGroup();
            for (const sw of mapData.switches) {
                if (!positionIsInBounds(sw.position)) {
                    continue;
                }
                const switchIcon = L.icon({
                    iconUrl: `${process.env.PUBLIC_URL}/maps/interactive/switch.png`,
                    iconSize: [24, 24],
                    popupAnchor: [0, -12],
                });
                const switchMarker = L.marker(pos(sw.position), {
                    icon: switchIcon,
                    position: sw.position,
                    id: sw.id,
                    riseOnHover: true,
                });
                /*const popupLines = [t(sw.id)];
                if (sw.previousSwitch) {
                    popupLines.push(`Activated by ${sw.previousSwitch.id}`);
                }
                for (const nextSwitch of sw.nextSwitches) {
                    popupLines.push(`${nextSwitch.operation} ${nextSwitch.switch.id}`);
                }
                switchMarker.bindPopup(L.popup().setContent(popupLines.join('<br>')));*/
                const popup = L.DomUtil.create("div");
                const switchNameElement = L.DomUtil.create("div");
                switchNameElement.innerHTML = `<strong>${sw.name}</strong>`;
                popup.append(switchNameElement);
                if (sw.activatedBy) {
                    const textElement = L.DomUtil.create("div");
                    textElement.textContent = `${tMaps("Activated by")}:`;
                    popup.appendChild(textElement);
                    const linkElement = getPoiLinkElement(sw.activatedBy.id, "switch");
                    const nameElement = L.DomUtil.create("span");
                    nameElement.innerHTML = `<strong>${sw.activatedBy.name}</strong>`;
                    linkElement.append(nameElement);
                    popup.appendChild(linkElement);
                }
                if (sw.activates.length > 0) {
                    const textElement = L.DomUtil.create("div");
                    textElement.textContent = `${tMaps("Activates")}:`;
                    popup.append(textElement);
                }
                for (const switchOperation of sw.activates) {
                    if (switchOperation.target.__typename === "MapSwitch") {
                        const linkElement = getPoiLinkElement(switchOperation.target.id, "switch");
                        const nameElement = L.DomUtil.create("span");
                        nameElement.innerHTML = `<strong>${switchOperation.target.name}</strong>`;
                        linkElement.append(nameElement);
                        popup.appendChild(linkElement);
                    } else {
                        const extractElement = L.DomUtil.create("div");
                        const linkElement = getPoiLinkElement(
                            switchOperation.target.id,
                            `extract_${switchOperation.target.faction}`,
                        );
                        const spanElement = L.DomUtil.create("span");
                        spanElement.classList.add("extract-name", switchOperation.target.faction);
                        spanElement.textContent = switchOperation.target.name;
                        linkElement.append(spanElement);
                        extractElement.append(linkElement);
                        popup.appendChild(extractElement);
                    }
                }
                addElevation(sw, popup);
                if (popup.childNodes.length > 0) {
                    switchMarker.bindPopup(L.popup().setContent(popup));
                }
                switchMarker.on("add", checkMarkerForActiveLayers);
                switchMarker.on("click", activateMarkerLayer);
                switchMarker.addTo(switches);

                checkMarkerBounds(sw.position, markerBoundsRef.current);
            }
            if (Object.keys(switches._layers).length > 0) {
                addLayer(switches, "switch", "Usable");
            }
        }

        // add stationary weapons
        if (mapData.stationaryWeapons.length > 0) {
            const stationaryWeapons = L.layerGroup();
            for (const weaponPosition of mapData.stationaryWeapons) {
                if (!positionIsInBounds(weaponPosition.position)) {
                    continue;
                }
                const weaponIcon = L.icon({
                    iconUrl: `${process.env.PUBLIC_URL}/maps/interactive/stationarygun.png`,
                    iconSize: [24, 24],
                    popupAnchor: [0, -12],
                });

                const weaponMarker = L.marker(pos(weaponPosition.position), {
                    icon: weaponIcon,
                    title: weaponPosition.stationaryWeapon.name,
                    position: weaponPosition.position,
                    riseOnHover: true,
                });
                if (showElevation) {
                    const popup = L.DomUtil.create("div");
                    addElevation(weaponPosition, popup);
                    weaponMarker.bindPopup(L.popup().setContent(popup));
                }
                weaponMarker.on("add", checkMarkerForActiveLayers);
                weaponMarker.on("click", activateMarkerLayer);
                weaponMarker.addTo(stationaryWeapons);
            }
            addLayer(stationaryWeapons, "stationarygun", "Usable");
        }

        //add hazards
        if (mapData.hazards.length > 0 || mapData.artillery?.zones?.length) {
            const hazardLayers = {};
            const hazardNames = {};
            for (const hazard of mapData.hazards) {
                if (!positionIsInBounds(hazard.position)) {
                    continue;
                }
                const rect = L.polygon(outlineToPoly(hazard.outline), {
                    color: "#ff0000",
                    weight: 1,
                    className: "hazard-outline not-shown",
                });
                const hazardIcon = L.icon({
                    iconUrl: `${process.env.PUBLIC_URL}/maps/interactive/hazard.png`,
                    iconSize: [24, 24],
                    popupAnchor: [0, -12],
                });

                const hazardMarker = L.marker(pos(hazard.position), {
                    icon: hazardIcon,
                    title: hazard.name,
                    zIndexOffset: -100,
                    position: hazard.position,
                    top: hazard.top,
                    bottom: hazard.bottom,
                    outline: rect,
                    riseOnHover: true,
                });
                const popup = L.DomUtil.create("div");
                const hazardText = L.DomUtil.create("div", undefined, popup);
                hazardText.textContent = hazard.name;
                addElevation(hazard, popup);
                hazardMarker.bindPopup(L.popup().setContent(popup));

                hazardMarker.on("mouseover", mouseHoverOutline);
                hazardMarker.on("mouseout", mouseHoverOutline);
                hazardMarker.on("click", toggleForceOutline);
                hazardMarker.on("add", checkMarkerForActiveLayers);
                if (!hazardLayers[hazard.hazardType]) {
                    hazardLayers[hazard.hazardType] = L.layerGroup();
                    hazardNames[hazard.hazardType] = hazard.name;
                }
                L.layerGroup([rect, hazardMarker]).addTo(hazardLayers[hazard.hazardType]);

                checkMarkerBounds(hazard.position, markerBoundsRef.current);
            }

            if (mapData.artillery?.zones?.length > 0) {
                for (const hazard of mapData.artillery.zones) {
                    if (!positionIsInBounds(hazard.position)) {
                        continue;
                    }
                    const rect = L.polygon(outlineToPoly(hazard.outline), {
                        color: "#ff0000",
                        weight: 1,
                        className: "not-shown",
                    });
                    const hazardIcon = L.icon({
                        iconUrl: `${process.env.PUBLIC_URL}/maps/interactive/hazard_mortar.png`,
                        iconSize: [24, 24],
                        popupAnchor: [0, -12],
                    });

                    const artyName = t("Mortar");

                    const hazardMarker = L.marker(pos(hazard.position), {
                        icon: hazardIcon,
                        title: artyName,
                        //zIndexOffset: -100,
                        position: hazard.position,
                        top: hazard.top,
                        bottom: hazard.bottom,
                        outline: rect,
                        riseOnHover: true,
                    });
                    const popup = L.DomUtil.create("div");
                    const hazardText = L.DomUtil.create("div", undefined, popup);
                    hazardText.textContent = t("Mortar");
                    addElevation(hazard, popup);
                    hazardMarker.bindPopup(L.popup().setContent(popup));

                    hazardMarker.on("mouseover", mouseHoverOutline);
                    hazardMarker.on("mouseout", mouseHoverOutline);
                    hazardMarker.on("click", toggleForceOutline);
                    hazardMarker.on("add", checkMarkerForActiveLayers);
                    if (!hazardLayers.mortar) {
                        hazardLayers.mortar = L.layerGroup();
                        hazardNames.mortar = artyName;
                    }
                    L.layerGroup([rect, hazardMarker]).addTo(hazardLayers.mortar);

                    checkMarkerBounds(hazard.position, markerBoundsRef.current);
                }
            }
            for (const key in hazardLayers) {
                if (Object.keys(hazardLayers[key]._layers).length > 0) {
                    addLayer(hazardLayers[key], `hazard_${key}`, "Hazards", hazardNames[key]);
                }
            }
        }

        // Add btr stops
        if (mapData.btrStops?.length > 0) {
            const stopsGroup = L.layerGroup();
            for (const btrStop of mapData.btrStops) {
                const stopIcon = L.divIcon({
                    className: "btr-stop",
                    html: `<img src="${process.env.PUBLIC_URL}/maps/interactive/btr_stop.png"/><span class="btr-stop-name">${btrStop.name}</span>`,
                    iconAnchor: [8, 8],
                });
                const stopMarker = L.marker(pos(btrStop), {
                    icon: stopIcon,
                    title: `${tMaps("BTR Stop")}: ${btrStop.name}`,
                    //zIndexOffset: zIndexOffsets[faction],
                    position: btrStop,
                    top: btrStop.y,
                    bottom: btrStop.y,
                    riseOnHover: true,
                });
                stopMarker.on("add", checkMarkerForActiveLayers);
                stopMarker.addTo(stopsGroup);
                checkMarkerBounds(btrStop, markerBoundsRef.current);
            }
            addLayer(stopsGroup, "btr-stop", "Landmarks");
        }

        if (showMarkersBounds) {
            const markerBounds = markerBoundsRef.current;
            console.log(
                `Markers "bounds": [[${markerBounds.BR.x}, ${markerBounds.BR.z}], [${markerBounds.TL.x}, ${markerBounds.TL.z}]] (already rotated, copy/paste to maps.json)`,
            );

            L.rectangle([pos(markerBounds.TL), pos(markerBounds.BR)], { color: "#ff000055", weight: 1 }).addTo(map);
            const svgBounds =
                mapData.svgPath && mapData.svgBounds ? getBounds(mapData.svgBounds) : getBounds(mapData.bounds);
            L.rectangle(svgBounds, { color: "#00ff0055", weight: 1 }).addTo(map);
        }

        refreshMapSearch();

        // Set default zoom level
        // map.fitBounds(bounds);
        // map.fitWorld({maxZoom: Math.max(mapData.maxZoom-3, mapData.minZoom)});

        // maxBounds are bigger than the map and the map center is not in 0,0 so we need to move the view to real center
        // console.log("Center:", L.latLngBounds(bounds).getCenter(true));
        //map.setView(L.latLngBounds(bounds).getCenter(true), undefined, {animate: false});
    }, [mapData, t, updateSavedMapSettings, addLayer, categories, tMaps, getPoiLinkElement]);

    // for markers requiring quests
    useEffect(() => {
        if (!mapData || mapData.projection !== "interactive") {
            return;
        }
        const map = mapRef.current;
        if (!map.options.baseData) {
            return;
        }
        //console.log('loading quest markers');
        // remove old markers
        const groupIds = ["Tasks"];
        for (const groupId of groupIds) {
            map.layerControl.removeGroupFromMap(groupId);
        }
        //add quest markers
        const questItems = L.layerGroup();
        const questObjectives = L.layerGroup();
        const questSet = new Set();
        const hiddenTasks = mapSettingsRef.current.hiddenTasks ?? [];
        const getMarkerClass = (quest, objective) => {
            const classes = [];
            if (quest.active && !objective.complete) {
                classes.push("active-quest-marker");
            } else {
                classes.push("inactive-quest-marker");
            }
            if (hiddenTasks.includes(quest.id)) {
                classes.push("hidden-task");
            }
            return classes.join(" ");
        };
        for (const quest of quests) {
            for (const obj of quest.objectives) {
                if (obj.possibleLocations) {
                    for (const loc of obj.possibleLocations) {
                        if (!loc.map?.id) {
                            continue;
                        }
                        if (loc.map.id !== mapData.id) {
                            continue;
                        }
                        for (const position of loc.positions) {
                            if (!positionIsInBounds(position)) {
                                continue;
                            }
                            questSet.add(quest);
                            const questItemIcon = L.icon({
                                iconUrl: `${process.env.PUBLIC_URL}/maps/interactive/quest_item.png`,
                                iconSize: [24, 24],
                                popupAnchor: [0, -12],
                                className: getMarkerClass(quest, obj),
                            });
                            const questItemMarker = L.marker(pos(position), {
                                icon: questItemIcon,
                                position: position,
                                title: obj.questItem.name,
                                id: obj.questItem.id,
                                questId: quest.id,
                                riseOnHover: true,
                            });
                            const popupContent = L.DomUtil.create("div");
                            const questLink = getReactLink(`/task/${quest.normalizedName}`, quest.name);
                            popupContent.append(questLink);
                            const questItem = L.DomUtil.create("div", "popup-item", popupContent);
                            const questItemImage = L.DomUtil.create("img", "popup-item", questItem);
                            questItemImage.setAttribute("src", `${obj.questItem.baseImageLink}`);
                            questItem.append(`${obj.questItem.name}`);
                            addElevation({ position }, popupContent);
                            questItemMarker.bindPopup(L.popup().setContent(popupContent));
                            questItemMarker.on("add", checkMarkerForActiveLayers);
                            questItemMarker.on("click", activateMarkerLayer);
                            questItemMarker.addTo(questItems);

                            checkMarkerBounds(position, markerBoundsRef.current);
                        }
                    }
                }
                if (obj.zones) {
                    for (const zone of obj.zones) {
                        if (!zone.map?.id || zone.map.id !== mapData.id) {
                            continue;
                        }
                        if (!positionIsInBounds(zone.position)) {
                            continue;
                        }
                        questSet.add(quest);
                        const rect = L.polygon(outlineToPoly(zone.outline), {
                            color: "#e5e200",
                            weight: 1,
                            className: "not-shown",
                        });
                        const zoneIcon = L.icon({
                            iconUrl: `${process.env.PUBLIC_URL}/maps/interactive/quest_objective.png`,
                            iconSize: [24, 24],
                            popupAnchor: [0, -12],
                            className: getMarkerClass(quest, obj),
                        });

                        const zoneMarker = L.marker(pos(zone.position), {
                            icon: zoneIcon,
                            title: obj.description,
                            position: zone.position,
                            top: zone.top,
                            bottom: zone.bottom,
                            outline: rect,
                            id: zone.id,
                            questId: quest.id,
                            riseOnHover: true,
                        });
                        /*zoneMarker.on('click', (e) => {
                            rect._path.classList.toggle('not-shown');
                        });*/
                        zoneMarker.on("mouseover", mouseHoverOutline);
                        zoneMarker.on("mouseout", mouseHoverOutline);
                        zoneMarker.on("click", toggleForceOutline);
                        const popupContent = L.DomUtil.create("div");
                        const questLink = L.DomUtil.create("div", undefined, popupContent);
                        questLink.append(getReactLink(`/task/${quest.normalizedName}`, quest.name));
                        const objectiveText = L.DomUtil.create("div", undefined, popupContent);
                        objectiveText.textContent = `- ${obj.description}`;
                        addElevation(zone, popupContent);
                        zoneMarker.bindPopup(L.popup().setContent(popupContent));
                        zoneMarker.on("add", checkMarkerForActiveLayers);
                        L.layerGroup([rect, zoneMarker]).addTo(questObjectives);
                    }
                }
            }
        }
        if (Object.keys(questItems._layers).length > 0) {
            addLayer(questItems, "quest_item", "Tasks");
        }
        if (Object.keys(questObjectives._layers).length > 0) {
            addLayer(questObjectives, "quest_objective", "Tasks");
        }

        for (const id of focusItem.current) {
            if (focusOnPoi(id)) {
                focusItem.current = [];
                break;
            }
        }
        refreshMapSearch();
        mapRef.current?.searchControl?.setTasks([...questSet].sort((a, b) => a.name.localeCompare(b.name)));
    }, [mapData, quests, addLayer]);

    // for markers requiring game items
    useEffect(() => {
        if (!mapData || mapData.projection !== "interactive") {
            return;
        }
        const map = mapRef.current;
        if (!map.options.baseData) {
            return;
        }
        // remove old markers
        const groupIds = ["Loose Loot", "Extracts"];
        for (const groupId of groupIds) {
            map.layerControl.removeGroupFromMap(groupId);
        }
        const layerIds = ["lock"];
        for (const layerId of layerIds) {
            map.layerControl.removeLayerFromMap(layerId);
        }

        //add extracts
        if (mapData.extracts.length > 0) {
            const extractLayers = {
                pmc: L.layerGroup(),
                scav: L.layerGroup(),
                shared: L.layerGroup(),
            };
            const zIndexOffsets = {
                pmc: 150,
                shared: 125,
                scav: 100,
            };
            for (const extract of mapData.extracts) {
                const faction = extract.faction ?? "shared";
                if (!positionIsInBounds(extract.position)) {
                    //continue;
                }
                const colorMap = {
                    scav: "#ff7800",
                    pmc: "#00e599",
                    shared: "#00e4e5",
                };
                const rect = L.polygon(outlineToPoly(extract.outline), {
                    color: colorMap[faction],
                    weight: 1,
                    className: "not-shown",
                });
                const extractIcon = L.divIcon({
                    className: "extract-icon",
                    html: `<img src="${process.env.PUBLIC_URL}/maps/interactive/extract_${faction}.png"/><span class="extract-name ${faction}">${extract.name}</span>`,
                    iconAnchor: [12, 12],
                });
                const extractMarker = L.marker(pos(extract.position), {
                    icon: extractIcon,
                    title: extract.name,
                    zIndexOffset: zIndexOffsets[faction],
                    position: extract.position,
                    top: extract.top,
                    bottom: extract.bottom,
                    outline: rect,
                    id: extract.id,
                    riseOnHover: true,
                });
                extractMarker.on("mouseover", mouseHoverOutline);
                extractMarker.on("mouseout", mouseHoverOutline);
                extractMarker.on("click", toggleForceOutline);
                let popup;
                if (extract.switches?.length > 0) {
                    popup ??= L.DomUtil.create("div");
                    const textElement = L.DomUtil.create("div");
                    textElement.textContent = `${tMaps("Activated by")}:`;
                    popup.appendChild(textElement);
                    for (const sw of extract.switches) {
                        const linkElement = getPoiLinkElement(sw.id, "switch");
                        const nameElement = L.DomUtil.create("span");
                        nameElement.innerHTML = `<strong>${sw.name}</strong>`;
                        linkElement.append(nameElement);
                        popup.appendChild(linkElement);
                    }
                }
                if (extract.transferItem) {
                    popup ??= L.DomUtil.create("div");
                    let itemCount = "";
                    if (extract.transferItem.count > 1) {
                        itemCount = ` x ${extract.transferItem.count.toLocaleString()}`;
                    }
                    const transferItem = items.find((i) => i.id === extract.transferItem.item.id);
                    const transferText = L.DomUtil.create("div", undefined, popup);
                    transferText.innerText = `${tMaps("Required item")}:`;
                    const itemName = `${transferItem?.name ?? "???"}${itemCount}`;
                    const itemImage = L.DomUtil.create("img", "popup-item");
                    itemImage.setAttribute("src", `${transferItem?.baseImageLink ?? "#"}`);
                    const itemLink = getReactLink(`/item/${transferItem?.normalizedName ?? ""}`, itemImage);
                    itemLink.setAttribute("title", itemName);
                    itemLink.append(itemName);
                    popup.append(itemLink);
                }

                if (popup || showElevation) {
                    popup ??= L.DomUtil.create("div");
                    addElevation(extract, popup);
                    extractMarker.bindPopup(L.popup().setContent(popup));
                }
                extractMarker.on("add", checkMarkerForActiveLayers);
                L.layerGroup([rect, extractMarker]).addTo(extractLayers[faction]);

                checkMarkerBounds(extract.position, markerBoundsRef.current);
            }
            if (mapData.transits.length > 0) {
                extractLayers.transit = L.layerGroup();

                for (const transit of mapData.transits) {
                    if (!positionIsInBounds(transit.position)) {
                        //continue;
                    }
                    const rect = L.polygon(outlineToPoly(transit.outline), {
                        color: "#e53500",
                        weight: 1,
                        className: "not-shown",
                    });
                    const transitIcon = L.divIcon({
                        className: "extract-icon",
                        html: `<img src="${process.env.PUBLIC_URL}/maps/interactive/extract_transit.png"/><span class="extract-name transit">${transit.description}</span>`,
                        iconAnchor: [12, 12],
                    });
                    const transitMarker = L.marker(pos(transit.position), {
                        icon: transitIcon,
                        title: transit.description,
                        zIndexOffset: zIndexOffsets.pmc,
                        position: transit.position,
                        top: transit.top,
                        bottom: transit.bottom,
                        outline: rect,
                        id: transit.id,
                        riseOnHover: true,
                    });
                    transitMarker.on("mouseover", mouseHoverOutline);
                    transitMarker.on("mouseout", mouseHoverOutline);
                    transitMarker.on("click", toggleForceOutline);
                    if (showElevation) {
                        const popup = L.DomUtil.create("div");
                        addElevation(transit, popup);
                        transitMarker.bindPopup(L.popup().setContent(popup));
                    }
                    transitMarker.on("add", checkMarkerForActiveLayers);
                    L.layerGroup([rect, transitMarker]).addTo(extractLayers.transit);

                    checkMarkerBounds(transit.position, markerBoundsRef.current);
                }
            }
            for (const key in extractLayers) {
                if (Object.keys(extractLayers[key]._layers).length > 0) {
                    addLayer(extractLayers[key], `extract_${key}`, "Extracts");
                }
            }
        }

        //add locks
        if (mapData.locks.length > 0) {
            const locks = L.layerGroup();
            const getLockImage = (lock) => (lock.lockType === "doorBlocker" ? "door_blocker" : "lock");
            const addLockLinks = (popupContent, label, linkedLocks) => {
                const links = [];
                for (const linkedLock of linkedLocks) {
                    const linkedKey = items.find((i) => i.id === linkedLock.key.id);
                    if (!linkedKey) {
                        // locks without a known key have no marker to link to
                        continue;
                    }
                    const linkElement = getPoiLinkElement(linkedLock.id, getLockImage(linkedLock));
                    const nameElement = L.DomUtil.create("strong", undefined, linkElement);
                    nameElement.textContent = linkedKey.name;
                    links.push(linkElement);
                }
                if (links.length === 0) {
                    return;
                }
                const labelElement = L.DomUtil.create("div", undefined, popupContent);
                labelElement.textContent = `${label}:`;
                popupContent.append(...links);
            };
            for (const lock of mapData.locks) {
                const key = items.find((i) => i.id === lock.key.id);
                if (!key) {
                    continue;
                }

                if (!positionIsInBounds(lock.position)) {
                    continue;
                }

                checkMarkerBounds(lock.position, markerBoundsRef.current);
                const lockIcon = L.icon({
                    iconUrl: `${process.env.PUBLIC_URL}/maps/interactive/${getLockImage(lock)}.png`,
                    iconSize: [24, 24],
                    popupAnchor: [0, -12],
                });
                var lockTypeText;
                if (lock.lockType === "door") {
                    lockTypeText = tMaps("Door");
                } else if (lock.lockType === "container") {
                    lockTypeText = tMaps("Container");
                } else if (lock.lockType === "trunk") {
                    lockTypeText = tMaps("Car Door or Trunk");
                } else if (lock.lockType === "doorBlocker") {
                    lockTypeText = tMaps("Door Blocker");
                } else {
                    lockTypeText = tMaps("Lock");
                }

                const lockMarker = L.marker(pos(lock.position), {
                    icon: lockIcon,
                    position: lock.position,
                    title: `${tMaps("Lock")}: ${key.name}`,
                    id: key.id,
                    lockId: lock.id,
                    riseOnHover: true,
                });

                const popupContent = L.DomUtil.create("div");
                const lockTypeNode = L.DomUtil.create("div", undefined, popupContent);
                lockTypeNode.innerHTML = `<strong>${lockTypeText}</strong>`;
                if (lock.needsPower) {
                    const powerNode = L.DomUtil.create("div", undefined, popupContent);
                    powerNode.innerHTML = `<em>${tMaps("Needs power")}</em>`;
                }
                const lockImage = L.DomUtil.create("img", "popup-item");
                lockImage.setAttribute("src", `${key.baseImageLink}`);
                const lockLink = getReactLink(`/item/${key.normalizedName}`, lockImage);
                lockLink.append(`${key.name}`);
                popupContent.append(lockLink);
                // a door blocker's lock property is the id of the blocked door's own lock, if it has one
                addLockLinks(
                    popupContent,
                    tMaps("Blocks opening of"),
                    mapData.locks.filter((l) => l.id === lock.lock),
                );
                addLockLinks(
                    popupContent,
                    tMaps("Blocked by"),
                    mapData.locks.filter((l) => l.lock === lock.id),
                );
                addElevation(lock, popupContent);

                lockMarker.bindPopup(L.popup().setContent(popupContent));
                lockMarker.on("add", checkMarkerForActiveLayers);
                lockMarker.on("click", activateMarkerLayer);
                lockMarker.addTo(locks);
            }
            if (Object.keys(locks._layers).length > 0) {
                addLayer(locks, "lock", "Usable");
            }
        }

        //add loose loot
        if (mapData.lootLoose.length > 0) {
            const looseLootLayers = {};
            // Look items and categories up by id; searching the full lists for every loot point is slow.
            // (Plain objects because this component's name shadows the built-in Map.)
            const itemIndexes = Object.fromEntries(items.map((item, index) => [item.id, index]));
            const handbookCategories = Object.fromEntries(
                handbook.handbookCategories.map((category) => [category.id, category]),
            );
            for (const looseLoot of mapData.lootLoose) {
                if (!positionIsInBounds(looseLoot.position)) {
                    continue;
                }
                // Unique items in the same order as the items list
                const lootItems = [...new Set(looseLoot.items.map((lootItem) => itemIndexes[lootItem.id]))]
                    .filter((index) => index !== undefined)
                    .sort((a, b) => a - b)
                    .map((index) => items[index]);
                if (lootItems.length === 0) {
                    continue;
                }
                let iconSize = [24, 24];
                let iconUrl = `${process.env.PUBLIC_URL}/maps/interactive/${images.loose_loot}.png`;
                let markerTitle = t("Loose Loot");
                let className = "";
                const markerCategories = lootItems.reduce((markerCategories, item) => {
                    const category = handbookCategories[item.handbookCategories[0]?.id];
                    if (category) {
                        markerCategories.add(category);
                    }
                    return markerCategories;
                }, new Set());
                if (lootItems.length === 1) {
                    const item = lootItems[0];
                    iconUrl = item.baseImageLink;
                    markerTitle = item.name;
                    className = "loot-outline";
                    const pixelWidth = item.width * 63 + 1;
                    const pixelHeight = item.height * 63 + 1;
                    if (item.width > item.height) {
                        const scale = 24 / pixelWidth;
                        iconSize = [24, pixelHeight * scale];
                    } else {
                        const scale = 24 / pixelHeight;
                        iconSize = [pixelWidth * scale, 24];
                    }
                } else if (markerCategories.size === 1) {
                    const category = handbookCategories[markerCategories.values().next().value.id];
                    iconUrl = category.imageLink;
                    markerTitle = category.name;
                    //className = 'loot-outline';
                }
                const lootIcon = new L.Icon({
                    iconUrl,
                    iconSize,
                    popupAnchor: [0, -12],
                    className,
                });

                const lootMarker = L.marker(pos(looseLoot.position), {
                    icon: lootIcon,
                    title: markerTitle,
                    position: looseLoot.position,
                    items: lootItems.map((item) => item.name),
                    riseOnHover: true,
                    categories: [...markerCategories].map((cat) => cat.normalizedName),
                });

                const popup = L.DomUtil.create("div");
                const popupContent = L.DomUtil.create("div", undefined, popup);
                //L.DomUtil.create('div', undefined, popupContent).textContent = JSON.stringify(looseLoot.position);
                for (const lootItem of lootItems) {
                    //const lootContent = L.DomUtil.create('div', undefined, popupContent);
                    const lootImage = L.DomUtil.create("img", "popup-item");
                    lootImage.setAttribute("src", `${lootItem.baseImageLink}`);
                    const lootLink = getReactLink(`/item/${lootItem.normalizedName}`, lootImage);
                    lootLink.setAttribute("title", lootItem.name);
                    if (className) {
                        lootLink.append(`${lootItem.name}`);
                    }
                    popupContent.append(lootLink);
                    const category = handbookCategories[lootItem.handbookCategories[0]?.id];
                    if (!category) {
                        continue;
                    }
                    markerCategories.add(category.id);
                    if (!looseLootLayers[category.normalizedName]) {
                        looseLootLayers[category.normalizedName] = {
                            layer: L.layerGroup({ category: category.normalizedName }),
                            label: category.name,
                            image: category.imageLink,
                        };
                    }
                    lootMarker.addTo(looseLootLayers[category.normalizedName].layer);
                }

                addElevation(looseLoot, popup);
                lootMarker.bindPopup(L.popup().setContent(popup));

                lootMarker.on("add", checkMarkerForActiveLayers);
                lootMarker.on("click", activateMarkerLayer);
                //lootMarker.addTo(looseLootLayers[layerKey].layer);
            }
            for (const layerKey in looseLootLayers) {
                addLayer(
                    looseLootLayers[layerKey].layer,
                    layerKey,
                    "Loose Loot",
                    looseLootLayers[layerKey].label,
                    looseLootLayers[layerKey].image,
                );
            }
        }

        for (const id of focusItem.current) {
            if (focusOnPoi(id)) {
                focusItem.current = [];
                break;
            }
        }
        refreshMapSearch();
    }, [mapData, items, handbook, addLayer, t, tMaps, getPoiLinkElement, updateSavedMapSettings]);

    useEffect(() => {
        if (!mapData || mapData.projection !== "interactive") {
            return;
        }
        const map = mapRef.current;
        if (!map?.options.baseData) {
            return;
        }
        //console.log('loading player position marker');

        map.layerControl.removeLayerFromMap("player-position");

        // Add player position
        if (playerPosition && (playerPosition.map === mapData.key || playerPosition.map === null)) {
            map._container.classList.add("player-position-shown");
            const positionLayer = L.layerGroup();
            let addRotation = mapData.coordinateRotation;
            if (addRotation === 90 || addRotation === 270) {
                addRotation += 180;
            }
            const rotation = (playerPosition.rotation ?? 0) + addRotation;
            const image =
                playerPosition.rotation !== undefined ? "player-position.png" : "player-position-no-rotation.png";
            const playerIcon = L.divIcon({
                //iconUrl: `${process.env.PUBLIC_URL}/maps/interactive/player-position.png`,
                className: "marker",
                html: `<img src="${process.env.PUBLIC_URL}/maps/interactive/${image}" style="width: 24px; height: 24px; rotate: ${rotation}deg;"/>`,
                iconSize: [24, 24],
                iconAnchor: [12, 12],
                popupAnchor: [0, -12],
                //className: layerIncludesMarker(heightLayer, item) ? '' : 'off-level',
            });

            const positionMarker = L.marker(pos(playerPosition.position), {
                icon: playerIcon,
                zIndexOffset: 1000,
                position: playerPosition.position,
                markerType: "playerPosition",
            }).addTo(positionLayer);
            const closeButton = L.DomUtil.create("a");
            closeButton.innerHTML = tMaps("Clear");
            closeButton.addEventListener("click", () => {
                dispatch(setPlayerPosition(null));
            });
            positionMarker.bindPopup(L.popup().setContent(closeButton));
            positionMarker.on("add", checkMarkerForActiveLayers);
            positionMarker.on("click", activateMarkerLayer);
            positionLayer.addTo(mapRef.current);
            //layerControl.addOverlay(positionLayer, tMaps('Player'), tMaps('Misc'));
            addLayer(positionLayer, "player-position", "Landmarks");
            activateMarkerLayer({ target: positionMarker });
            mapRef.current.panTo(pos(playerPosition.position), { animate: true });
            refreshMapSearch();
        }
    }, [mapData, playerPosition, addLayer, dispatch, tMaps]);

    if (!mapData) {
        return <ErrorPage />;
    }

    return [
        <SEO
            title={`${t("Map of {{mapName}}", { mapName: mapData.displayText })} - ${t("Escape from Tarkov")} - ${t("Tarkov.dev")}`}
            description={mapData.description}
            image={`${window.location.origin}${process.env.PUBLIC_URL}${mapData.imageThumb}`}
            card="summary_large_image"
            key="seo-wrapper"
        />,
        <div
            className={`display-wrapper map-page${showOnlyActiveTasks ? " only-active-quest-markers" : ""}`}
            key="map-wrapper"
        >
            {mapData.projection !== "interactive" && [
                <Time
                    key="raid-info"
                    currentMap={currentMap}
                    normalizedName={mapData.normalizedName}
                    duration={mapData.duration}
                    players={mapData.players}
                    author={mapData.author}
                    authorLink={mapData.authorLink}
                />,
                <TransformWrapper
                    ref={ref}
                    initialScale={1}
                    centerOnInit={true}
                    wheel={{
                        step: 0.1,
                    }}
                    key="map-holder"
                >
                    <TransformComponent>
                        <div className="map-image-wrapper">
                            <img
                                alt={t("Map of {{mapName}}", { mapName: mapData.displayText })}
                                loading="lazy"
                                className="map-image"
                                title={t("Map of {{mapName}}", { mapName: mapData.displayText })}
                                src={`${process.env.PUBLIC_URL}${mapData.image}`}
                            />
                        </div>
                    </TransformComponent>
                </TransformWrapper>,
            ]}
            <div
                id="leaflet-map"
                ref={onMapContainerRefChange}
                className={"leaflet-map-container"}
                style={{ display: mapData.projection === "interactive" ? "" : "none" }}
            />
        </div>,
    ];
}
export default Map;
