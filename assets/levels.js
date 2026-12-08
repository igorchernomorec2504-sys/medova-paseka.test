import { supabase } from './supabase.js';
import { getLang } from './ui.js';

export const LEVEL_THRESHOLDS = [
  0, 100, 250, 500, 850, 1300, 1900, 2700, 3700, 5000
];

const TITLES = {
  ru: [
    'Личинка',
    'Рабочая пчела',
    'Разведчик',
    'Страж улья',
    'Воин роя',
    'Королевский страж',
    'Мастер нектара',
    'Хранитель сот',
    'Вожак роя',
    'Легенда улья'
  ],
  ua: [
    'Личинка',
    'Робоча бджола',
    'Розвідник',
    'Вартовий вулика',
    'Воїн рою',
    'Королівський вартовий',
    'Майстер нектару',
    'Охоронець стільників',
    'Ватажок рою',
    'Легенда вулика'
  ]
};

export function getXpThresholdForLevel(level) {
  const safeLevel = Math.max(1, Number(level) || 1);
  if (safeLevel <= LEVEL_THRESHOLDS.length) {
    return LEVEL_THRESHOLDS[safeLevel - 1];
  }
  const lastKnownThreshold = LEVEL_THRESHOLDS[LEVEL_THRESHOLDS.length - 1];
  const extraLevels = safeLevel - LEVEL_THRESHOLDS.length;
  return lastKnownThreshold + extraLevels * 1500;
}

export function getTitleForLevel(level, lang = getLang()) {
  const dict = TITLES[lang === 'ua' ? 'ua' : 'ru'] || TITLES.ru;
  const idx = Math.max(0, Math.min(dict.length - 1, (Number(level) || 1) - 1));
  return dict[idx];
}

export function calculateLevelState(expValue, lang = getLang()) {
  const exp = Math.max(0, Number(expValue) || 0);
  let level = 1;

  while (exp >= getXpThresholdForLevel(level + 1)) {
    level += 1;
  }

  const currentFloor = getXpThresholdForLevel(level);
  const nextFloor = getXpThresholdForLevel(level + 1);
  const span = Math.max(1, nextFloor - currentFloor);
  const intoLevel = Math.max(0, exp - currentFloor);
  const pct = Math.max(0, Math.min(100, Math.round((intoLevel / span) * 100)));
  const toNext = Math.max(0, nextFloor - exp);

  return {
    level,
    title: getTitleForLevel(level, lang),
    exp,
    currentFloor,
    nextFloor,
    intoLevel,
    span,
    toNext,
    pct
  };
}

export function applyLevelUpBonuses(player, levelsGained) {
  const gained = Math.max(0, Number(levelsGained) || 0);
  const currentHpMax = Number(player.hp_max) || 50;
  const newHpMax = currentHpMax + gained * 10;

  return {
    strength: (Number(player.strength) || 5) + gained,
    power: (Number(player.power) || 5) + gained,
    speed: (Number(player.speed) || 5) + gained,
    hp_max: newHpMax,
    hp_current: gained > 0 ? newHpMax : Math.min(newHpMax, Number(player.hp_current) || newHpMax)
  };
}

// Начисление XP с автоматическим повышением уровня и записью в Supabase
export async function awardPlayerExp(player, xpGain) {
  const gain = Math.max(0, Number(xpGain) || 0);
  if (!player || gain === 0) {
    return { player, levelsGained: 0, state: calculateLevelState(player?.exp || 0) };
  }

  const oldLevel = Math.max(1, Number(player.level) || 1);
  const newExp = (Number(player.exp) || 0) + gain;
  const state = calculateLevelState(newExp);
  const levelsGained = Math.max(0, state.level - oldLevel);
  const statUpdates = applyLevelUpBonuses(player, levelsGained);

  const payload = {
    exp: newExp,
    level: state.level,
    ...statUpdates
  };

  const { data, error } = await supabase
    .from('players')
    .update(payload)
    .eq('id', player.id)
    .select('*')
    .single();

  if (error) {
    console.error('Ошибка обновления уровня и XP:', error.message);
    return {
      player: { ...player, ...payload },
      levelsGained,
      state,
      error
    };
  }

  return {
    player: data,
    levelsGained,
    state: calculateLevelState(data.exp)
  };
}
