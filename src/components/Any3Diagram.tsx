// src/components/Any3Diagram.tsx
// Any3 복음 제시에 사용하는 SIN/WAY 누적 다이어그램입니다.
// 그림 파일을 쓰지 않고 react-native-svg 코드만으로 단계별 요소를 그립니다.
// any3Content.json의 각 step.diagram_state 배열을 그대로 diagramState prop으로 넘기면,
// 배열에 들어 있는 요소만 화면에 누적해서 표시됩니다.

import { useColorScheme, View, StyleSheet } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  Path,
  Polygon,
  Rect,
  Text as SvgText,
} from 'react-native-svg';

export type Any3DiagramElement =
  | 'sinLine'
  | 'groundLine'
  | 'godCrown'
  | 'person'
  | 'percent100'
  | 'wayColumn'
  | 'godEqualsBook'
  | 'attrSinless'
  | 'attrMiracles'
  | 'attrProphecy'
  | 'edenTree'
  | 'forbiddenFruit'
  | 'satan'
  | 'shameHide'
  | 'labelPain'
  | 'labelLabor'
  | 'labelDeath'
  | 'sinOnce'
  | 'goodWorksX'
  | 'saviorPromise'
  | 'firstSacrifice'
  | 'lambOfGod'
  | 'crucified'
  | 'resurrection'
  | 'ascension'
  | 'secondComing'
  | 'believeAccept';

type Any3DiagramProps = {
  diagramState: readonly string[];
  /**
   * true면 부모(flex:1) 높이를 채웁니다.
   * viewBox 비율은 유지하고 SVG가 contain처럼 커집니다.
   */
  fillContainer?: boolean;
};

const VIEWBOX_WIDTH = 360;
const VIEWBOX_HEIGHT = 260;

