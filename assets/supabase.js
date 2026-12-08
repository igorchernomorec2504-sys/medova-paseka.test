import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://xoygvutlolefobupkkav.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_wcqZVZ2-t94wMx0BOGEzVg_ET7KLmiM';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

// Получить профиль текущего игрока
export async function getCurrentPlayer() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return null;

  const { data, error } = await supabase
    .from('players')
    .select('*')
    .eq('id', user.id)
    .single();

  if (error) {
    console.error('Ошибка загрузки профиля:', error.message);
    return null;
  }
  return data;
}

// Обновить статус онлайн/оффлайн
export async function setOnlineStatus(isOnline) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from('players')
    .update({
      is_online: isOnline,
      last_seen: new Date().toISOString()
    })
    .eq('id', user.id);
}
