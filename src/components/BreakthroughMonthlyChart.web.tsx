// src/components/BreakthroughMonthlyChart.web.tsx
// 웹: recharts BarChart로 월별 개척 건수를 그립니다.

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export type BreakthroughMonthPoint = {
  monthKey: string;
  label: string;
  count: number;
};

type Props = {
  data: BreakthroughMonthPoint[];
  /** 막대에 쓸 시리즈 이름 (툴팁) */
  seriesName: string;
  height?: number;
};

export function BreakthroughMonthlyChart({ data, seriesName, height = 200 }: Props) {
  return (
    <div style={{ width: '100%', height, minWidth: 0 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(26,31,46,0.08)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: '#6b7180', fontSize: 11, fontWeight: 700 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: '#6b7180', fontSize: 11, fontWeight: 700 }}
            axisLine={false}
            tickLine={false}
            width={28}
          />
          <Tooltip
            cursor={{ fill: 'rgba(212,168,67,0.12)' }}
            contentStyle={{
              borderRadius: 12,
              border: '1px solid rgba(26,31,46,0.08)',
              fontWeight: 700,
            }}
          />
          <Bar dataKey="count" name={seriesName} fill="#d4a843" radius={[6, 6, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
