// src/components/BreakthroughTrendSection.tsx
// 대시보드 '개척 추이' 블록입니다.
// - 위: Songkhla 보고서 스타일 누적 카드 2개 (개척된 군 / 개척된 도)
// - 아래: 최근 6개월 월별 막대 그래프 (웹=recharts, 네이티브=chart-kit)

import { useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { BreakthroughMonthlyChart } from '@/components/BreakthroughMonthlyChart';
import type { BreakthroughMonthPoint } from '@/components/BreakthroughMonthlyChart';

type Props = {
  title: string;
  amphoeLabel: string;
  provinceLabel: string;
  /** 개척된 군 수 */
  reachedAmphoes: number;
  /** GeoJSON 전체 군 수 */
  totalAmphoes: number;
  /** 개척된 도 수 (distinct pro_code) */
  reachedProvinces: number;
  /** GeoJSON 전체 도 수 */
  totalProvinces: number;
  monthly: BreakthroughMonthPoint[];
  chartSeriesName: string;
};

/**
 * "9 / 16" 큰 숫자 + 작은 단위 라벨 (Songkhla Amphoes Reached 스타일)
 */
function ReachStatCard({
  reached,
  total,
  label,
}: {
  reached: number;
  total: number;
  label: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={styles.statNumberRow}>
        <Text style={styles.statReached} numberOfLines={1}>
          {reached}
        </Text>
        <Text style={styles.statDivider}> / </Text>
        <Text style={styles.statTotal} numberOfLines={1}>
          {total}
        </Text>
      </View>
      <Text style={styles.statLabel} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

export function BreakthroughTrendSection({
  title,
  amphoeLabel,
  provinceLabel,
  reachedAmphoes,
  totalAmphoes,
  reachedProvinces,
  totalProvinces,
  monthly,
  chartSeriesName,
}: Props) {
  // 좁은 휴대폰에서도 차트 너비가 부모에 맞게 잡히도록 onLayout 사용
  const [chartWidth, setChartWidth] = useState(0);

  function onChartAreaLayout(event: LayoutChangeEvent) {
    const next = Math.floor(event.nativeEvent.layout.width);
    if (next > 0 && next !== chartWidth) {
      setChartWidth(next);
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>

      {/* 누적 카운터 2열 — 화면이 아주 좁으면 세로로 쌓임 */}
      <View style={styles.statRow}>
        <ReachStatCard reached={reachedAmphoes} total={totalAmphoes} label={amphoeLabel} />
        <ReachStatCard
          reached={reachedProvinces}
          total={totalProvinces}
          label={provinceLabel}
        />
      </View>

      <Text style={styles.chartCaption}>{chartSeriesName}</Text>
      <View style={styles.chartBox} onLayout={onChartAreaLayout}>
        {chartWidth > 0 ? (
          <BreakthroughMonthlyChart
            data={monthly}
            seriesName={chartSeriesName}
            width={chartWidth}
            height={200}
          />
        ) : null}
      </View>
    </View>
  );
}

const colors = {
  paper: '#f4f1ea',
  white: '#ffffff',
  ink: '#1a1f2e',
  muted: '#6b7180',
  gold: '#d4a843',
  line: 'rgba(26,31,46,0.08)',
  shadow: '#000000',
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 15,
    shadowColor: colors.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  title: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 14,
  },
  statRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  statCard: {
    // 두 장이 나란히, 좁으면 100%로 줄바꿈
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '46%',
    minWidth: 140,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  statNumberRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    flexWrap: 'wrap',
  },
  /** Songkhla 스타일: 도달 숫자를 가장 크게 */
  statReached: {
    color: colors.ink,
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -1,
    lineHeight: 36,
  },
  statDivider: {
    color: colors.muted,
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 28,
    paddingBottom: 2,
  },
  /** 분모(전체)는 조금 작게 */
  statTotal: {
    color: colors.muted,
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28,
    paddingBottom: 2,
  },
  statLabel: {
    marginTop: 6,
    color: colors.gold,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  chartCaption: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  chartBox: {
    width: '100%',
    minHeight: 200,
    overflow: 'hidden',
  },
});
