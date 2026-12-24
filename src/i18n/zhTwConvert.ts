import * as OpenCC from 'opencc-js/cn2t';

const cnToTwp = OpenCC.Converter({ from: 'cn', to: 'twp' });

// Domain-specific Taiwan IT & HR terminology refinements applied after OpenCC cn->twp.
const DOMAIN_OVERRIDES: ReadonlyArray<[RegExp, string]> = [
  [/保修/g, '保固'],
  [/退出登入/g, '登出'],
  [/退出登录/g, '登出'],
  [/回收站/g, '資源回收桶'],
  [/資源回收桶中/g, '資源回收桶中'],
  [/序列號/g, '序號'],
  [/筆記本電腦/g, '筆記型電腦'],
  [/條形碼/g, '條碼'],
  [/掃碼槍/g, '條碼掃描器'],
  [/用戶名/g, '使用者名稱'],
  [/默認/g, '預設'],
  [/打印機/g, '印表機'],
  [/打印/g, '列印'],
  [/電子郵箱/g, '電子郵件'],
  [/郵箱/g, '電子郵件'],
  [/剪貼板/g, '剪貼簿'],
  [/貼紙/g, '標籤'],
  [/數據庫/g, '資料庫'],
  [/證件號/g, '身分證字號'],
  [/演示/g, '示範'],
  [/激活/g, '啟用'],
  [/賬號/g, '帳號'],
  [/賬戶/g, '帳戶'],
  [/鏈接/g, '連結'],
  [/軟件/g, '軟體'],
  [/硬件/g, '硬體'],
  [/內存/g, '記憶體'],
  [/硬盤/g, '硬碟'],
  [/磁盤/g, '磁碟'],
  [/緩存/g, '快取'],
  [/信息/g, '資訊'],
  [/支持/g, '支援'],
  [/界面/g, '介面'],
  [/視圖/g, '檢視'],
  [/菜單/g, '選單'],
  [/刷新/g, '重新整理'],
  [/搜索/g, '搜尋'],
  [/導出/g, '匯出'],
  [/導入/g, '匯入'],
  [/保存/g, '儲存'],
  [/粘貼/g, '貼上'],
  [/點擊/g, '點擊'],
  [/篩選/g, '篩選'],
  [/操作員/g, '操作人員'],
  [/超级管理員/g, '超級管理員'],
  [/數據/g, '資料'],
  [/文件夾/g, '資料夾'],
  [/註銷/g, '登出'],
  [/重啟/g, '重新啟動'],
  [/關聯/g, '關聯'],
  [/全局/g, '全域'],
  [/回車/g, 'Enter'],
];

const conversionCache = new Map<string, string>();
const MAX_CACHE_SIZE = 2500;

/**
 * Converts Simplified Chinese inline UI copy into authentic Taiwan Traditional Chinese (繁體中文)
 * using OpenCC cn->twp plus IT/HR domain phrase refinements.
 */
export function convertZhToTw(input: string): string {
  if (!input) return input;
  const cached = conversionCache.get(input);
  if (cached !== undefined) return cached;

  let out = cnToTwp(input);
  for (const [pattern, replacement] of DOMAIN_OVERRIDES) {
    out = out.replace(pattern, replacement);
  }
  // Avoid doubling if a string already had 資源回收桶
  out = out.replace(/資源資源回收桶/g, '資源回收桶');
  out = out.replace(/筆記型型電腦/g, '筆記型電腦');

  if (conversionCache.size >= MAX_CACHE_SIZE) {
    conversionCache.clear();
  }
  conversionCache.set(input, out);
  return out;
}
