import { supabase } from './supabase.js';

// Соответствие:
// Серебро -> honey (Мёд)
// Кристаллы -> pollen (Пыльца)
// Золото -> perga (Перга)
// Слава -> glory (Слава)
export const LEVEL_TABLE = [
  { level: 1, exp: 0, honey: 300, pollen: 0, perga: 0, glory: 0 },
  { level: 2, exp: 5, honey: 501, pollen: 0, perga: 3, glory: 4 },
  { level: 3, exp: 15, honey: 510, pollen: 0, perga: 6, glory: 8 },
  { level: 4, exp: 30, honey: 538, pollen: 0, perga: 9, glory: 12 },
  { level: 5, exp: 50, honey: 597, pollen: 0, perga: 12, glory: 16 },
  { level: 6, exp: 80, honey: 703, pollen: 0, perga: 15, glory: 20 },
  { level: 7, exp: 120, honey: 870, pollen: 0, perga: 18, glory: 24 },
  { level: 8, exp: 170, honey: 1115, pollen: 0, perga: 21, glory: 28 },
  { level: 9, exp: 230, honey: 1455, pollen: 0, perga: 24, glory: 32 },
  { level: 10, exp: 300, honey: 1909, pollen: 0, perga: 27, glory: 36 },
  { level: 11, exp: 385, honey: 2495, pollen: 0, perga: 30, glory: 40 },
  { level: 12, exp: 486, honey: 3233, pollen: 0, perga: 33, glory: 44 },
  { level: 13, exp: 600, honey: 4142, pollen: 0, perga: 36, glory: 48 },
  { level: 14, exp: 730, honey: 5243, pollen: 0, perga: 39, glory: 52 },
  { level: 15, exp: 875, honey: 6557, pollen: 0, perga: 42, glory: 56 },
  { level: 16, exp: 1040, honey: 8105, pollen: 0, perga: 45, glory: 60 },
  { level: 17, exp: 1225, honey: 9910, pollen: 0, perga: 48, glory: 64 },
  { level: 18, exp: 1430, honey: 11994, pollen: 0, perga: 51, glory: 68 },
  { level: 19, exp: 1655, honey: 14380, pollen: 0, perga: 54, glory: 72 },
  { level: 20, exp: 1900, honey: 17092, pollen: 0, perga: 57, glory: 76 },
  { level: 21, exp: 2170, honey: 20152, pollen: 0, perga: 60, glory: 80 },
  { level: 22, exp: 2465, honey: 23585, pollen: 0, perga: 63, glory: 84 },
  { level: 23, exp: 2785, honey: 27415, pollen: 0, perga: 66, glory: 88 },
  { level: 24, exp: 3130, honey: 31667, pollen: 0, perga: 69, glory: 92 },
  { level: 25, exp: 3500, honey: 36367, pollen: 0, perga: 72, glory: 96 },
  { level: 26, exp: 3900, honey: 41539, pollen: 0, perga: 75, glory: 100 },
  { level: 27, exp: 4330, honey: 47210, pollen: 0, perga: 78, glory: 104 },
  { level: 28, exp: 4790, honey: 53405, pollen: 0, perga: 81, glory: 108 },
  { level: 29, exp: 5280, honey: 60152, pollen: 0, perga: 84, glory: 112 },
  { level: 30, exp: 5800, honey: 67475, pollen: 0, perga: 87, glory: 116 },
  { level: 31, exp: 6355, honey: 75403, pollen: 0, perga: 90, glory: 120 },
  { level: 32, exp: 6945, honey: 83963, pollen: 0, perga: 93, glory: 124 },
  { level: 33, exp: 7570, honey: 93182, pollen: 0, perga: 96, glory: 128 },
  { level: 34, exp: 8230, honey: 103088, pollen: 0, perga: 99, glory: 132 },
  { level: 35, exp: 8925, honey: 113709, pollen: 0, perga: 102, glory: 136 },
  { level: 36, exp: 9657, honey: 125073, pollen: 0, perga: 105, glory: 140 },
  { level: 37, exp: 10427, honey: 137209, pollen: 0, perga: 108, glory: 144 },
  { level: 38, exp: 11237, honey: 150146, pollen: 0, perga: 111, glory: 148 },
  { level: 39, exp: 12089, honey: 163913, pollen: 0, perga: 114, glory: 152 },
  { level: 40, exp: 12985, honey: 178538, pollen: 0, perga: 117, glory: 156 },
  { level: 41, exp: 13927, honey: 194052, pollen: 0, perga: 120, glory: 160 },
  { level: 42, exp: 14917, honey: 210484, pollen: 0, perga: 123, glory: 164 },
  { level: 43, exp: 15957, honey: 227850, pollen: 0, perga: 126, glory: 168 },
  { level: 44, exp: 17049, honey: 246160, pollen: 0, perga: 129, glory: 172 },
  { level: 45, exp: 18195, honey: 265420, pollen: 0, perga: 132, glory: 176 },
  { level: 46, exp: 19397, honey: 285640, pollen: 0, perga: 135, glory: 180 },
  { level: 47, exp: 20658, honey: 306830, pollen: 0, perga: 138, glory: 184 },
  { level: 48, exp: 21980, honey: 329000, pollen: 0, perga: 141, glory: 188 },
  { level: 49, exp: 23366, honey: 352160, pollen: 0, perga: 144, glory: 192 },
  { level: 50, exp: 24818, honey: 376320, pollen: 0, perga: 147, glory: 196 },
  { level: 51, exp: 26339, honey: 401490, pollen: 0, perga: 150, glory: 200 },
  { level: 52, exp: 27931, honey: 427680, pollen: 0, perga: 153, glory: 204 },
  { level: 53, exp: 29597, honey: 454900, pollen: 0, perga: 156, glory: 208 },
  { level: 54, exp: 31340, honey: 483160, pollen: 0, perga: 159, glory: 212 },
  { level: 55, exp: 33163, honey: 512470, pollen: 0, perga: 162, glory: 216 },
  { level: 56, exp: 35069, honey: 542840, pollen: 0, perga: 165, glory: 220 },
  { level: 57, exp: 37061, honey: 574280, pollen: 0, perga: 168, glory: 224 },
  { level: 58, exp: 39143, honey: 606800, pollen: 0, perga: 171, glory: 228 },
  { level: 59, exp: 41318, honey: 640410, pollen: 0, perga: 174, glory: 232 },
  { level: 60, exp: 43589, honey: 675120, pollen: 0, perga: 177, glory: 236 },
  { level: 61, exp: 45960, honey: 710940, pollen: 0, perga: 180, glory: 240 },
  { level: 62, exp: 48434, honey: 747880, pollen: 0, perga: 183, glory: 244 },
  { level: 63, exp: 51015, honey: 785950, pollen: 0, perga: 186, glory: 248 },
  { level: 64, exp: 53707, honey: 825160, pollen: 0, perga: 189, glory: 252 },
  { level: 65, exp: 56513, honey: 865520, pollen: 0, perga: 192, glory: 256 },
  { level: 66, exp: 59437, honey: 907040, pollen: 0, perga: 195, glory: 260 },
  { level: 67, exp: 62483, honey: 949730, pollen: 0, perga: 198, glory: 264 },
  { level: 68, exp: 65655, honey: 993600, pollen: 0, perga: 201, glory: 268 },
  { level: 69, exp: 68957, honey: 1038660, pollen: 0, perga: 204, glory: 272 },
  { level: 70, exp: 72393, honey: 1084920, pollen: 0, perga: 207, glory: 276 },
  { level: 71, exp: 75968, honey: 1132390, pollen: 0, perga: 210, glory: 280 },
  { level: 72, exp: 79686, honey: 1181080, pollen: 0, perga: 213, glory: 284 },
  { level: 73, exp: 83552, honey: 1231000, pollen: 0, perga: 216, glory: 288 },
  { level: 74, exp: 87570, honey: 1282160, pollen: 0, perga: 219, glory: 292 },
  { level: 75, exp: 91745, honey: 1334570, pollen: 0, perga: 222, glory: 296 },
  { level: 76, exp: 96081, honey: 1388240, pollen: 0, perga: 225, glory: 300 },
  { level: 77, exp: 100583, honey: 1443180, pollen: 0, perga: 228, glory: 304 },
  { level: 78, exp: 105256, honey: 1499400, pollen: 0, perga: 231, glory: 308 },
  { level: 79, exp: 110105, honey: 1556910, pollen: 0, perga: 234, glory: 312 },
  { level: 80, exp: 115134, honey: 1615720, pollen: 0, perga: 237, glory: 316 },
  { level: 81, exp: 120349, honey: 1675840, pollen: 0, perga: 240, glory: 320 },
  { level: 82, exp: 125754, honey: 1737280, pollen: 0, perga: 243, glory: 324 },
  { level: 83, exp: 131355, honey: 1800050, pollen: 0, perga: 246, glory: 328 },
  { level: 84, exp: 137157, honey: 1864160, pollen: 0, perga: 249, glory: 332 },
  { level: 85, exp: 143165, honey: 1929620, pollen: 0, perga: 252, glory: 336 },
  { level: 86, exp: 149384, honey: 1996440, pollen: 0, perga: 255, glory: 340 },
  { level: 87, exp: 155819, honey: 2064630, pollen: 0, perga: 258, glory: 344 },
  { level: 88, exp: 162476, honey: 2134200, pollen: 0, perga: 261, glory: 348 },
  { level: 89, exp: 169360, honey: 2205160, pollen: 0, perga: 264, glory: 352 },
  { level: 90, exp: 176476, honey: 2277520, pollen: 0, perga: 267, glory: 356 },
  { level: 91, exp: 183830, honey: 2351290, pollen: 0, perga: 270, glory: 360 },
  { level: 92, exp: 191427, honey: 2426480, pollen: 0, perga: 273, glory: 364 },
  { level: 93, exp: 199272, honey: 2503100, pollen: 0, perga: 276, glory: 368 },
  { level: 94, exp: 207370, honey: 2581160, pollen: 0, perga: 279, glory: 372 },
  { level: 95, exp: 215727, honey: 2660670, pollen: 0, perga: 282, glory: 376 },
  { level: 96, exp: 224301, honey: 2741640, pollen: 0, perga: 285, glory: 380 },
  { level: 97, exp: 233141, honey: 2824080, pollen: 0, perga: 288, glory: 384 },
  { level: 98, exp: 242252, honey: 2908000, pollen: 0, perga: 291, glory: 388 },
  { level: 99, exp: 251640, honey: 2993410, pollen: 0, perga: 294, glory: 392 },
  { level: 100, exp: 261310, honey: 3080320, pollen: 0, perga: 297, glory: 396 }
];

