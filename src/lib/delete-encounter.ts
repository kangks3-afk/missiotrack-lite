// src/lib/delete-encounter.ts
// 본인 전도 기록을 DB에서 완전히 지웁니다. 사진 파일이 있으면 함께 제거합니다.

import { deleteEncounterPhotoFile, isMissingColumnError } from '@/lib/encounter-photo';
import { supabase } from '@/lib/supabase';

/** encounters 행을 삭제하고, 연결된 사진이 있으면 Storage에서도 지웁니다. */
export async function deleteEncounterRecord(encounterId: string) {
  let photoPath: string | null = null;
  const photoQuery = await supabase
    .from('encounters')
    .select('photo_url')
    .eq('id', encounterId)
    .maybeSingle();

  if (!photoQuery.error && photoQuery.data?.photo_url) {
    photoPath = String(photoQuery.data.photo_url);
  } else if (photoQuery.error && !isMissingColumnError(photoQuery.error, 'photo_url')) {
    console.warn('[delete-encounter] photo_url lookup failed', photoQuery.error.message);
  }

  const { error } = await supabase.from('encounters').delete().eq('id', encounterId);
  if (error) {
    throw error;
  }

  await deleteEncounterPhotoFile(photoPath);
}
