import { afterEach, expect, it, rstest } from "@rstest/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router";
import "#src/i18n.js";

import rawMapsData from "../../data/maps.json";
import Map from "./index.jsx";

// Offline component test with a minimal two-floor tile map that, like most maps, has no layerLabel.
const { fixtureMap } = rstest.hoisted(() => ({
    fixtureMap: {
        key: "fixture",
        normalizedName: "fixture",
        displayText: "Fixture",
        projection: "interactive",
        tilePath: "/fixture/{z}/{x}/{y}.png",
        minZoom: 1,
        maxZoom: 3,
        bounds: [
            [-100, -100],
            [100, 100],
        ],
        layers: [{ name: "Second Floor", tilePath: "/fixture-2/{z}/{x}/{y}.png", extents: [{ height: [3, 6] }] }],
        // no markers
        spawns: [],
        bosses: [],
        extracts: [],
        transits: [],
        locks: [],
        switches: [],
        hazards: [],
        stationaryWeapons: [],
        lootContainers: [],
        lootLoose: [],
    },
}));
rstest.mock("../../features/maps/index.js", () => {
    const allMaps = { fixture: fixtureMap };
    return { useMapImages: () => allMaps };
});
rstest.mock("../../features/items/index.js", () => {
    const result = { data: [] };
    return { default: () => result, useHandbookData: () => result };
});
rstest.mock("../../features/quests/index.js", () => {
    const result = { data: [] };
    return { default: () => result };
});
rstest.mock("../../components/SEO.jsx", () => ({ default: () => null }));

// jsdom has no ResizeObserver
globalThis.ResizeObserver ??= class {
    observe() {}
};

// the page reads its layer config straight from maps.json
rawMapsData.push({ normalizedName: "fixture", maps: [fixtureMap] });

afterEach(() => {
    cleanup();
    localStorage.clear();
});

it("restores the ground floor when a floor is removed from a map without a layerLabel", () => {
    const state = { gameMode: "regular", regular: {}, playerPosition: null };
    const store = configureStore({ reducer: { settings: (settings = state) => settings } });
    const { container } = render(
        <Provider store={store}>
            <MemoryRouter initialEntries={["/map/fixture"]}>
                <Routes>
                    <Route path="/map/:currentMap" element={<Map />} />
                </Routes>
            </MemoryRouter>
        </Provider>,
    );
    const groundFloor = container.querySelector(".leaflet-tile-pane .leaflet-layer");
    const secondFloor = screen.getByRole("checkbox", { name: "Second Floor" });

    fireEvent.click(secondFloor);
    expect(groundFloor).toHaveClass("off-level");

    // without the guard the remove handler throws here and leaves the ground floor dimmed
    fireEvent.click(secondFloor);
    expect(groundFloor).not.toHaveClass("off-level");
});
