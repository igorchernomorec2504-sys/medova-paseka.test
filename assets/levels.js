import { supabase } from './supabase.js';

export const LEVEL_TABLE = [
  { level: 1, exp: 0, silver: 0, gold: 0, glory: 0 },
  { level: 2, exp: 5, silver: 501, gold: 3, glory: 4 },
  { level: 3, exp: 15, silver: 510, gold: 6, glory: 8 },
  { level: 4, exp: 30, silver: 538, gold: 9, glory: 12 },
  { level: 5, exp: 50, silver: 597, gold: 12, glory: 16 },
  { level: 6, exp: 80, silver: 703, gold: 15, glory: 20 },
  { level: 7, exp: 120, silver: 870, gold: 18, glory: 24 },
  { level: 8, exp: 170, silver: 1115, gold: 21, glory: 28 },
  { level: 9, exp: 230, silver: 1455, gold: 24, glory: 32 },
  { level: 10, exp: 300, silver: 1909, gold: 27, glory: 36 },
  { level: 11, exp: 385, silver: 2495, gold: 30, glory: 40 },
  { level: 12, exp: 486, silver: 3233, gold: 33, glory: 44 },
  { level: 13, exp: 600, silver: 4142, gold: 36, glory: 48 },
  { level: 14, exp: 730, silver: 5243, gold: 39, glory: 52 },
  { level: 15, exp: 875, silver: 6557, gold: 42, glory: 56 },
  { level: 16, exp: 1040, silver: 8105, gold: 45, glory: 60 },
  { level: 17, exp: 1225, silver: 9910, gold: 48, glory: 64 },
  { level: 18, exp: 1430, silver: 11994, gold: 51, glory: 68 },
  { level: 19, exp: 1655, silver: 14380, gold: 54, glory: 72 },
  { level: 20, exp: 1900, silver: 17092, gold: 57, glory: 76 },
  { level: 21, exp: 2170, silver: 20152, gold: 60, glory: 80 },
  { level: 22, exp: 2465, silver: 23585, gold: 63, glory: 84 },
  { level: 23, exp: 2785, silver: 27415, gold: 66, glory: 88 },
  { level: 24, exp: 3130, silver: 31667, gold: 69, glory: 92 },
  { level: 25, exp: 3500, silver: 36367, gold: 72, glory: 96 },
  { level: 26, exp: 3900, silver: 41539, gold: 75, glory: 100 },
  { level: 27, exp: 4330, silver: 47210, gold: 78, glory: 104 },
  { level: 28, exp: 4790, silver: 53405, gold: 81, glory: 108 },
  { level: 29, exp: 5280, silver: 60152, gold: 84, glory: 112 },
  { level: 30, exp: 5800, silver: 67475, gold: 87, glory: 116 },
  { level: 31, exp: 6355, silver: 75403, gold: 90, glory: 120 },
  { level: 32, exp: 6945, silver: 83963, gold: 93, glory: 124 },
  { level: 33, exp: 7570, silver: 93182, gold: 96, glory: 128 },
  { level: 34, exp: 8230, silver: 103088, gold: 99, glory: 132 },
  { level: 35, exp: 8925, silver: 113709, gold: 102, glory: 136 },
  { level: 36, exp: 9820, silver: 125073, gold: 105, glory: 140 },
  { level: 37, exp: 10915, silver: 137209, gold: 108, glory: 144 },
  { level: 38, exp: 12210, silver: 150146, gold: 111, glory: 148 },
  { level: 39, exp: 13705, silver: 163913, gold: 114, glory: 152 },
  { level: 40, exp: 15400, silver: 178538, gold: 117, glory: 156 },
  { level: 41, exp: 18595, silver: 194052, gold: 120, glory: 160 },
  { level: 42, exp: 23290, silver: 210484, gold: 123, glory: 164 }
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
    { minLevel: 41, title: 'Владыка улья' }
  ],
  ua: [
    { minLevel: 1, title: 'Личинка' },
    { minLevel: 5, title: 'Збирач пилку' },
    { minLevel: 10, title: 'Будівельник стільників' },
    { minLevel: 16, title: 'Вартовий вулика' },
    { minLevel: 23, title: 'Воїн рою' },
    { minLevel: 30, title: 'Майстер нектару' },
    { minLevel: 36, title: 'Командир пасіки' },
    { minLevel: 41, title: 'Володар вулика' }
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
  const stepExp = 4700 * extraSteps;
  return {
    level: safeLvl,
    exp: last.exp + stepExp,
    silver: last.silver + 16500 * extraSteps,
    gold: last.gold + 3 * extraSteps,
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
    const nextLvl = currentEntry.level + 1;
    nextEntry = getLevelEntry(nextLvl);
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
      silver: currentEntry.silver,
      gold: currentEntry.gold,
      glory: currentEntry.glory
    }
  };
}

export async function awardPlayerExp(player, gainedExp) {
  const addExp = Math.max(0, Number(gainedExp) || 0);
  const beforeState = calculateLevelState(player?.exp ?? 0);
  const nextExp = (Number(player?.exp) || 0) + addExp;
  const afterState = calculateLevelState(nextExp);

  let updatedPlayer = player;
  if (player?.id) {
    const { data, error } = await supabase
      .from('players')
      .update({ exp: nextExp })
      .eq('id', player.id)
      .select('*')
      .single();

    if (!error && data) {
      updatedPlayer = data;
    } else {
      updatedPlayer = { ...player, exp: nextExp };
    }
  }

  const levelsGained = Math.max(0, afterState.level - beforeState.level);

  return {
    player: updatedPlayer,
    state: afterState,
    levelsGained
  };
}
