// src/components/C2CDiagram.tsx
// C2C(Creation to Christ) 복음 제시에 사용하는 3층 우주 구조 다이어그램입니다.
// 그림 파일을 쓰지 않고 react-native-svg 코드만으로 천국-땅-지옥 구조와 단계별 요소를 그립니다.
// c2cContent.json의 step.diagram_state 배열을 diagramState prop으로 넘기면,
// 배열에 포함된 요소만 고정 위치에 누적 표시됩니다.
// fillContainer=true 이면 제시 화면 flex 영역을 채우며 viewBox 비율을 유지합니다.

import { useWindowDimensions, useColorScheme, View, StyleSheet } from 'react-native';
import Svg, {
  Circle,
  Ellipse,
  G,
  Line,
  Path,
  Polygon,
  Rect,
  Text as SvgText,
} from 'react-native-svg';

export type C2CDiagramElement =
  | 'heavenZone'
  | 'godCrown'
  | 'angels'
  | 'earthLine'
  | 'hellZone'
  | 'creation'
  | 'manWoman'
  | 'edenTree'
  | 'satan'
  | 'fallSin'
  | 'separation'
  | 'tenCommands'
  | 'animalSacrifice'
  | 'jesusFromHeaven'
  | 'jesusAttributes'
  | 'miracleCalm'
  | 'miracleDemon'
  | 'miracleFeed'
  | 'miracleRaise'
  | 'cross'
  | 'crucified'
  | 'resurrection'
  | 'ascension'
  | 'prodigalSon'
  | 'wayToFather'
  | 'decision'
  | 'childOfGod';

type C2CDiagramProps = {
  diagramState: readonly string[];
  /**
   * true면 부모(flex:1) 높이를 채웁니다.
   * viewBox 비율은 유지하고 SVG가 contain처럼 커집니다.
   */
  fillContainer?: boolean;
};

const VIEWBOX_WIDTH = 360;
const VIEWBOX_HEIGHT = 300;

