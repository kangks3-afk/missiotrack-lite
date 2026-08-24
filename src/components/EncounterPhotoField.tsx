// 전도 기록에 만난 사람과 함께 찍은 사진을 넣는 자리입니다.
// 사진은 선택 사항이며, 지도가 아니라 이 기록에만 붙습니다.

import { Image } from 'expo-image';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { useLanguage } from '@/contexts/LanguageContext';
import { pickEncounterPhoto, type EncounterPhotoSource } from '@/lib/encounter-photo';

type EncounterPhotoFieldProps = {
  uri: string | null;
  onChangeUri: (uri: string | null) => void;
  disabled?: boolean;
};

export function EncounterPhotoField({ uri, onChangeUri, disabled = false }: EncounterPhotoFieldProps) {
  const { t } = useLanguage();

  async function handlePick(source: EncounterPhotoSource) {
    if (disabled) {
      return;
    }

    try {
      const nextUri = await pickEncounterPhoto(source);
      if (nextUri) {
        onChangeUri(nextUri);
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'camera_permission') {
        Alert.alert(t('gospel.photo_permission_title'), t('gospel.photo_permission_camera'));
        return;
      }
      if (code === 'library_permission') {
        Alert.alert(t('gospel.photo_permission_title'), t('gospel.photo_permission_library'));
        return;
      }

      Alert.alert(t('gospel.photo_error_title'), t('gospel.photo_error_body'));
    }
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{t('gospel.photo_section')}</Text>
      <Text style={styles.help}>{t('gospel.photo_help')}</Text>

      {uri ? (
        <View style={styles.previewFrame}>
          <Image source={{ uri }} style={styles.preview} contentFit="cover" />
        </View>
      ) : (
        <View style={styles.emptySlot}>
          <Text style={styles.emptyIcon}>📷</Text>
          <Text style={styles.emptyTitle}>{t('gospel.photo_empty')}</Text>
          <Text style={styles.emptyHint}>{t('gospel.photo_optional')}</Text>
        </View>
      )}

      <View style={styles.actions}>
        <Pressable
          disabled={disabled}
          onPress={() => void handlePick('camera')}
          style={[styles.actionButton, disabled ? styles.disabled : null]}
        >
          <Text style={styles.actionText}>{t('gospel.photo_take')}</Text>
        </Pressable>
        <Pressable
          disabled={disabled}
          onPress={() => void handlePick('library')}
          style={[styles.actionButton, disabled ? styles.disabled : null]}
        >
          <Text style={styles.actionText}>{t('gospel.photo_library')}</Text>
        </Pressable>
      </View>

      {uri ? (
        <Pressable
          disabled={disabled}
          onPress={() => onChangeUri(null)}
          style={[styles.removeButton, disabled ? styles.disabled : null]}
        >
          <Text style={styles.removeText}>{t('gospel.photo_remove')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const colors = {
  ink: '#1a1f2e',
  muted: '#8a90a0',
  line: 'rgba(26,31,46,0.08)',
  paper: '#fbfaf7',
  white: '#ffffff',
};

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 4,
  },
  label: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  help: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  emptySlot: {
    minHeight: 168,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(26,31,46,0.22)',
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  emptyIcon: {
    fontSize: 28,
    marginBottom: 8,
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
  },
  emptyHint: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 18,
  },
  previewFrame: {
    height: 188,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
  },
  preview: {
    width: '100%',
    height: '100%',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  actionButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '900',
  },
  removeButton: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  removeText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.45,
  },
});
