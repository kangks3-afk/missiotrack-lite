// src/app/guide.tsx
// Missiotrack 현장 사용 가이드 화면입니다.
// 앱의 주요 기능을 어떤 순서로 쓰면 되는지 비개발자/현장 사용자도 바로 이해할 수 있게 안내합니다.

import { router, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type GuideStep = {
  number: string;
  title: string;
  description: string;
  actionLabel: string;
  route: Href;
  color: string;
};

const guideSteps: GuideStep[] = [
  {
    number: '1',
    title: '복음 전하기',
    description: '현지어 그림 전도지를 보여주며 복음을 제시하고, 마지막에 GPS와 함께 기록합니다.',
    actionLabel: '복음 전하기 열기',
    route: '/present-gospel',
    color: '#2f9e6e',
  },
  {
    number: '2',
    title: '빠른 기록',
    description: '이미 만난 사람을 나중에 빠르게 기록할 때 사용합니다. 언어, 반응, 단계, 메모를 바로 저장합니다.',
    actionLabel: '빠른 기록 열기',
    route: '/quick-record',
    color: '#3a7bd5',
  },
  {
    number: '3',
    title: '지도 확인',
    description: '저장된 기록을 지도 위에서 보고, 상세 화면에서 지도 앱으로 위치를 열 수 있습니다.',
    actionLabel: '지도 열기',
    route: '/map',
    color: '#d4a843',
  },
  {
    number: '4',
    title: '후속 방문 관리',
    description: '관심 또는 재방문으로 저장한 사람을 따로 모아 다시 만날 준비를 합니다.',
    actionLabel: '후속 관리 열기',
    route: '/follow-up',
    color: '#8a6fc4',
  },
  {
    number: '5',
    title: '리포트와 백업',
    description: '사역 리포트를 팀과 나누고, CSV 데이터 내보내기로 중요한 기록을 백업합니다.',
    actionLabel: '사역 리포트 열기',
    route: '/report',
    color: '#1a1f2e',
  },
];

const checklist = [
  '현장에 가기 전 인터넷 연결과 로그인을 확인하세요.',
  '복음 그림은 앱 안에 포함되어 있어 인터넷이 약해도 볼 수 있습니다.',
  '기록 저장 전 위치 권한을 허용하면 지도에 핀이 표시됩니다.',
  '관심자 메모에는 이름, 연락 방법, 기도 제목, 다음 약속을 적어두세요.',
  '사역 후에는 데이터 내보내기로 기록을 한 번 백업하세요.',
];

export default function GuideScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>← 홈</Text>
          </Pressable>
          <Text style={styles.eyebrow}>GUIDE</Text>
          <Text style={styles.title}>현장 사용 가이드</Text>
          <Text style={styles.description}>
            Missiotrack을 처음 쓰는 팀원도 복음 제시, 기록, 후속 관리, 리포트까지 한 흐름으로 사용할 수 있게 정리했습니다.
          </Text>
        </View>

        <View style={styles.heroCard}>
          <Text style={styles.heroTitle}>추천 사용 흐름</Text>
          <Text style={styles.heroText}>
            복음을 전한 뒤 바로 기록하고, 관심자와 재방문 대상은 후속 관리에서 다시 확인하세요.
          </Text>
        </View>

        <View style={styles.stepList}>
          {guideSteps.map((step) => (
            <View key={step.number} style={styles.stepCard}>
              <View style={[styles.stepNumber, { backgroundColor: step.color }]}>
                <Text style={styles.stepNumberText}>{step.number}</Text>
              </View>
              <View style={styles.stepBody}>
                <Text style={styles.stepTitle}>{step.title}</Text>
                <Text style={styles.stepDescription}>{step.description}</Text>
                <Pressable onPress={() => router.push(step.route)} style={styles.stepButton}>
                  <Text style={styles.stepButtonText}>{step.actionLabel}</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.checklistCard}>
          <Text style={styles.sectionTitle}>현장 체크리스트</Text>
          {checklist.map((item, index) => (
            <View key={item} style={styles.checkRow}>
              <View style={styles.checkDot}>
                <Text style={styles.checkDotText}>{index + 1}</Text>
              </View>
              <Text style={styles.checkText}>{item}</Text>
            </View>
          ))}
        </View>

        <View style={styles.tipCard}>
          <Text style={styles.tipTitle}>팁</Text>
          <Text style={styles.tipText}>
            후속 방문이 필요한 사람은 반응을 `관심` 또는 `재방문`으로 저장하세요. 그러면 후속 방문 관리 화면에 자동으로 모입니다.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const colors = {
  ink: '#1a1f2e',
  paper: '#f4f1ea',
  white: '#ffffff',
  gold: '#d4a843',
  green: '#2f9e6e',
  muted: '#6b7180',
  line: 'rgba(26,31,46,0.08)',
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  content: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 120,
  },
  header: {
    marginBottom: 18,
  },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: 38,
    justifyContent: 'center',
    marginBottom: 10,
  },
  backButtonText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
  },
  eyebrow: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.6,
    marginBottom: 7,
  },
  title: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.8,
  },
  description: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  heroCard: {
    borderRadius: 26,
    backgroundColor: colors.ink,
    padding: 22,
    marginBottom: 14,
  },
  heroTitle: {
    color: colors.white,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  heroText: {
    marginTop: 9,
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    lineHeight: 20,
  },
  stepList: {
    gap: 12,
  },
  stepCard: {
    flexDirection: 'row',
    gap: 14,
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
  },
  stepNumber: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '900',
  },
  stepBody: {
    flex: 1,
  },
  stepTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '900',
  },
  stepDescription: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  stepButton: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    backgroundColor: '#fbfaf7',
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 13,
    paddingVertical: 9,
    marginTop: 12,
  },
  stepButtonText: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: '900',
  },
  checklistCard: {
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginTop: 14,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 14,
  },
  checkRow: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  checkDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#fff8e6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDotText: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
  },
  checkText: {
    flex: 1,
    color: '#3c4254',
    fontSize: 13,
    lineHeight: 20,
  },
  tipCard: {
    borderRadius: 22,
    backgroundColor: '#eafaf2',
    borderWidth: 1,
    borderColor: 'rgba(47,158,110,0.16)',
    padding: 18,
    marginTop: 14,
  },
  tipTitle: {
    color: colors.green,
    fontSize: 16,
    fontWeight: '900',
  },
  tipText: {
    marginTop: 8,
    color: '#27624a',
    fontSize: 13,
    lineHeight: 20,
  },
});
