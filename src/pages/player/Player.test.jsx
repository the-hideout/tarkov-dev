import { afterEach, expect, it, rstest } from "@rstest/core";
import { cleanup, render, screen, within } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router";
import { mockAllIsIntersecting } from "react-intersection-observer/test-utils";
import "#src/i18n.js";

import playerStats from "../../modules/player-stats.mjs";
import Player from "./index.jsx";

// Offline component test. No external widget, network requests, or real player data.
rstest.mock("@marsidev/react-turnstile", () => ({ Turnstile: () => null }));
rstest.mock("../../hooks/useTurnstileToken.jsx", () => {
    // stable references: the page keeps them in effect dependencies
    const onSuccess = () => {};
    const getToken = async () => undefined;
    return { default: () => ({ turnstileRef: null, onSuccess, getToken }) };
});
rstest.mock("../../features/items/index.js", () => ({
    default: () => ({ data: { items: [], itemsMap: {} } }),
    useHandbookData: () => ({ data: { playerLevels: [], skills: [], mastering: [] } }),
}));
rstest.mock("../../features/quests/index.js", () => ({
    usePrestigeData: () => ({ data: [] }),
    useAchievementsData: () => ({ data: [] }),
}));
rstest.mock("../../modules/player-stats.mjs", () => ({
    default: {
        getProfile: rstest.fn(),
        searchPlayers: rstest.fn(),
    },
    getTurnstileErrorMessage: () => "",
}));

// Arena counters for the modes in issue #1373: four modes the page already knows plus
// ShootOut Duo, which the page used to leave out of the rows and the totals.
const shootOutDuo = { Kills: 39, Deaths: 23, RoundMvpCount: 17, MatchMvpCount: 1 };
const countersWithoutShootOutDuo = {
    UnrankedOverall: { Counters: { Kills: 813, Deaths: 627 } },
    UnrankedTeamFight: { Counters: { Kills: 400, Deaths: 300, RoundMvpCount: 10, MatchMvpCount: 4 } },
    UnrankedLastHero: { Counters: { Kills: 200, Deaths: 150, RoundMvpCount: 8, MatchMvpCount: 3 } },
    UnrankedCheckPoint: { Counters: { Kills: 150, Deaths: 120, RoundMvpCount: 9, MatchMvpCount: 3 } },
    UnrankedBlastGang: { Counters: { Kills: 63, Deaths: 57, RoundMvpCount: 7, MatchMvpCount: 2 } },
};
const countersWithShootOutDuo = {
    ...countersWithoutShootOutDuo,
    UnrankedOverall: { Counters: { Kills: 852, Deaths: 650 } },
    UnrankedShootOutDuo: { Counters: shootOutDuo },
};

function renderProfile(arenaOverAllCounters) {
    playerStats.getProfile.mockResolvedValue({
        aid: 1448970,
        info: {
            nickname: "ArenaFixture",
            side: "Arena",
            experience: 1,
            memberCategory: 0,
            bannedUntil: 0,
            prestigeLevel: 0,
        },
        customization: {},
        skills: {},
        equipment: {},
        achievements: {},
        favoriteItems: [],
        pmcStats: {},
        scavStats: {},
        stat: { arenaOverAllCounters },
    });
    playerStats.searchPlayers.mockResolvedValue([{ aid: 1448970, name: "ArenaFixture" }]);
    mockAllIsIntersecting(true);
    const store = configureStore({ reducer: { settings: (state = { gameMode: "arena" }) => state } });
    render(
        <Provider store={store}>
            <MemoryRouter initialEntries={["/players/arena/1448970"]}>
                <Routes>
                    <Route path="/players/:gameMode/:accountId" element={<Player />} />
                </Routes>
            </MemoryRouter>
        </Provider>,
    );
}

function arenaModeTable() {
    const heading = screen.getByText("Arena Mode Stats");
    return [...heading.parentElement.querySelectorAll("table")].find((table) => within(table).queryByText("Mode"));
}

function totalRowCells(table) {
    return within(within(table).getByText("Total").closest("tr"))
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
}

afterEach(() => {
    cleanup();
    rstest.clearAllMocks();
});

it("shows ShootOut Duo and counts it once in the totals", async () => {
    renderProfile(countersWithShootOutDuo);
    await screen.findByText("Arena Mode Stats");

    const table = arenaModeTable();
    expect(within(table).getByText("ShootOut Duo")).toBeInTheDocument();
    expect(totalRowCells(table).slice(0, 4)).toEqual(["Total", "852", "650", "1.31"]);
    const shootOutDuoRow = within(within(table).getByText("ShootOut Duo").closest("tr"))
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(shootOutDuoRow.slice(0, 4)).toEqual(["ShootOut Duo", "39", "23", "1.70"]);
});

it("keeps the totals of a profile without ShootOut Duo", async () => {
    renderProfile(countersWithoutShootOutDuo);
    await screen.findByText("Arena Mode Stats");

    const table = arenaModeTable();
    expect(within(table).queryByText("ShootOut Duo")).not.toBeInTheDocument();
    expect(totalRowCells(table).slice(0, 4)).toEqual(["Total", "813", "627", "1.30"]);
});
