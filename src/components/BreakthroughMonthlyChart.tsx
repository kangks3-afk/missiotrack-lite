// src/components/BreakthroughMonthlyChart.tsx
// 네이티브(Expo Go): recharts는 DOM 전용이라 react-native-chart-kit BarChart로 동일 데이터를 그립니다.
// 웹 빌드는 BreakthroughMonthlyChart.web.tsx(recharts)가 사용됩니다.

import { Dimensions } from 'react-native';
import { BarChart } from 'react-native-chart-kit';

export type BreakthroughMonthPoint = {
  monthKey: string;
  label: string;
  count: number;
};

type Props = {
  data: BreakthroughMonthPoint[];
  seriesName: string;
  height?: number;
  /** 부모 onLayout으로 잰 너비 (없으면 화면 너비 기준) */
  width?: number;
};

export function BreakthroughMonthlyChart({
  data,
  seriesName: _seriesName,
  height = 200,
  width,
}: Props) {
  const chartWidth = Math.max(width ?? Dimensions.get('window').width - 54, 260);
  // chart-kit은 빈 배열이면 깨지므로 최소 한 점은 넣습니다.
  const values = data.length > 0 ? data.map((row) => Math.max(0, row.count)) : [0];
  const labels =
    data.length > 0
      ? data.map((row) => {
          // 좁은 화면: '2026-07' → '07'
          const parts = row.label.split('-');
          return parts.length === 2 ? parts[1] : row.label;
        })
      : ['-'];

  return (
    <BarChart
      data={{
        labels,
        datasets: [{ data: values }],
      }}
      width={chartWidth}
      height={height}
      fromZero
      showValuesOnTopOfBars
      chartConfig={{
        backgroundGradientFrom: '#ffffff',
        backgroundGradientTo: '#ffffff',
        decimalPlaces: 0,
        color: (opacity = 1) => `rgba(212, 168, 67, ${opacity})`,
        labelColor: (opacity = 1) => `rgba(107, 113, 128, ${opacity})`,
        propsForBackgroundLines: {
          stroke: 'rgba(26,31,46,0.08)',
        },
        propsForLabels: {
          fontSize: 10,
          fontWeight: '700',
        },
      }}
      style={{ borderRadius: 12, marginLeft: -8 }}
      yAxisLabel=""
      yAxisSuffix=""
    />
  );
}
