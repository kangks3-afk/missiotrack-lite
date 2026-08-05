// supabase/functions/translate-gospel-script/index.ts
// gospel_scripts에 없는 언어를 Google Cloud Translation API로 번역하고 DB에 캐싱하는 Supabase Edge Function입니다.
// 중요: GOOGLE_TRANSLATION_API_KEY와 SUPABASE_SERVICE_ROLE_KEY는 앱이 아니라 Supabase 서버 비밀값으로만 저장합니다.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// gospel_scripts 테이블 한 줄의 모양입니다.
type GospelScript = {
  id?: string;
  step_number: number;
  step_title: string;
  language_code: string;
  content: string;
  is_ai_translated: boolean;
};

// 앱에서 Edge Function으로 보내는 요청값입니다.
type TranslateRequestBody = {
  targetLanguageCode?: string;
  targetLanguageName?: string;
};

// Google Cloud Translation API v2 응답 모양입니다.
type GoogleTranslateResponse = {
  data?: {
    translations?: {
      translatedText?: string;
    }[];
  };
  error?: {
    message?: string;
  };
};

// Google 번역 후 DB에 저장할 6단계 스크립트 모양입니다.
type TranslatedStep = {
  step_number: number;
  step_title: string;
  content: string;
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'POST 요청만 지원합니다.' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const googleTranslationApiKey = Deno.env.get('GOOGLE_TRANSLATION_API_KEY');

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey || !googleTranslationApiKey) {
      throw new Error(
        'Edge Function 환경변수가 없습니다. SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, GOOGLE_TRANSLATION_API_KEY를 확인하세요.'
      );
    }

    const authHeader = req.headers.get('Authorization') ?? '';

    // 사용자가 로그인한 상태인지 먼저 확인합니다.
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();

    if (userError || !user) {
      return jsonResponse({ error: '로그인이 필요합니다.' }, 401);
    }

    const body = (await req.json()) as TranslateRequestBody;
    const targetLanguageCode = body.targetLanguageCode?.trim().toLowerCase();
    const targetLanguageName = body.targetLanguageName?.trim();

    if (!targetLanguageCode || !targetLanguageName) {
      return jsonResponse({ error: '번역할 언어 코드와 언어 이름이 필요합니다.' }, 400);
    }

    if (targetLanguageCode === 'en') {
      return jsonResponse({ error: '영어는 원본 언어이므로 번역할 필요가 없습니다.' }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // 1) 이미 캐싱된 번역이 있으면 API를 다시 부르지 않고 DB 값만 반환합니다.
    const { data: cachedScripts, error: cachedError } = await adminClient
      .from('gospel_scripts')
      .select('id, step_number, step_title, language_code, content, is_ai_translated')
      .eq('language_code', targetLanguageCode)
      .order('step_number', { ascending: true });

    if (cachedError) {
      throw cachedError;
    }

    if ((cachedScripts ?? []).length >= 6) {
      return jsonResponse({
        source: 'cache',
        scripts: cachedScripts,
      });
    }

    // 2) 영어 원본 6단계를 DB에서 가져옵니다. 영어 원본이 없으면 정확한 번역을 만들 수 없습니다.
    const { data: englishScripts, error: englishError } = await adminClient
      .from('gospel_scripts')
      .select('step_number, step_title, language_code, content, is_ai_translated')
      .eq('language_code', 'en')
      .order('step_number', { ascending: true });

    if (englishError) {
      throw englishError;
    }

    if (!englishScripts || englishScripts.length < 6) {
      return jsonResponse(
        {
          error:
            "영어 원본 스크립트가 gospel_scripts 테이블에 6개 있어야 AI 번역을 만들 수 있습니다. 먼저 language_code='en' 시드 데이터를 넣어주세요.",
        },
        400
      );
    }

    // 3) Google Cloud Translation API에 제목 6개와 본문 6개를 번역 요청합니다.
    const translatedSteps = await translateWithGoogle({
      googleTranslationApiKey,
      targetLanguageCode,
      targetLanguageName,
      englishScripts: englishScripts as GospelScript[],
    });

    const rowsToCache = translatedSteps.map((step) => ({
      step_number: step.step_number,
      step_title: step.step_title,
      language_code: targetLanguageCode,
      content: step.content,
      is_ai_translated: true,
    }));

    // 4) 같은 언어+단계가 이미 있으면 갱신하고, 없으면 새로 저장합니다.
    const { data: savedScripts, error: saveError } = await adminClient
      .from('gospel_scripts')
      .upsert(rowsToCache, { onConflict: 'language_code,step_number' })
      .select('id, step_number, step_title, language_code, content, is_ai_translated')
      .order('step_number', { ascending: true });

    if (saveError) {
      throw saveError;
    }

    return jsonResponse({
      source: 'google',
      scripts: savedScripts,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '알 수 없는 번역 오류가 발생했습니다.';
    return jsonResponse({ error: message }, 500);
  }
});

async function translateWithGoogle({
  googleTranslationApiKey,
  targetLanguageCode,
  targetLanguageName,
  englishScripts,
}: {
  googleTranslationApiKey: string;
  targetLanguageCode: string;
  targetLanguageName: string;
  englishScripts: GospelScript[];
}) {
  // Google 번역 API는 한 번에 문자열 배열(q)을 받을 수 있습니다.
  // 순서를 보존하기 때문에 [제목1, 본문1, 제목2, 본문2...] 형태로 보내고 다시 묶습니다.
  const sourceTexts = englishScripts.flatMap((script) => [script.step_title, script.content]);
  const googleTargetCode = toGoogleTargetLanguageCode(targetLanguageCode);

  const response = await fetch(
    `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(
      googleTranslationApiKey
    )}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        q: sourceTexts,
        source: 'en',
        target: googleTargetCode,
        format: 'text',
      }),
    }
  );

  const result = (await response.json()) as GoogleTranslateResponse;

  if (!response.ok) {
    throw new Error(
      `Google 번역 API 오류: ${result.error?.message ?? 'Google Cloud Translation 요청에 실패했습니다.'}`
    );
  }

  const translations = result.data?.translations ?? [];

  if (translations.length < sourceTexts.length) {
    throw new Error(
      `${targetLanguageName} 번역 결과가 부족합니다. Google 번역 API 응답을 확인해주세요.`
    );
  }

  return englishScripts
    .map((script, index) => {
      const titleIndex = index * 2;
      const contentIndex = titleIndex + 1;

      return {
        step_number: script.step_number,
        step_title: decodeHtmlEntities(translations[titleIndex]?.translatedText ?? script.step_title),
        content: decodeHtmlEntities(translations[contentIndex]?.translatedText ?? script.content),
      };
    })
    .filter((step) => step.step_number >= 1 && step.step_number <= 6)
    .sort((a, b) => a.step_number - b.step_number);
}

function toGoogleTargetLanguageCode(languageCode: string) {
  // 앱에서 쓰는 일부 언어 코드를 Google Translation API가 선호하는 코드로 맞춥니다.
  const googleLanguageMap: Record<string, string> = {
    zh: 'zh-CN',
  };

  return googleLanguageMap[languageCode] ?? languageCode;
}

function decodeHtmlEntities(value: string) {
  // Google Translation API v2는 일부 문자를 HTML entity로 돌려줄 수 있어 화면 표시 전에 되돌립니다.
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}
