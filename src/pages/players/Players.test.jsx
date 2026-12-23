import { afterEach, expect, it, rstest } from "@rstest/core";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import "#src/i18n.js";

import playerStats from "../../modules/player-stats.mjs";
import Players from "./index.jsx";

// Offline component test. No external widget, network requests, or real player data.
rstest.mock("@marsidev/react-turnstile", () => ({ Turnstile: () => null }));
rstest.mock("../../hooks/useTurnstileToken.jsx", () => ({
    default: () => ({ turnstileRef: null, onSuccess: () => {}, getToken: async () => undefined }),
}));
rstest.mock("../../modules/player-stats.mjs", () => ({
    default: {
        searchPlayers: rstest.fn(async (_name, mode) =>
            mode === "arena" ? [{ aid: 1001, name: "ArenaFixture" }] : [{ aid: 2001, name: "RegularFixture" }],
        ),
    },
    getTurnstileErrorMessage: () => "",
}));

afterEach(() => {
    cleanup();
    rstest.clearAllMocks();
});

function renderArenaSearch() {
    const store = configureStore({ reducer: { settings: (state = { gameMode: "arena" }) => state } });
    render(
        <Provider store={store}>
            <MemoryRouter initialEntries={["/players?gameMode=arena"]}>
                <Players />
            </MemoryRouter>
        </Provider>,
    );
    fireEvent.change(screen.getByPlaceholderText(/between 3 and 15 characters/i), { target: { value: "fixture" } });
    return screen.getByRole("button", { name: /search/i });
}

async function submitArenaSearch() {
    fireEvent.click(renderArenaSearch());
    expect(await screen.findByRole("link", { name: "ArenaFixture" })).toHaveAttribute("href", "/players/arena/1001");
}

function switchToRegular() {
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: /^(PvP|game_mode_regular)$/i }));
}

it("never retargets a cached Arena result upon switching the search mode", async () => {
    await submitArenaSearch();
    switchToRegular();
    expect(playerStats.searchPlayers).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("link", { name: "ArenaFixture" })).not.toBeInTheDocument();
});

it("uses the new mode when a new search is actually submitted", async () => {
    await submitArenaSearch();
    switchToRegular();
    fireEvent.click(screen.getByRole("button", { name: /search/i }));
    expect(await screen.findByRole("link", { name: "RegularFixture" })).toHaveAttribute(
        "href",
        "/players/regular/2001",
    );
    expect(playerStats.searchPlayers.mock.calls.map((call) => call[1])).toEqual(["arena", "regular"]);
});

it("keeps the newer PvP results when the Arena response arrives last", async () => {
    const arena = Promise.withResolvers();
    playerStats.searchPlayers.mockReturnValueOnce(arena.promise);

    const searchButton = renderArenaSearch();
    fireEvent.click(searchButton);
    await waitFor(() => expect(playerStats.searchPlayers).toHaveBeenCalledTimes(1));
    switchToRegular();
    fireEvent.click(searchButton);
    expect(await screen.findByRole("link", { name: "RegularFixture" })).toHaveAttribute(
        "href",
        "/players/regular/2001",
    );

    await act(async () => {
        arena.resolve([{ aid: 1001, name: "ArenaFixture" }]);
    });
    expect(screen.getByRole("link", { name: "RegularFixture" })).toHaveAttribute("href", "/players/regular/2001");
    expect(screen.queryByRole("link", { name: "ArenaFixture" })).not.toBeInTheDocument();
});

it("selects PvP with Enter without submitting another search", async () => {
    await submitArenaSearch();
    const modeSelector = screen.getByRole("combobox");
    fireEvent.keyDown(modeSelector, { key: "ArrowDown" });
    fireEvent.keyDown(modeSelector, { key: "Home" });
    await act(async () => {
        fireEvent.keyDown(modeSelector, { key: "Enter" });
    });
    fireEvent.keyUp(modeSelector, { key: "Enter" });

    expect(screen.getByText(/^(PvP|game_mode_regular)$/i)).toBeInTheDocument();
    expect(playerStats.searchPlayers.mock.calls.map((call) => call[1])).toEqual(["arena"]);
    expect(screen.queryByRole("link", { name: "ArenaFixture" })).not.toBeInTheDocument();
});

it("keeps cached results when another search finishes after a cached search is resubmitted", async () => {
    const bravo = Promise.withResolvers();
    playerStats.searchPlayers
        .mockResolvedValueOnce([{ aid: 1001, name: "AlphaFixture" }])
        .mockReturnValueOnce(bravo.promise);

    const searchButton = renderArenaSearch();
    const input = screen.getByPlaceholderText(/between 3 and 15 characters/i);
    const submit = (value) => {
        fireEvent.change(input, { target: { value } });
        fireEvent.click(searchButton);
    };

    submit("Alpha");
    expect(await screen.findByRole("link", { name: "AlphaFixture" })).toHaveAttribute("href", "/players/arena/1001");
    submit("Bravo");
    await waitFor(() => expect(playerStats.searchPlayers).toHaveBeenCalledTimes(2));
    submit("Alpha");
    const loadingClearedOnCacheHit = screen.queryByRole("button", { name: /^search$/i }) === searchButton;

    await act(async () => {
        bravo.resolve([{ aid: 1002, name: "BravoFixture" }]);
    });

    expect(screen.getByRole("link", { name: "AlphaFixture" })).toHaveAttribute("href", "/players/arena/1001");
    expect(screen.queryByRole("link", { name: "BravoFixture" })).not.toBeInTheDocument();
    expect(loadingClearedOnCacheHit).toBe(true);
    expect(playerStats.searchPlayers.mock.calls.map(([name]) => name)).toEqual(["Alpha", "Bravo"]);
});
