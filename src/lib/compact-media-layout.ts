// src/lib/compact-media-layout.ts
// 복음 제시 그림·지도 카드·가정교회 원칙 그림이 같은 높이 규칙을 쓰게 합니다.
// 짧은 화면에서는 미디어를 줄여 아래 제시어/목록이 바로 보이게 합니다.

/** 이 높이 미만이면 짧은 폰으로 보고 미디어 비율을 낮춥니다. */
export const SHORT_SCREEN_HEIGHT = 740;

export function isShortScreen(screenHeight: number) {
  return screenHeight < SHORT_SCREEN_HEIGHT;
}

/**
 * 화면을 채우는 그림/지도의 컴팩트 높이.
 * 짧은 화면: 약 30%(최소 180), 그 외: 약 40%(최소 230).
 */
export function getCompactMediaHeight(screenHeight: number) {
  const short = isShortScreen(screenHeight);
  const ratio = short ? 0.3 : 0.4;
  const minHeight = short ? 180 : 230;
  const maxHeight = short ? 280 : 420;

  return Math.round(Math.min(Math.max(screenHeight * ratio, minHeight), maxHeight));
}

/**
 * 지도 탭 전용 카드 높이. 복음/가정교회 그림보다 더 낮춰
 * 아래 범례·목록이 바로 보이게 합니다.
 */
export function getCompactMapCardHeight(screenHeight: number) {
  const short = isShortScreen(screenHeight);
  const ratio = short ? 0.2 : 0.24;
  const minHeight = short ? 132 : 150;
  const maxHeight = short ? 176 : 210;

  return Math.round(Math.min(Math.max(screenHeight * ratio, minHeight), maxHeight));
}