export function Any3Diagram({ diagramState, fillContainer = false }: Any3DiagramProps) {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const colors = getDiagramColors(isDark);
  const has = (element: Any3DiagramElement) => diagramState.includes(element);

  return (
    <View
      style={[
        styles.container,
        fillContainer ? styles.containerFill : null,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      {/* height 고정(260) 대신 100% — 부모 flex 영역이 커질수록 다이어그램도 커짐 */}
      <Svg
        width="100%"
        height={fillContainer ? '100%' : VIEWBOX_HEIGHT}
        viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <Defs />

        <Rect x="0" y="0" width={VIEWBOX_WIDTH} height={VIEWBOX_HEIGHT} rx="18" fill={colors.surface} />

        {/* 기본 구조: 위쪽 SIN 선과 아래쪽 땅 선입니다. */}
        {has('sinLine') ? (
          <G>
            <Line x1="28" y1="72" x2="332" y2="72" stroke={colors.ink} strokeWidth="4" strokeLinecap="round" />
            <SvgText x="180" y="58" fill={colors.danger} fontSize="20" fontWeight="900" textAnchor="middle">
              SIN
            </SvgText>
          </G>
        ) : null}

        {has('groundLine') ? (
          <Line x1="36" y1="210" x2="324" y2="210" stroke={colors.ink} strokeWidth="4" strokeLinecap="round" />
        ) : null}

        {/* 하나님과 사람: 위에는 왕관 쓴 원, 아래에는 막대사람을 둡니다. */}
        {has('godCrown') ? <GodCrown colors={colors} /> : null}
        {has('person') ? <Person colors={colors} /> : null}

        {/* 100% 용서와 WAY 기둥은 중앙 축에 크게 표시합니다. */}
        {has('percent100') ? (
          <G>
            <Circle cx="72" cy="106" r="24" fill={colors.successSoft} stroke={colors.success} strokeWidth="3" />
            <SvgText x="72" y="112" fill={colors.success} fontSize="16" fontWeight="900" textAnchor="middle">
              100%
            </SvgText>
          </G>
        ) : null}

        {has('wayColumn') ? (
          <G>
            <Rect x="154" y="42" width="52" height="178" rx="18" fill={colors.way} opacity="0.92" />
            <SvgText
              x="180"
              y="132"
              fill="#ffffff"
              fontSize="24"
              fontWeight="900"
              textAnchor="middle"
              rotation="-90"
              origin="180,132"
            >
              WAY
            </SvgText>
          </G>
        ) : null}

        {/* 예수님의 정체성과 속성: 말씀, 죄 없음, 기적, 예언을 작은 아이콘으로 표현합니다. */}
        {has('godEqualsBook') ? <GodEqualsBook colors={colors} /> : null}
        {has('attrSinless') ? <AttributeBadge x={238} y={92} label="SINLESS" icon="sun" colors={colors} /> : null}
        {has('attrMiracles') ? <AttributeBadge x={238} y={126} label="MIRACLE" icon="spark" colors={colors} /> : null}
        {has('attrProphecy') ? <AttributeBadge x={238} y={160} label="RISE" icon="arrow" colors={colors} /> : null}

        {/* 에덴과 타락: 나무, 금지된 열매, 사탄, 수치와 숨음을 간단한 도형으로 표시합니다. */}
        {has('edenTree') ? <EdenTree colors={colors} /> : null}
        {has('forbiddenFruit') ? <ForbiddenFruit colors={colors} /> : null}
        {has('satan') ? <Satan colors={colors} /> : null}
        {has('shameHide') ? (
          <G>
            <Circle
              cx="286"
              cy="202"
              r="24"
              fill="none"
              stroke={colors.muted}
              strokeWidth="2"
              strokeDasharray="5 5"
            />
            <SvgText x="286" y="207" fill={colors.muted} fontSize="10" fontWeight="900" textAnchor="middle">
              HIDE
            </SvgText>
          </G>
        ) : null}

        {/* 죄의 결과와 선행으로 갈 수 없음을 표시합니다. */}
        {has('labelPain') ? <SmallLabel x={34} y={232} label="Pain" colors={colors} /> : null}
        {has('labelLabor') ? <SmallLabel x={92} y={232} label="Labor" colors={colors} /> : null}
        {has('labelDeath') ? <SmallLabel x={158} y={232} label="Death" colors={colors} danger /> : null}
        {has('sinOnce') ? <NumberBadge x={112} y={92} label="1 sin" colors={colors} /> : null}
        {has('goodWorksX') ? <GoodWorksX colors={colors} /> : null}

        {/* 제사와 예수님의 사역: 약속, 첫 제물, 어린양, 십자가, 부활, 승천, 재림입니다. */}
        {has('saviorPromise') ? <SaviorPromise colors={colors} /> : null}
        {has('firstSacrifice') ? <Lamb x={66} y={158} label="1st sacrifice" colors={colors} /> : null}
        {has('lambOfGod') ? <Lamb x={252} y={58} label="Lamb of God" colors={colors} /> : null}
        {has('crucified') ? <Crucified colors={colors} /> : null}
        {has('resurrection') ? <Resurrection colors={colors} /> : null}
        {has('ascension') ? <Ascension colors={colors} /> : null}
        {has('secondComing') ? <SecondComing colors={colors} /> : null}

        {/* 결단: 믿고 영접하는 반응을 양방향 화살표로 표현합니다. */}
        {has('believeAccept') ? (
          <G>
            <Line x1="72" y1="182" x2="288" y2="182" stroke={colors.success} strokeWidth="4" strokeLinecap="round" />
            <Polygon points="288,182 276,175 276,189" fill={colors.success} />
            <Polygon points="72,182 84,175 84,189" fill={colors.success} />
            <SvgText x="180" y="174" fill={colors.success} fontSize="14" fontWeight="900" textAnchor="middle">
              BELIEVE / ACCEPT
            </SvgText>
          </G>
        ) : null}
      </Svg>
    </View>
  );
}

function GodCrown({ colors }: DiagramChildProps) {
  return (
    <G>
      <Polygon points="50,22 58,8 68,22 78,8 86,22" fill={colors.gold} />
      <Circle cx="68" cy="43" r="20" fill={colors.heavenSoft} stroke={colors.heaven} strokeWidth="3" />
      <SvgText x="68" y="49" fill={colors.ink} fontSize="12" fontWeight="900" textAnchor="middle">
        GOD
      </SvgText>
    </G>
  );
}

function Person({ colors }: DiagramChildProps) {
  return (
    <G>
      <Circle cx="180" cy="162" r="12" fill={colors.person} />
      <Line x1="180" y1="174" x2="180" y2="199" stroke={colors.person} strokeWidth="5" strokeLinecap="round" />
      <Line x1="160" y1="184" x2="200" y2="184" stroke={colors.person} strokeWidth="5" strokeLinecap="round" />
      <Line x1="180" y1="199" x2="164" y2="218" stroke={colors.person} strokeWidth="5" strokeLinecap="round" />
      <Line x1="180" y1="199" x2="196" y2="218" stroke={colors.person} strokeWidth="5" strokeLinecap="round" />
      <SvgText x="180" y="238" fill={colors.ink} fontSize="11" fontWeight="900" textAnchor="middle">
        PERSON
      </SvgText>
    </G>
  );
}

function GodEqualsBook({ colors }: DiagramChildProps) {
  return (
    <G>
      <SvgText x="104" y="34" fill={colors.ink} fontSize="16" fontWeight="900">
        GOD =
      </SvgText>
      <Rect x="158" y="16" width="34" height="28" rx="3" fill={colors.book} stroke={colors.ink} strokeWidth="2" />
      <Line x1="175" y1="18" x2="175" y2="43" stroke={colors.ink} strokeWidth="1.5" />
      <SvgText x="175" y="61" fill={colors.muted} fontSize="10" fontWeight="900" textAnchor="middle">
        WORD
      </SvgText>
    </G>
  );
}

function AttributeBadge({ x, y, label, icon, colors }: DiagramChildProps & AttributeBadgeProps) {
  return (
    <G>
      <Rect x={x} y={y - 18} width="86" height="26" rx="13" fill={colors.badge} stroke={colors.border} />
      {icon === 'sun' ? <Circle cx={x + 14} cy={y - 5} r="6" fill={colors.gold} /> : null}
      {icon === 'spark' ? <Polygon points={`${x + 14},${y - 13} ${x + 19},${y - 5} ${x + 14},${y + 3} ${x + 9},${y - 5}`} fill={colors.heaven} /> : null}
      {icon === 'arrow' ? (
        <G>
          <Line x1={x + 8} y1={y - 4} x2={x + 22} y2={y - 12} stroke={colors.success} strokeWidth="2" />
          <Polygon points={`${x + 22},${y - 12} ${x + 17},${y - 12} ${x + 20},${y - 7}`} fill={colors.success} />
        </G>
      ) : null}
      <SvgText x={x + 52} y={y - 1} fill={colors.ink} fontSize="9" fontWeight="900" textAnchor="middle">
        {label}
      </SvgText>
    </G>
  );
}

function EdenTree({ colors }: DiagramChildProps) {
  return (
    <G>
      <Rect x="292" y="126" width="9" height="42" rx="4" fill={colors.trunk} />
      <Circle cx="296" cy="112" r="22" fill={colors.successSoft} stroke={colors.success} strokeWidth="2" />
      <Circle cx="278" cy="124" r="7" fill={colors.person} />
      <Circle cx="316" cy="124" r="7" fill={colors.person} />
      <SvgText x="296" y="182" fill={colors.ink} fontSize="10" fontWeight="900" textAnchor="middle">
        EDEN
      </SvgText>
    </G>
  );
}

function ForbiddenFruit({ colors }: DiagramChildProps) {
  return (
    <G>
      <Circle cx="306" cy="108" r="7" fill={colors.danger} />
      <Line x1="298" y1="100" x2="314" y2="116" stroke="#ffffff" strokeWidth="2" />
      <Line x1="314" y1="100" x2="298" y2="116" stroke="#ffffff" strokeWidth="2" />
    </G>
  );
}

function Satan({ colors }: DiagramChildProps) {
  return (
    <G>
      <Polygon points="332,132 314,166 350,166" fill={colors.danger} />
      <SvgText x="332" y="157" fill="#ffffff" fontSize="12" fontWeight="900" textAnchor="middle">
        S
      </SvgText>
      <Line x1="324" y1="132" x2="306" y2="114" stroke={colors.danger} strokeWidth="3" strokeLinecap="round" />
      <Polygon points="306,114 317,117 309,125" fill={colors.danger} />
    </G>
  );
}

function SmallLabel({ x, y, label, colors, danger = false }: DiagramChildProps & SmallLabelProps) {
  return (
    <G>
      <Rect x={x} y={y - 17} width="50" height="24" rx="12" fill={danger ? colors.dangerSoft : colors.badge} />
      <SvgText x={x + 25} y={y - 1} fill={danger ? colors.danger : colors.ink} fontSize="10" fontWeight="900" textAnchor="middle">
        {label}
      </SvgText>
    </G>
  );
}

function NumberBadge({ x, y, label, colors }: DiagramChildProps & { x: number; y: number; label: string }) {
  return (
    <G>
      <Circle cx={x} cy={y} r="19" fill={colors.dangerSoft} stroke={colors.danger} strokeWidth="2" />
      <SvgText x={x} y={y + 4} fill={colors.danger} fontSize="10" fontWeight="900" textAnchor="middle">
        {label}
      </SvgText>
    </G>
  );
}

function GoodWorksX({ colors }: DiagramChildProps) {
  return (
    <G>
      <Line x1="100" y1="176" x2="140" y2="136" stroke={colors.danger} strokeWidth="5" strokeLinecap="round" />
      <Line x1="140" y1="176" x2="100" y2="136" stroke={colors.danger} strokeWidth="5" strokeLinecap="round" />
      <SvgText x="120" y="194" fill={colors.danger} fontSize="10" fontWeight="900" textAnchor="middle">
        GOOD WORKS
      </SvgText>
    </G>
  );
}

function SaviorPromise({ colors }: DiagramChildProps) {
  return (
    <G>
      <Circle cx="180" cy="96" r="22" fill={colors.heavenSoft} stroke={colors.heaven} strokeWidth="3" />
      <SvgText x="180" y="94" fill={colors.ink} fontSize="9" fontWeight="900" textAnchor="middle">
        SAVIOR
      </SvgText>
      <SvgText x="180" y="106" fill={colors.muted} fontSize="8" fontWeight="900" textAnchor="middle">
        PROMISE
      </SvgText>
    </G>
  );
}

function Lamb({ x, y, label, colors }: DiagramChildProps & { x: number; y: number; label: string }) {
  return (
    <G>
      <Ellipse cx={x} cy={y} rx="22" ry="13" fill={colors.badge} stroke={colors.ink} strokeWidth="2" />
      <Circle cx={x + 20} cy={y - 5} r="8" fill={colors.badge} stroke={colors.ink} strokeWidth="2" />
      <Line x1={x - 10} y1={y + 12} x2={x - 10} y2={y + 24} stroke={colors.ink} strokeWidth="2" />
      <Line x1={x + 8} y1={y + 12} x2={x + 8} y2={y + 24} stroke={colors.ink} strokeWidth="2" />
      <Path d={`M${x - 22} ${y + 18} C${x - 10} ${y + 26}, ${x + 4} ${y + 26}, ${x + 16} ${y + 18}`} stroke={colors.danger} strokeWidth="2" strokeDasharray="3 3" fill="none" />
      <SvgText x={x} y={y + 40} fill={colors.ink} fontSize="9" fontWeight="900" textAnchor="middle">
        {label}
      </SvgText>
    </G>
  );
}

function Crucified({ colors }: DiagramChildProps) {
  return (
    <G>
      <Line x1="180" y1="84" x2="180" y2="154" stroke={colors.ink} strokeWidth="5" strokeLinecap="round" />
      <Line x1="150" y1="108" x2="210" y2="108" stroke={colors.ink} strokeWidth="5" strokeLinecap="round" />
      <Path d="M180 154 C174 166, 186 166, 180 178" stroke={colors.danger} strokeWidth="3" fill="none" />
      <SvgText x="180" y="196" fill={colors.danger} fontSize="11" fontWeight="900" textAnchor="middle">
        PAID
      </SvgText>
    </G>
  );
}

function Resurrection({ colors }: DiagramChildProps) {
  return (
    <G>
      <Path d="M226 172 C226 146, 264 146, 264 172 Z" fill={colors.heavenSoft} stroke={colors.heaven} strokeWidth="2" />
      <Line x1="245" y1="172" x2="245" y2="138" stroke={colors.success} strokeWidth="3" strokeLinecap="round" />
      <Polygon points="245,138 237,150 253,150" fill={colors.success} />
      <SvgText x="245" y="190" fill={colors.success} fontSize="10" fontWeight="900" textAnchor="middle">
        RISEN
      </SvgText>
    </G>
  );
}

function Ascension({ colors }: DiagramChildProps) {
  return (
    <G>
      <Line x1="288" y1="156" x2="288" y2="96" stroke={colors.heaven} strokeWidth="4" strokeLinecap="round" />
      <Polygon points="288,92 278,108 298,108" fill={colors.heaven} />
      <SvgText x="288" y="84" fill={colors.heaven} fontSize="10" fontWeight="900" textAnchor="middle">
        UP
      </SvgText>
    </G>
  );
}

function SecondComing({ colors }: DiagramChildProps) {
  return (
    <G>
      <Line x1="322" y1="92" x2="322" y2="156" stroke={colors.gold} strokeWidth="4" strokeLinecap="round" />
      <Polygon points="322,160 312,144 332,144" fill={colors.gold} />
      <Polygon points="322,88 312,104 332,104" fill={colors.gold} />
      <SvgText x="322" y="176" fill={colors.gold} fontSize="9" fontWeight="900" textAnchor="middle">
        RETURN
      </SvgText>
    </G>
  );
}

type DiagramColors = ReturnType<typeof getDiagramColors>;

type DiagramChildProps = {
  colors: DiagramColors;
};

type AttributeBadgeProps = {
  x: number;
  y: number;
  label: string;
  icon: 'sun' | 'spark' | 'arrow';
};

type SmallLabelProps = {
  x: number;
  y: number;
  label: string;
  danger?: boolean;
};

function getDiagramColors(isDark: boolean) {
  return {
    surface: isDark ? '#151923' : '#ffffff',
    ink: isDark ? '#f5f1e8' : '#1a1f2e',
    muted: isDark ? '#b7bdc9' : '#6f7686',
    border: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(26,31,46,0.12)',
    badge: isDark ? '#242a36' : '#f4f1ea',
    heaven: isDark ? '#83b7ff' : '#2f74d0',
    heavenSoft: isDark ? '#183252' : '#e8f2ff',
    gold: '#d4a843',
    danger: '#e04f4f',
    dangerSoft: isDark ? '#3b2024' : '#ffe9e9',
    success: isDark ? '#6fd49f' : '#2f9e6e',
    successSoft: isDark ? '#173827' : '#eafaf2',
    way: '#d84848',
    person: isDark ? '#f5f1e8' : '#30384a',
    book: isDark ? '#3a4252' : '#fff8e6',
    trunk: '#8a5a2b',
  };
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 18,
    overflow: 'hidden',
  },
  /** 제시 화면에서 남는 세로 공간을 다이어그램이 흡수 */
  containerFill: {
    flex: 1,
    minHeight: 180,
  },
});
