// 대시보드 '목장 재생산' 블록입니다. (Full 전용)
// 요약 카드 3개 · 돌봄이 필요한 목장 · 계보 트리
// 사람 실명은 넣지 않습니다. 목장 이름과 집계 숫자만 표시합니다.

import { StyleSheet, Text, View } from 'react-native';

export type HouseChurchSummaryRow = {
  id: string;
  name: string;
  parentHouseChurchId: string | null;
  memberCount: number;
  childCount: number;
  meetings90d: number;
  avgAttendance90d: number | null;
};

export type LineageDepthRow = {
  id: string;
  name: string;
  parentHouseChurchId: string | null;
  depth: number;
};

type Props = {
  title: string;
  totalLabel: string;
  branchedLabel: string;
  maxDepthLabel: string;
  careTitle: string;
  careEmpty: string;
  careBadge: string;
  membersLabel: string;
  avgAttendanceLabel: string;
  childrenLabel: string;
  meetingsLabel: string;
  lineageTitle: string;
  lineageEmpty: string;
  summary: HouseChurchSummaryRow[];
  lineage: LineageDepthRow[];
};

const CARE_MEETINGS_THRESHOLD = 3;

function toTreeOrder(rows: LineageDepthRow[]): LineageDepthRow[] {
  const ids = new Set(rows.map((row) => row.id));
  const byParent = new Map<string | null, LineageDepthRow[]>();

  for (const row of rows) {
    const parentId =
      row.parentHouseChurchId && ids.has(row.parentHouseChurchId)
        ? row.parentHouseChurchId
        : null;
    const siblings = byParent.get(parentId) ?? [];
    siblings.push(row);
    byParent.set(parentId, siblings);
  }

  for (const siblings of byParent.values()) {
    siblings.sort((a, b) => a.name.localeCompare(b.name));
  }

  const ordered: LineageDepthRow[] = [];

  function walk(parentId: string | null, depth: number) {
    const children = byParent.get(parentId) ?? [];
    for (const child of children) {
      ordered.push({ ...child, depth });
      walk(child.id, depth + 1);
    }
  }

  walk(null, 1);
  return ordered;
}

function formatNumber(value: number | null): string {
  if (value == null || Number.isNaN(value)) {
    return '—';
  }
  return String(value);
}

export function HouseChurchReproductionSection({
  title,
  totalLabel,
  branchedLabel,
  maxDepthLabel,
  careTitle,
  careEmpty,
  careBadge,
  membersLabel,
  avgAttendanceLabel,
  childrenLabel,
  meetingsLabel,
  lineageTitle,
  lineageEmpty,
  summary,
  lineage,
}: Props) {
  const total = summary.length;
  const branched = summary.filter((row) => row.parentHouseChurchId != null).length;
  const treeSource =
    lineage.length > 0
      ? lineage
      : summary.map((row) => ({
          id: row.id,
          name: row.name,
          parentHouseChurchId: row.parentHouseChurchId,
          depth: 1,
        }));
  const careRows = summary
    .filter((row) => row.meetings90d < CARE_MEETINGS_THRESHOLD)
    .sort((a, b) => a.meetings90d - b.meetings90d || a.name.localeCompare(b.name));
  const treeRows = toTreeOrder(treeSource);
  const maxDepth = treeRows.reduce((max, row) => Math.max(max, row.depth), 0);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>

      <View style={styles.statRow}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{total}</Text>
          <Text style={styles.statLabel}>{totalLabel}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{branched}</Text>
          <Text style={styles.statLabel}>{branchedLabel}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{maxDepth}</Text>
          <Text style={styles.statLabel}>{maxDepthLabel}</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>{careTitle}</Text>
      {careRows.length === 0 ? (
        <Text style={styles.emptyText}>{careEmpty}</Text>
      ) : (
        careRows.map((row, index) => (
          <View key={row.id} style={[styles.careRow, index === 0 ? styles.careRowFirst : null]}>
            <View style={styles.careHeader}>
              <Text style={styles.churchName} numberOfLines={2}>
                {row.name}
              </Text>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{careBadge}</Text>
              </View>
            </View>
            <Text style={styles.careMeta}>
              {membersLabel} {row.memberCount}
              {' · '}
              {avgAttendanceLabel} {formatNumber(row.avgAttendance90d)}
              {' · '}
              {childrenLabel} {row.childCount}
              {' · '}
              {meetingsLabel} {row.meetings90d}
            </Text>
          </View>
        ))
      )}

      <Text style={[styles.sectionTitle, styles.lineageTitle]}>{lineageTitle}</Text>
      {treeRows.length === 0 ? (
        <Text style={styles.emptyText}>{lineageEmpty}</Text>
      ) : (
        treeRows.map((row) => (
          <View
            key={row.id}
            style={[styles.treeRow, { paddingLeft: 4 + (Math.max(row.depth, 1) - 1) * 16 }]}
          >
            <Text style={styles.treeMark}>{row.depth > 1 ? '↳' : '•'}</Text>
            <Text style={styles.treeName} numberOfLines={2}>
              {row.name}
            </Text>
          </View>
        ))
      )}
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
  badgeBg: '#fef3c7',
  badgeText: '#92400e',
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
    marginBottom: 18,
  },
  statCard: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '30%',
    minWidth: 96,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  statValue: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.8,
    lineHeight: 32,
  },
  statLabel: {
    marginTop: 6,
    color: colors.gold,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 10,
  },
  lineageTitle: {
    marginTop: 16,
  },
  emptyText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '600',
  },
  careRow: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingVertical: 12,
  },
  careRowFirst: {
    borderTopWidth: 0,
    paddingTop: 0,
  },
  careHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  churchName: {
    flex: 1,
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  badge: {
    backgroundColor: colors.badgeBg,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    color: colors.badgeText,
    fontSize: 11,
    fontWeight: '800',
  },
  careMeta: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  treeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingVertical: 6,
  },
  treeMark: {
    color: colors.gold,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 1,
  },
  treeName: {
    flex: 1,
    color: colors.ink,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
  },
});
