// 전도 기록에 붙이는 현장 사진 선택·업로드 도우미입니다.
// 사진은 지도가 아니라 기록 상세에만 보여 줍니다.

import * as ImagePicker from 'expo-image-picker';

import { supabase } from '@/lib/supabase';

export const ENCOUNTER_PHOTO_BUCKET = 'encounter-photos';

export type EncounterPhotoSource = 'camera' | 'library';

export function isLocalPhotoUri(uri: string | null | undefined): boolean {
  if (!uri) {
    return false;
  }

  return /^(file:|blob:|data:|content:|ph:)/i.test(uri);
}

export function encounterPhotoStoragePath(userId: string, encounterId: string): string {
  return `${userId}/${encounterId}.jpg`;
}

export function isMissingColumnError(error: { message?: string } | null | undefined, column: string): boolean {
  const message = error?.message?.toLowerCase() ?? '';
  return (
    message.includes(column.toLowerCase()) &&
    (message.includes('does not exist') ||
      message.includes('schema cache') ||
      message.includes('could not find'))
  );
}

export async function pickEncounterPhoto(source: EncounterPhotoSource): Promise<string | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new Error('camera_permission');
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,
    });

    if (result.canceled || !result.assets[0]?.uri) {
      return null;
    }

    return result.assets[0].uri;
  }

  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('library_permission');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [4, 3],
    quality: 0.7,
  });

  if (result.canceled || !result.assets[0]?.uri) {
    return null;
  }

  return result.assets[0].uri;
}

async function uriToUploadBody(localUri: string): Promise<ArrayBuffer> {
  const response = await fetch(localUri);
  if (!response.ok) {
    throw new Error('사진을 읽지 못했습니다.');
  }

  return response.arrayBuffer();
}

export async function getEncounterPhotoDisplayUrl(photoPath: string | null | undefined): Promise<string | null> {
  if (!photoPath) {
    return null;
  }

  if (/^https?:\/\//i.test(photoPath) || isLocalPhotoUri(photoPath)) {
    return photoPath;
  }

  const { data, error } = await supabase.storage
    .from(ENCOUNTER_PHOTO_BUCKET)
    .createSignedUrl(photoPath, 60 * 60 * 24);

  if (error || !data?.signedUrl) {
    return null;
  }

  return data.signedUrl;
}

export async function deleteEncounterPhotoFile(photoPath: string | null | undefined): Promise<void> {
  if (!photoPath || isLocalPhotoUri(photoPath) || /^https?:\/\//i.test(photoPath)) {
    return;
  }

  await supabase.storage.from(ENCOUNTER_PHOTO_BUCKET).remove([photoPath]);
}

export async function saveEncounterPhoto(params: {
  userId: string;
  encounterId: string;
  localUri: string | null;
  previousPath?: string | null;
}): Promise<{ photoPath: string | null; warning: string | null }> {
  const { userId, encounterId, localUri, previousPath = null } = params;

  if (!localUri) {
    if (previousPath) {
      await deleteEncounterPhotoFile(previousPath);
      const { error } = await supabase.from('encounters').update({ photo_url: null }).eq('id', encounterId);
      if (error && !isMissingColumnError(error, 'photo_url')) {
        return { photoPath: previousPath, warning: 'photo_save_failed' };
      }
    }

    return { photoPath: null, warning: null };
  }

  if (!isLocalPhotoUri(localUri)) {
    return { photoPath: previousPath ?? localUri, warning: null };
  }

  const storagePath = encounterPhotoStoragePath(userId, encounterId);
  const body = await uriToUploadBody(localUri);
  const { error: uploadError } = await supabase.storage.from(ENCOUNTER_PHOTO_BUCKET).upload(storagePath, body, {
    contentType: 'image/jpeg',
    upsert: true,
  });

  if (uploadError) {
    return { photoPath: previousPath, warning: 'photo_save_failed' };
  }

  const { error: updateError } = await supabase
    .from('encounters')
    .update({ photo_url: storagePath })
    .eq('id', encounterId);

  if (updateError) {
    if (isMissingColumnError(updateError, 'photo_url')) {
      return { photoPath: storagePath, warning: 'photo_column_missing' };
    }

    return { photoPath: storagePath, warning: 'photo_save_failed' };
  }

  return { photoPath: storagePath, warning: null };
}
