// src/lib/oauth-redirect.ts
// OAuth redirectTo를 플랫폼별로 통일합니다.
// 웹은 현재 origin을 써서 8081 같은 옛 Site URL로 새지 않게 합니다.

import { Platform } from 'react-native';

/** Google / LINE 공통 콜백 경로 */
export const OAUTH_CALLBACK_PATH = 'auth/callback';

/** 네이티브 딥링크 콜백 (app.json scheme: missiotrack) */
export const NATIVE_OAUTH_REDIRECT_TO = 'missiotrack://auth/callback';

/**
 * OAuth 완료 후 앱으로 돌아올 주소입니다.
 * - 웹: http(s)://현재호스트/auth/callback
 * - 네이티브: missiotrack://auth/callback (고정 문자열)
 */
export function getOAuthRedirectTo(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/${OAUTH_CALLBACK_PATH}`;
  }

  return NATIVE_OAUTH_REDIRECT_TO;
}
