import { z } from "zod";

export const gameModeSchema = z.enum(["regular", "pve", "pvp-season"]);
export const tarkovTrackerDomainSchema = z.enum(["tarkovtracker.io", "tarkovtracker.org"]);
export const pmcFactionSchema = z.enum(["NONE", "USEC", "BEAR"]);

// No upper bound: the level cap comes from live game data and can change with game updates.
export const playerLevelSchema = z.number().int().min(1);
export const levelInputSchema = z.string().trim().regex(/^\d+$/).transform(Number).pipe(playerLevelSchema);
const storedPlayerLevelSchema = z.union([playerLevelSchema, levelInputSchema]);
const nonnegativeIntegerSchema = z.number().int().nonnegative();
// No upper bound: station/trader/skill maximums come from live game data and can change with game updates.
const storedNonnegativeInteger = z.union([
    nonnegativeIntegerSchema,
    z.string().trim().regex(/^\d+$/).transform(Number).pipe(nonnegativeIntegerSchema),
]);

export function parseLevelInput(text: string): number | undefined {
    const result = levelInputSchema.safeParse(text);
    return result.success ? result.data : undefined;
}

export const traderLevelSchema = z.object({
    prapor: storedNonnegativeInteger.catch(4),
    therapist: storedNonnegativeInteger.catch(4),
    fence: storedNonnegativeInteger.catch(0),
    skier: storedNonnegativeInteger.catch(4),
    peacekeeper: storedNonnegativeInteger.catch(4),
    mechanic: storedNonnegativeInteger.catch(4),
    ragman: storedNonnegativeInteger.catch(4),
    jaeger: storedNonnegativeInteger.catch(4),
    ref: storedNonnegativeInteger.catch(4),
});

export const stationLevelSchema = z.object({
    "bitcoin-farm": storedNonnegativeInteger.catch(3),
    "booze-generator": storedNonnegativeInteger.catch(1),
    "christmas-tree": storedNonnegativeInteger.catch(1),
    "intelligence-center": storedNonnegativeInteger.catch(3),
    "lavatory": storedNonnegativeInteger.catch(3),
    "medstation": storedNonnegativeInteger.catch(3),
    "nutrition-unit": storedNonnegativeInteger.catch(3),
    "water-collector": storedNonnegativeInteger.catch(3),
    "workbench": storedNonnegativeInteger.catch(3),
    "solar-power": storedNonnegativeInteger.catch(0),
    "air-filtering-unit": storedNonnegativeInteger.catch(0),
    "cultist-circle": storedNonnegativeInteger.catch(0),
    "defective-wall": storedNonnegativeInteger.catch(0),
    "gear-rack": storedNonnegativeInteger.catch(0),
    "generator": storedNonnegativeInteger.catch(0),
    "gym": storedNonnegativeInteger.catch(0),
    "hall-of-fame": storedNonnegativeInteger.catch(0),
    "heating": storedNonnegativeInteger.catch(0),
    "illumination": storedNonnegativeInteger.catch(0),
    "library": storedNonnegativeInteger.catch(0),
    "rest-space": storedNonnegativeInteger.catch(0),
    "scav-case": storedNonnegativeInteger.catch(0),
    "security": storedNonnegativeInteger.catch(0),
    "shooting-range": storedNonnegativeInteger.catch(0),
    "stash": storedNonnegativeInteger.catch(0),
    "vents": storedNonnegativeInteger.catch(0),
    "weapon-rack": storedNonnegativeInteger.catch(0),
});

export const skillLevelSchema = z.object({
    "crafting": storedNonnegativeInteger.catch(0),
    "hideout-management": storedNonnegativeInteger.catch(0),
    "metabolism": storedNonnegativeInteger.catch(0),
});

export const traderKeySchema = traderLevelSchema.keyof();
export const stationKeySchema = stationLevelSchema.keyof();
export const skillKeySchema = skillLevelSchema.keyof();
export const levelSettingKeySchema = z.enum([
    ...traderKeySchema.options,
    ...stationKeySchema.options,
    ...skillKeySchema.options,
]);

export const gameModeSettingsSchema = z.object({
    playerLevel: storedPlayerLevelSchema.catch(72),
    pmcFaction: pmcFactionSchema.catch("NONE"),
    useTarkovTracker: z.boolean().catch(false),
    tarkovTrackerAPIKey: z.string().catch(""),
    completedQuests: z.array(z.string()).catch([]),
    trackerAvailableQuests: z.array(z.string()).nullable().catch(null),
    failedQuests: z.array(z.string()).catch([]),
    tarkovTrackerModules: z.array(z.string()).catch([]),
    objectivesCompleted: z.array(z.string()).catch([]),
    objectivesCompletionProgress: z.record(z.string(), nonnegativeIntegerSchema).catch({}),
    minDogtagLevel: storedPlayerLevelSchema.catch(1),
    hideDogtagBarters: z.boolean().catch(false),
    ...traderLevelSchema.shape,
    ...stationLevelSchema.shape,
    ...skillLevelSchema.shape,
});

export function parseGameModeSettings(input: unknown, defaults = gameModeSettingsSchema.parse({})) {
    const record = z.record(z.string(), z.unknown()).safeParse(input);
    return gameModeSettingsSchema.parse({ ...defaults, ...(record.success ? record.data : {}) });
}

export const playerPositionSchema = z.object({
    map: z.string().nullable(),
    position: z.object({ x: z.number(), y: z.number(), z: z.number() }),
    rotation: z.number().optional(),
});

// TarkovTracker responses are parsed leniently: one malformed field or entry must not reject the
// whole sync. The { data: {...} } shape and the three progress arrays are required, though: a
// missing array must fail the fetch rather than wipe the user's saved progress.
const lenientBoolean = z.boolean().catch(false);
const lenientCount = z
    .number()
    .finite()
    .nonnegative()
    .transform((count) => Math.round(count))
    .catch(0);

function lenientArray<T extends z.ZodType>(entrySchema: T) {
    return z.array(z.unknown()).transform((entries) =>
        entries.flatMap((entry) => {
            const result = entrySchema.safeParse(entry);
            return result.success ? [result.data as z.output<T>] : [];
        }),
    );
}

export const tarkovTrackerTokenSchema = z.object({
    success: z.literal(true),
    permissions: z.array(z.string()),
    gameMode: z.enum(["pvp", "pve", "seasonal"]),
});

export const tarkovTrackerResponseSchema = z.object({
    meta: z
        .object({
            taskAvailability: z.enum(["tracker", "unavailable"]).optional(),
        })
        .optional()
        .catch(undefined),
    data: z.object({
        tasksProgress: lenientArray(
            z.object({
                id: z.string(),
                complete: lenientBoolean,
                invalid: lenientBoolean,
                failed: lenientBoolean,
                active: z.boolean().optional().catch(undefined),
            }),
        ),
        taskObjectivesProgress: lenientArray(
            z.object({
                id: z.string(),
                complete: lenientBoolean,
                count: lenientCount,
            }),
        ),
        // undefined means "keep the current value"
        playerLevel: z
            .number()
            .finite()
            .transform((level) => Math.round(level))
            .pipe(playerLevelSchema)
            .optional()
            .catch(undefined),
        pmcFaction: z
            .string()
            .transform((faction) => faction.trim().toUpperCase())
            .pipe(pmcFactionSchema)
            .optional()
            .catch(undefined),
        hideoutModulesProgress: lenientArray(z.object({ id: z.string(), complete: lenientBoolean })),
    }),
});
