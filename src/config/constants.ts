// 각 서비스의 API 키 (스크립트 속성에서 읽음)
export const GEMINI_API_KEY: string =
  PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY')!;
export const PPLX_API_KEY: string =
  PropertiesService.getScriptProperties().getProperty('PPLX_API_KEY')!;
export const UPSTAGE_API_KEY: string =
  PropertiesService.getScriptProperties().getProperty('UPSTAGE_API_KEY')!;
