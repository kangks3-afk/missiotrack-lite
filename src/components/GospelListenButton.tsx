// src/components/GospelListenButton.tsx
// 현재 복음 스텝의 사전 생성 MP3를 재생/정지하는 버튼입니다.

import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useLanguage } from '@/contexts/LanguageContext';
import {
  GospelAudioClipId,
  getGospelAudioSource,
  hasGospelAudio,
} from '@/lib/gospel-audio';

type GospelListenButtonProps = {
  clipId: GospelAudioClipId | null;
  label?: string;
};

export function GospelListenButton({ clipId, label }: GospelListenButtonProps) {
  const { t } = useLanguage();

  if (!clipId) {
    return null;
  }

  if (!hasGospelAudio(clipId)) {
    return (
      <View style={styles.missingBox}>
        <Text style={styles.missingTitle}>{t('gospel.listen_missing_title')}</Text>
        <Text style={styles.missingBody}>
          {clipId}.mp3 — {t('gospel.listen_missing_body')}
        </Text>
      </View>
    );
  }

  const source = getGospelAudioSource(clipId);
  if (source == null) {
    return null;
  }

  return (
    <GospelListenButtonReady
      clipId={clipId}
      label={label ?? `${t('gospel.listen_prefix')}`}
      stopLabel={t('gospel.listen_stop')}
      source={source}
    />
  );
}

function GospelListenButtonReady({
  clipId,
  label,
  stopLabel,
  source,
}: {
  clipId: GospelAudioClipId;
  label: string;
  stopLabel: string;
  source: number;
}) {
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    try {
      player.replace(source);
      player.seekTo(0);
    } catch {
      // replace 실패 시 다음 play에서 복구
    }

    return () => {
      try {
        player.pause();
      } catch {
        // unmount 중 무시
      }
    };
  }, [clipId, player, source]);

  const isPlaying = status.playing;

  async function handlePress() {
    if (isPlaying) {
      player.pause();
      return;
    }

    if (status.currentTime > 0 && status.currentTime >= status.duration - 0.25) {
      await player.seekTo(0);
    }

    player.play();
  }

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.button,
        pressed ? styles.pressed : null,
        isPlaying ? styles.buttonPlaying : null,
      ]}
    >
      <Text style={[styles.buttonIcon, isPlaying ? styles.buttonTextPlaying : null]}>
        {isPlaying ? '■' : '▶'}
      </Text>
      <View style={styles.buttonTextBox}>
        <Text style={[styles.buttonTitle, isPlaying ? styles.buttonTextPlaying : null]}>
          {isPlaying ? stopLabel : label}
        </Text>
        <Text style={[styles.buttonSub, isPlaying ? styles.buttonTextPlaying : null]} numberOfLines={1}>
          {clipId}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(26,31,46,0.1)',
    backgroundColor: '#ffffff',
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  buttonPlaying: {
    backgroundColor: '#1a1f2e',
    borderColor: '#1a1f2e',
  },
  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
  buttonIcon: {
    width: 28,
    textAlign: 'center',
    fontSize: 16,
    color: '#1a1f2e',
    fontWeight: '800',
  },
  buttonTextBox: {
    flex: 1,
    minWidth: 0,
  },
  buttonTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1a1f2e',
  },
  buttonSub: {
    marginTop: 2,
    fontSize: 11,
    color: '#6b7180',
  },
  buttonTextPlaying: {
    color: '#ffffff',
  },
  missingBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(26,31,46,0.08)',
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
  },
  missingTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#6b7180',
  },
  missingBody: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 18,
    color: '#8a90a0',
  },
});