const RANKS = {
  ru: [
    { minLevel: 1, title: 'Личинка' },
    { minLevel: 5, title: 'Сборщик пыльцы' },
    { minLevel: 10, title: 'Строитель сот' },
    { minLevel: 16, title: 'Страж улья' },
    { minLevel: 23, title: 'Воин роя' },
    { minLevel: 30, title: 'Мастер нектара' },
    { minLevel: 36, title: 'Командир пасеки' },
    { minLevel: 41, title: 'Владыка улья' },
    { minLevel: 55, title: 'Хранитель пасеки' },
    { minLevel: 75, title: 'Великий пчеловод' },
    { minLevel: 90, title: 'Легенда улья' }
  ],
  ua: [
    { minLevel: 1, title: 'Личинка' },
    { minLevel: 5, title: 'Збирач пилку' },
    { minLevel: 10, title: 'Будівельник стільників' },
    { minLevel: 16, title: 'Вартовий вулика' },
    { minLevel: 23, title: 'Воїн рою' },
    { minLevel: 30, title: 'Майстер нектару' },
    { minLevel: 36, title: 'Командир пасіки' },
    { minLevel: 41, title: 'Володар вулика' },
    { minLevel: 55, title: 'Охоронець пасіки' },
    { minLevel: 75, title: 'Великий бджоляр' },
    { minLevel: 90, title: 'Легенда вулика' }
  ]
};

