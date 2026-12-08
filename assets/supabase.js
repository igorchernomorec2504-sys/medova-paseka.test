import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://xoygvutlolefobupkkav.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_wcqZVZ2-t94wMx0BOGEzVg_ET7KLmiM';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const SESSION_PLAYER_ID_KEY = 'bp_player_id';

export function setSessionPlayerId(id) {
  if (id === null || id === undefined) {
    localStorage.removeItem(SESSION_PLAYER_ID_KEY);
  } else {
    localStorage.setItem(SESSION_PLAYER_ID_KEY, String(id));
  }
}

export function getSessionPlayerId() {
  const raw = localStorage.getItem(SESSION_PLAYER_ID_KEY);
  return raw ? raw : null;
}

// Получить профиль текущего игрока
export async function getCurrentPlayer() {
  const playerId = getSessionPlayerId();
  if (!playerId) return null;

  const { data, error } = await supabase
    .from('players')
    .select('*')
    .eq('id', playerId)
    .maybeSingle();

  if (error) {
    console.error('Ошибка загрузки профиля:', error.message);
    return null;
  }
  return data;
}

// Обновить статус онлайн/оффлайн
export async function setOnlineStatus(isOnline) {
  const playerId = getSessionPlayerId();
  if (!playerId) return;

  await supabase
    .from('players')
    .update({
      is_online: Boolean(isOnline),
      last_seen: new Date().toISOString()
    })
    .eq('id', playerId);
}