export function C2CDiagram({ diagramState, fillContainer = false }: C2CDiagramProps) {
  const { height } = useWindowDimensions();
  const colorScheme = useColorScheme();
  const colors = getDiagramColors(colorScheme === 'dark');
  // 기존 스크롤 레이아웃용 고정 높이 (fill 모드에서는 사용하지 않음)
  const diagramHeight = Math.min(Math.max(height * 0.4, 280), 360);
  const has = (element: C2CDiagramElement) => diagramState.includes(element);

  return (
    <View
      style={[
        styles.container,
        fillContainer ? styles.containerFill : { height: diagramHeight },
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      {/* fill 모드: 부모 flex 영역을 채우고 viewBox 비율 유지 */}
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <Rect x="0" y="0" width={VIEWBOX_WIDTH} height={VIEWBOX_HEIGHT} rx="18" fill={colors.surface} />

        {/* 3층 기본 구조: 천국(상단 0~30%), 땅 지평선(약 55%), 지옥(하단 80~100%) */}
        {has('heavenZone') ? <HeavenZone colors={colors} /> : null}
        {has('earthLine') ? <EarthLine colors={colors} /> : null}
        {has('hellZone') ? <HellZone colors={colors} /> : null}

        {/* 천국 영역 요소 */}
        {has('godCrown') ? <GodCrown colors={colors} /> : null}
        {has('angels') ? <Angels colors={colors} /> : null}

        {/* 창조와 타락 요소 */}
        {has('creation') ? <Creation colors={colors} /> : null}
        {has('manWoman') ? <ManWoman colors={colors} /> : null}
        {has('edenTree') ? <EdenTree colors={colors} /> : null}
        {has('satan') ? <SatanFall colors={colors} /> : null}
        {has('fallSin') ? <FallSin colors={colors} /> : null}
        {has('separation') ? <Separation colors={colors} /> : null}

        {/* 율법과 제사 요소 */}
        {has('tenCommands') ? <TenCommands colors={colors} /> : null}
        {has('animalSacrifice') ? <AnimalSacrifice colors={colors} /> : null}

        {/* 예수님이 오심과 속성, 기적 요소 */}
        {has('jesusFromHeaven') ? <JesusFromHeaven colors={colors} /> : null}
        {has('jesusAttributes') ? <JesusAttributes colors={colors} /> : null}
        {has('miracleCalm') ? <MiracleBadge x={236} y={170} label="SEA" icon="wave" colors={colors} /> : null}
        {has('miracleDemon') ? <MiracleBadge x={298} y={170} label="EVIL" icon="bolt" colors={colors} /> : null}
        {has('miracleFeed') ? <MiracleBadge x={236} y={205} label="FOOD" icon="bread" colors={colors} /> : null}
        {has('miracleRaise') ? <MiracleBadge x={298} y={205} label="LIFE" icon="up" colors={colors} /> : null}

        {/* 십자가, 부활, 승천 */}
        {has('wayToFather') ? <WayToFather colors={colors} /> : null}
        {has('cross') ? <Cross colors={colors} /> : null}
        {has('crucified') ? <Crucified colors={colors} /> : null}
        {has('resurrection') ? <Resurrection colors={colors} /> : null}
        {has('ascension') ? <Ascension colors={colors} /> : null}

        {/* 회복과 결단 */}
        {has('prodigalSon') ? <ProdigalSon colors={colors} /> : null}
        {has('decision') ? <Decision colors={colors} /> : null}
        {has('childOfGod') ? <ChildOfGod colors={colors} /> : null}
      </Svg>
    </View>
  );
}

function HeavenZone({ colors }: DiagramChildProps) {
  return (
    <G>
      <Rect x="14" y="12" width="332" height="78" rx="18" fill={colors.heavenSoft} stroke={colors.heaven} strokeWidth="1.5" />
      <SvgText x="30" y="34" fill={colors.heavenText} fontSize="11" fontWeight="900">
        HEAVEN
      </SvgText>
      <Circle cx="300" cy="32" r="8" fill={colors.gold} />
      <Circle cx="322" cy="42" r="5" fill={colors.heavenText} />
      <Circle cx="282" cy="58" r="2.5" fill={colors.heavenText} />
      <Circle cx="330" cy="64" r="2.5" fill={colors.heavenText} />
    </G>
  );
}

function EarthLine({ colors }: DiagramChildProps) {
  return (
    <G>
      <Line x1="20" y1="166" x2="340" y2="166" stroke={colors.earth} strokeWidth="5" strokeLinecap="round" />
      <SvgText x="28" y="157" fill={colors.earth} fontSize="11" fontWeight="900">
        EARTH
      </SvgText>
    </G>
  );
}

function HellZone({ colors }: DiagramChildProps) {
  return (
    <G>
      <Rect x="14" y="240" width="332" height="48" rx="16" fill={colors.hellSoft} stroke={colors.hell} strokeWidth="1.5" />
      <SvgText x="30" y="264" fill={colors.hell} fontSize="11" fontWeight="900">
        HELL
      </SvgText>
      {[90, 122, 154, 186, 218, 250, 282].map((x) => (
        <Path
          key={x}
          d={`M${x} 282 C${x - 10} 266, ${x + 4} 262, ${x - 2} 248 C${x + 14} 260, ${x + 16} 270, ${x} 282 Z`}
          fill={colors.flame}
          opacity="0.88"
        />
      ))}
    </G>
  );
}

function GodCrown({ colors }: DiagramChildProps) {
  return (
    <G>
      <Polygon points="156,34 166,18 178,34 190,18 202,34" fill={colors.gold} />
      <Circle cx="179" cy="56" r="24" fill={colors.heaven} stroke={colors.ink} strokeWidth="2" />
      <SvgText x="179" y="62" fill="#ffffff" fontSize="13" fontWeight="900" textAnchor="middle">
        GOD
      </SvgText>
    </G>
  );
}

function Angels({ colors }: DiagramChildProps) {
  return (
    <G>
      {[112, 246].map((x) => (
        <G key={x}>
          <Circle cx={x} cy="50" r="6" fill={colors.angel} />
          <Line x1={x} y1="57" x2={x} y2="72" stroke={colors.angel} strokeWidth="3" strokeLinecap="round" />
          <Path d={`M${x - 3} 62 C${x - 18} 52, ${x - 18} 72, ${x - 4} 66`} fill={colors.angelWing} />
          <Path d={`M${x + 3} 62 C${x + 18} 52, ${x + 18} 72, ${x + 4} 66`} fill={colors.angelWing} />
        </G>
      ))}
      <SvgText x="179" y="84" fill={colors.muted} fontSize="9" fontWeight="900" textAnchor="middle">
        ANGELS
      </SvgText>
    </G>
  );
}

function Creation({ colors }: DiagramChildProps) {
  return (
    <G>
      <Circle cx="42" cy="118" r="12" fill={colors.gold} />
      <Path d="M72 128 C88 118, 100 118, 116 128" stroke={colors.water} strokeWidth="4" fill="none" strokeLinecap="round" />
      <Polygon points="102,132 118,124 118,140" fill={colors.water} />
      <Rect x="55" y="128" width="7" height="28" rx="3" fill={colors.trunk} />
      <Circle cx="58" cy="122" r="14" fill={colors.earthSoft} stroke={colors.earth} strokeWidth="2" />
      <Path d="M124 142 C138 130, 154 130, 168 142" stroke={colors.ink} strokeWidth="2" fill="none" />
      <SvgText x="96" y="154" fill={colors.earth} fontSize="9" fontWeight="900" textAnchor="middle">
        CREATION
      </SvgText>
    </G>
  );
}

function ManWoman({ colors }: DiagramChildProps) {
  return (
    <G>
      <StickPerson x={150} y={130} colors={colors} label="M" />
      <StickPerson x={176} y={130} colors={colors} label="W" />
    </G>
  );
}

function StickPerson({ x, y, colors, label }: DiagramChildProps & { x: number; y: number; label?: string }) {
  return (
    <G>
      <Circle cx={x} cy={y} r="6" fill={colors.person} />
      <Line x1={x} y1={y + 7} x2={x} y2={y + 28} stroke={colors.person} strokeWidth="3" strokeLinecap="round" />
      <Line x1={x - 12} y1={y + 16} x2={x + 12} y2={y + 16} stroke={colors.person} strokeWidth="3" strokeLinecap="round" />
      <Line x1={x} y1={y + 28} x2={x - 9} y2={y + 42} stroke={colors.person} strokeWidth="3" strokeLinecap="round" />
      <Line x1={x} y1={y + 28} x2={x + 9} y2={y + 42} stroke={colors.person} strokeWidth="3" strokeLinecap="round" />
      {label ? (
        <SvgText x={x} y={y + 56} fill={colors.ink} fontSize="8" fontWeight="900" textAnchor="middle">
          {label}
        </SvgText>
      ) : null}
    </G>
  );
}

function EdenTree({ colors }: DiagramChildProps) {
  return (
    <G>
      <Rect x="207" y="110" width="9" height="52" rx="4" fill={colors.trunk} />
      <Circle cx="211" cy="98" r="24" fill={colors.earthSoft} stroke={colors.earth} strokeWidth="2" />
      <SvgText x="211" y="145" fill={colors.earth} fontSize="9" fontWeight="900" textAnchor="middle">
        TREE
      </SvgText>
    </G>
  );
}

function SatanFall({ colors }: DiagramChildProps) {
  return (
    <G>
      <Line x1="276" y1="72" x2="238" y2="142" stroke={colors.sin} strokeWidth="3" strokeDasharray="6 5" />
      <Polygon points="238,142 238,128 250,135" fill={colors.sin} />
      <Polygon points="272,82 254,116 290,116" fill={colors.sin} />
      <SvgText x="272" y="108" fill="#ffffff" fontSize="11" fontWeight="900" textAnchor="middle">
        S
      </SvgText>
    </G>
  );
}

function FallSin({ colors }: DiagramChildProps) {
  return (
    <G>
      <Circle cx="224" cy="96" r="7" fill={colors.sin} />
      <Line x1="217" y1="89" x2="231" y2="103" stroke="#ffffff" strokeWidth="2" />
      <Line x1="231" y1="89" x2="217" y2="103" stroke="#ffffff" strokeWidth="2" />
      <SvgText x="235" y="100" fill={colors.sin} fontSize="10" fontWeight="900">
        SIN
      </SvgText>
    </G>
  );
}

function Separation({ colors }: DiagramChildProps) {
  return (
    <G>
      <Line x1="22" y1="98" x2="338" y2="150" stroke={colors.sin} strokeWidth="3" strokeDasharray="7 6" />
      <Rect x="132" y="106" width="96" height="24" rx="12" fill={colors.sinSoft} stroke={colors.sin} strokeWidth="1.5" />
      <SvgText x="180" y="123" fill={colors.sin} fontSize="10" fontWeight="900" textAnchor="middle">
        분리 / 단절
      </SvgText>
    </G>
  );
}

function TenCommands({ colors }: DiagramChildProps) {
  return (
    <G>
      <Path d="M38 104 C38 88, 76 88, 76 104 L76 154 L38 154 Z" fill={colors.stone} stroke={colors.ink} strokeWidth="2" />
      <SvgText x="57" y="128" fill={colors.ink} fontSize="20" fontWeight="900" textAnchor="middle">
        10
      </SvgText>
      {[92, 108, 124, 140].map((x) => (
        <StickPerson key={x} x={x} y={122} colors={colors} />
      ))}
    </G>
  );
}

function AnimalSacrifice({ colors }: DiagramChildProps) {
  return (
    <G>
      <Ellipse cx="92" cy="204" rx="24" ry="13" fill={colors.badge} stroke={colors.ink} strokeWidth="2" />
      <Circle cx="114" cy="198" r="8" fill={colors.badge} stroke={colors.ink} strokeWidth="2" />
      <Line x1="82" y1="216" x2="82" y2="228" stroke={colors.ink} strokeWidth="2" />
      <Line x1="102" y1="216" x2="102" y2="228" stroke={colors.ink} strokeWidth="2" />
      <Path d="M70 222 C88 236, 112 236, 130 222" stroke={colors.sin} strokeWidth="2" strokeDasharray="4 4" fill="none" />
      <SvgText x="98" y="246" fill={colors.sin} fontSize="9" fontWeight="900" textAnchor="middle">
        sacrifice
      </SvgText>
    </G>
  );
}

function JesusFromHeaven({ colors }: DiagramChildProps) {
  return (
    <G>
      <Line x1="180" y1="88" x2="180" y2="150" stroke={colors.heaven} strokeWidth="4" strokeLinecap="round" />
      <Polygon points="180,154 170,138 190,138" fill={colors.heaven} />
      <SvgText x="198" y="122" fill={colors.heavenText} fontSize="10" fontWeight="900">
        JESUS
      </SvgText>
    </G>
  );
}

function JesusAttributes({ colors }: DiagramChildProps) {
  return (
    <G>
      <Attribute x={232} y={112} label="NO SIN" colors={colors} />
      <Attribute x={290} y={112} label="POWER" colors={colors} />
      <Attribute x={262} y={142} label="SHEPHERD" colors={colors} />
    </G>
  );
}

function Attribute({ x, y, label, colors }: DiagramChildProps & { x: number; y: number; label: string }) {
  return (
    <G>
      <Circle cx={x} cy={y} r="13" fill={colors.goldSoft} stroke={colors.gold} strokeWidth="2" />
      <SvgText x={x} y={y + 4} fill={colors.ink} fontSize="7" fontWeight="900" textAnchor="middle">
        {label}
      </SvgText>
    </G>
  );
}

function MiracleBadge({ x, y, label, icon, colors }: DiagramChildProps & { x: number; y: number; label: string; icon: 'wave' | 'bolt' | 'bread' | 'up' }) {
  return (
    <G>
      <Rect x={x - 24} y={y - 15} width="48" height="30" rx="12" fill={colors.badge} stroke={colors.border} />
      {icon === 'wave' ? <Path d={`M${x - 15} ${y} C${x - 6} ${y - 8}, ${x + 6} ${y + 8}, ${x + 15} ${y}`} stroke={colors.water} strokeWidth="2" fill="none" /> : null}
      {icon === 'bolt' ? <Polygon points={`${x - 2},${y - 11} ${x + 8},${y - 1} ${x + 1},${y - 1} ${x + 6},${y + 11} ${x - 8},${y - 2} ${x - 1},${y - 2}`} fill={colors.sin} /> : null}
      {icon === 'bread' ? <Ellipse cx={x} cy={y} rx="11" ry="6" fill={colors.gold} /> : null}
      {icon === 'up' ? (
        <G>
          <Line x1={x} y1={y + 10} x2={x} y2={y - 8} stroke={colors.earth} strokeWidth="2" />
          <Polygon points={`${x},${y - 11} ${x - 6},${y - 2} ${x + 6},${y - 2}`} fill={colors.earth} />
        </G>
      ) : null}
      <SvgText x={x} y={y + 24} fill={colors.muted} fontSize="7" fontWeight="900" textAnchor="middle">
        {label}
      </SvgText>
    </G>
  );
}

function WayToFather({ colors }: DiagramChildProps) {
  return (
    <G>
      <Rect x="164" y="80" width="32" height="100" rx="16" fill={colors.way} opacity="0.9" />
      {/* 웹 SVG는 origin/rotation이 transform-origin DOM 경고를 내므로 G transform을 씁니다. */}
      <G transform="rotate(-90 180 132)">
        <SvgText x="180" y="132" fill="#ffffff" fontSize="13" fontWeight="900" textAnchor="middle">
          WAY
        </SvgText>
      </G>
    </G>
  );
}

function Cross({ colors }: DiagramChildProps) {
  return (
    <G>
      <Line x1="180" y1="106" x2="180" y2="214" stroke={colors.way} strokeWidth="8" strokeLinecap="round" />
      <Line x1="142" y1="138" x2="218" y2="138" stroke={colors.way} strokeWidth="8" strokeLinecap="round" />
    </G>
  );
}

function Crucified({ colors }: DiagramChildProps) {
  return (
    <G>
      <Circle cx="180" cy="128" r="8" fill={colors.person} />
      <Line x1="180" y1="136" x2="180" y2="170" stroke={colors.person} strokeWidth="3" />
      <Line x1="154" y1="146" x2="206" y2="146" stroke={colors.person} strokeWidth="3" />
      <Path d="M180 170 C172 184, 188 184, 180 198" stroke={colors.sin} strokeWidth="3" strokeDasharray="5 4" fill="none" />
    </G>
  );
}

function Resurrection({ colors }: DiagramChildProps) {
  return (
    <G>
      <Path d="M226 214 C226 190, 264 190, 264 214 Z" fill={colors.heavenSoft} stroke={colors.heaven} strokeWidth="2" />
      <Line x1="245" y1="214" x2="245" y2="180" stroke={colors.earth} strokeWidth="4" strokeLinecap="round" />
      <Polygon points="245,176 235,190 255,190" fill={colors.earth} />
      <SvgText x="245" y="232" fill={colors.earth} fontSize="9" fontWeight="900" textAnchor="middle">
        RISEN
      </SvgText>
    </G>
  );
}

function Ascension({ colors }: DiagramChildProps) {
  return (
    <G>
      <Line x1="300" y1="160" x2="300" y2="86" stroke={colors.heaven} strokeWidth="4" strokeLinecap="round" />
      <Polygon points="300,82 290,98 310,98" fill={colors.heaven} />
      <SvgText x="300" y="74" fill={colors.heavenText} fontSize="9" fontWeight="900" textAnchor="middle">
        RETURN
      </SvgText>
    </G>
  );
}

function ProdigalSon({ colors }: DiagramChildProps) {
  return (
    <G>
      <Rect x="42" y="188" width="44" height="34" rx="5" fill={colors.badge} stroke={colors.ink} strokeWidth="2" />
      <Polygon points="38,188 64,166 90,188" fill={colors.goldSoft} stroke={colors.ink} strokeWidth="2" />
      <StickPerson x={128} y={184} colors={colors} />
      <Line x1="104" y1="206" x2="166" y2="206" stroke={colors.gold} strokeWidth="3" strokeLinecap="round" />
      <Polygon points="104,206 116,198 116,214" fill={colors.gold} />
      <Polygon points="166,206 154,198 154,214" fill={colors.gold} />
      <SvgText x="104" y="238" fill={colors.ink} fontSize="9" fontWeight="900" textAnchor="middle">
        RETURN HOME
      </SvgText>
    </G>
  );
}

function Decision({ colors }: DiagramChildProps) {
  return (
    <G>
      <StickPerson x={74} y={166} colors={colors} />
      <Line x1="90" y1="176" x2="154" y2="120" stroke={colors.earth} strokeWidth="4" strokeLinecap="round" />
      <Polygon points="158,116 144,120 154,130" fill={colors.earth} />
      <SvgText x="88" y="154" fill={colors.earth} fontSize="9" fontWeight="900">
        DECIDE
      </SvgText>
    </G>
  );
}

function ChildOfGod({ colors }: DiagramChildProps) {
  return (
    <G>
      <Line x1="180" y1="82" x2="180" y2="166" stroke={colors.gold} strokeWidth="3" strokeDasharray="6 5" />
      <Circle cx="180" cy="170" r="16" fill={colors.goldSoft} stroke={colors.gold} strokeWidth="2" />
      <SvgText x="180" y="175" fill={colors.ink} fontSize="9" fontWeight="900" textAnchor="middle">
        CHILD
      </SvgText>
      <SvgText x="180" y="194" fill={colors.gold} fontSize="9" fontWeight="900" textAnchor="middle">
        restored
      </SvgText>
    </G>
  );
}

type DiagramColors = ReturnType<typeof getDiagramColors>;

type DiagramChildProps = {
  colors: DiagramColors;
};

function getDiagramColors(isDark: boolean) {
  return {
    surface: isDark ? '#141820' : '#ffffff',
    ink: isDark ? '#f6f1e8' : '#1a1f2e',
    muted: isDark ? '#b7bdc9' : '#687083',
    border: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(26,31,46,0.12)',
    badge: isDark ? '#252b37' : '#f4f1ea',
    heaven: isDark ? '#4d9eff' : '#2f74d0',
    heavenSoft: isDark ? '#183252' : '#e8f2ff',
    heavenText: isDark ? '#a8d0ff' : '#1f5fae',
    earth: isDark ? '#6fd49f' : '#2f9e6e',
    earthSoft: isDark ? '#183b28' : '#eafaf2',
    hell: '#e04f4f',
    hellSoft: isDark ? '#3b2024' : '#ffe9df',
    flame: '#ff8a2a',
    sin: '#d84848',
    sinSoft: isDark ? '#3b2024' : '#ffe9e9',
    way: '#2f9e6e',
    water: '#3a7bd5',
    gold: '#d4a843',
    goldSoft: isDark ? '#3a321c' : '#fff8e6',
    trunk: '#8a5a2b',
    person: isDark ? '#f6f1e8' : '#30384a',
    angel: isDark ? '#eef6ff' : '#ffffff',
    angelWing: isDark ? '#83b7ff' : '#cde4ff',
    stone: isDark ? '#3a4252' : '#e9e5dc',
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
