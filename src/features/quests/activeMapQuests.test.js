import { describe, expect, it } from "@rstest/core";
import { selectQuestsWithActive } from "./index";

function quest(id, taskRequirements = []) {
    const rewards = { skillLevelReward: [] };
    return {
        id,
        trader: { id: "trader" },
        taskRequirements,
        traderRequirements: [],
        factionName: "Any",
        minPlayerLevel: 1,
        objectives: [],
        startRewards: rewards,
        finishRewards: rewards,
        failureOutcome: rewards,
    };
}

function questsWithStatus(trackerAvailableQuests, useTarkovTracker = true) {
    const tasks = [
        quest("accepted"),
        quest("available"),
        quest("dependent", [{ task: { id: "available" }, status: ["active"] }]),
    ];
    return selectQuestsWithActive({
        quests: { data: { tasks } },
        items: { data: { handbook: {} } },
        traders: { data: [] },
        settings: {
            gameMode: "regular",
            regular: {
                useTarkovTracker,
                trackerAvailableQuests,
                playerLevel: 10,
                completedQuests: [],
                failedQuests: [],
            },
        },
    }).map(({ id, active, activeOnMap }) => [id, active, activeOnMap]);
}

describe("map quest acceptance", () => {
    it("takes map availability from Tracker while preserving legacy browsing", () => {
        expect(questsWithStatus(["accepted"])).toEqual([
            ["accepted", true, true],
            ["available", true, false],
            ["dependent", true, false],
        ]);
    });

    it("supports empty, older server, and disabled integration states", () => {
        expect(questsWithStatus([]).map(([, , activeOnMap]) => activeOnMap)).toEqual([false, false, false]);
        expect(questsWithStatus(null).map(([, , activeOnMap]) => activeOnMap)).toEqual([true, true, true]);
        expect(questsWithStatus([], false).map(([, , activeOnMap]) => activeOnMap)).toEqual([true, true, true]);
    });
});