export function getRankForLevel(level, lang = 'ru') {
  const list = RANKS[lang] || RANKS.ru;
  let current = list[0].title;
  for (const item of list) {
    if (level >= item.minLevel) {
      current = item.title;
    }
  }
  return current;
}

export function getLevelEntry(level) {
  const safeLvl = Math.max(1, Number(level) || 1);
  const found = LEVEL_TABLE.find((row) => row.level === safeLvl);
  if (found) return found;

  const last = LEVEL_TABLE[LEVEL_TABLE.length - 1];
  const extraSteps = safeLvl - last.level;
  return {
    level: safeLvl,
    exp: last.exp + 10000 * extraSteps,
    honey: last.honey + 88000 * extraSteps,
    pollen: 0,
    perga: last.perga + 3 * extraSteps,
    glory: last.glory + 4 * extraSteps
  };
}

export function calculateLevelState(expInput = 0, lang = 'ru') {
  const exp = Math.max(0, Number(expInput) || 0);

  let currentEntry = LEVEL_TABLE[0];
  let nextEntry = LEVEL_TABLE[1] || null;

  for (let i = 0; i < LEVEL_TABLE.length; i++) {
    const entry = LEVEL_TABLE[i];
    if (exp >= entry.exp) {
      currentEntry = entry;
      nextEntry = LEVEL_TABLE[i + 1] || null;
    } else {
      break;
    }
  }

  if (!nextEntry) {
    nextEntry = getLevelEntry(currentEntry.level + 1);
  }

  const levelSpan = Math.max(1, nextEntry.exp - currentEntry.exp);
  const expIntoLevel = Math.max(0, exp - currentEntry.exp);
  const expToNext = Math.max(0, nextEntry.exp - exp);
  const progressPct = Math.min(100, Math.max(0, Math.floor((expIntoLevel / levelSpan) * 100)));

  return {
    exp,
    level: currentEntry.level,
    title: getRankForLevel(currentEntry.level, lang),
    currentLevelExp: currentEntry.exp,
    nextLevelExp: nextEntry.exp,
    expToNext,
    progressPct,
    reward: {
      honey: currentEntry.honey,
      pollen: currentEntry.pollen,
      perga: currentEntry.perga,
      glory: currentEntry.glory
    }
  };
}

