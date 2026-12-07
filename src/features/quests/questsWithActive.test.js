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

function activeQuests(trackerAvailableQuests, useTarkovTracker = true) {
    const tasks = [
        quest("available"),
        quest("unlisted"),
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
    }).map(({ id, active }) => [id, active]);
}

describe("selectQuestsWithActive", () => {
    it("uses Tracker availability when provided", () => {
        expect(activeQuests(["available"])).toEqual([
            ["available", true],
            ["unlisted", false],
            ["dependent", false],
        ]);
        expect(activeQuests([]).map(([, active]) => active)).toEqual([false, false, false]);
    });

    it("uses local requirement checks without Tracker availability", () => {
        expect(activeQuests(null).map(([, active]) => active)).toEqual([true, true, true]);
        expect(activeQuests(["available"], false).map(([, active]) => active)).toEqual([true, true, true]);
    });
});