export function resolveEffectiveLevel(player) {
  const expVal = Number(player?.exp ?? player?.xp ?? 0);
  const expState = calculateLevelState(expVal, 'ru');
  if (expVal > 0 || expState.level > 1) {
    return expState.level;
  }
  const dbLvl = Number(player?.level ?? 1);
  return Number.isFinite(dbLvl) && dbLvl >= 1 ? dbLvl : 1;
}

export async function syncPlayerLevel(player) {
  if (!player) return player;
  const computedLevel = resolveEffectiveLevel(player);
  const currentDbLevel = Number(player.level ?? 0);
  const nextPlayer = { ...player, level: computedLevel };

  if (currentDbLevel === computedLevel || !player.id) {
    return nextPlayer;
  }

  try {
    const { data, error } = await supabase
      .from('players')
      .update({ level: computedLevel })
      .eq('id', player.id)
      .select('*')
      .maybeSingle();

    if (!error && data) {
      return { ...nextPlayer, ...data, level: computedLevel };
    }
  } catch (_) {}

  return nextPlayer;
}

export async function awardPlayerExp(player, gainedExp, options = {}) {
  const { grantLevelRewards = true } = options;
  const addExp = Math.max(0, Number(gainedExp) || 0);
  const currentExp = Math.max(0, Number(player?.exp ?? player?.xp ?? 0));
  const beforeState = calculateLevelState(currentExp);
  const nextExp = currentExp + addExp;
  const afterState = calculateLevelState(nextExp);
  const levelsGained = Math.max(0, afterState.level - beforeState.level);

  let bonusHoney = 0;
  let bonusPollen = 0;
  let bonusPerga = 0;
  let bonusGlory = 0;

  if (grantLevelRewards && levelsGained > 0) {
    for (let lvl = beforeState.level + 1; lvl <= afterState.level; lvl++) {
      const entry = getLevelEntry(lvl);
      bonusHoney += entry.honey;
      bonusPollen += entry.pollen;
      bonusPerga += entry.perga;
      bonusGlory += entry.glory;
    }
  }

  const updates = {
    exp: nextExp,
    level: afterState.level,
    honey: (Number(player?.honey) || 0) + bonusHoney,
    pollen: (Number(player?.pollen) || 0) + bonusPollen,
    perga: (Number(player?.perga) || 0) + bonusPerga,
    glory: (Number(player?.glory) || 0) + bonusGlory
  };

  let updatedPlayer = { ...player, ...updates };

  if (player?.id) {
    try {
      const { data, error } = await supabase
        .from('players')
        .update(updates)
        .eq('id', player.id)
        .select('*')
        .maybeSingle();

      if (!error && data) {
        updatedPlayer = { ...data, level: afterState.level };
      }
    } catch (_) {}
  }

  return {
    player: updatedPlayer,
    state: afterState,
    levelsGained,
    levelBonuses: {
      honey: bonusHoney,
      pollen: bonusPollen,
      perga: bonusPerga,
      glory: bonusGlory
    }
  };
}
