import { NextRequest, NextResponse } from 'next/server';

function isValidLatLng(lat: number, lng: number): boolean {
  return !isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

interface CountryHint {
  code: string;
  enName: string;
}

/** 從地名字串偵測目標國家，避免 Photon 把日本/台灣景點誤配到其他國家 */
function detectCountryHint(text: string): CountryHint | null {
  if (/日本|Japan|[都道府県]|市.+[縣県]|[縣県].+日本/i.test(text)) {
    return { code: 'JP', enName: 'Japan' };
  }
  if (/台灣|臺灣|Taiwan/i.test(text)) {
    return { code: 'TW', enName: 'Taiwan' };
  }
  if (/韓國|南韓|Korea|Seoul|Busan|Jeju/i.test(text)) {
    return { code: 'KR', enName: 'South Korea' };
  }
  if (/美國|USA|United States|California|Nevada|New York/i.test(text)) {
    return { code: 'US', enName: 'USA' };
  }
  if (/泰國|Thailand|Bangkok/i.test(text)) {
    return { code: 'TH', enName: 'Thailand' };
  }
  if (/香港|Hong Kong/i.test(text)) {
    return { code: 'HK', enName: 'Hong Kong' };
  }
  return null;
}

/** 建立多層級地名候選查詢，處理中英混雜字串（如 "Yufuin Onsen, 由布市大分縣日本"） */
function buildGeocodeCandidates(placeName: string, countryHint: CountryHint | null): string[] {
  const candidates: string[] = [];
  const pushUnique = (q: string) => {
    const cleaned = q.trim().replace(/\s+/g, ' ');
    if (cleaned && !candidates.includes(cleaned)) {
      candidates.push(cleaned);
    }
  };

  const primaryPart = placeName.split(/[,，]/)[0]?.trim() || '';
  const hasLatin = /[A-Za-z]/.test(placeName);
  const hasCjk = /[\u4e00-\u9fff]/.test(placeName);

  // 中英混雜字串（如 Google 繁中搜尋結果的 "Yufuin Onsen, 由布市大分縣日本"）
  // Photon 容易因繁體「縣」與日文「県」差異而誤配，優先用「主名稱 + 英文國名」查詢
  if (hasLatin && hasCjk && primaryPart && countryHint) {
    pushUnique(`${primaryPart}, ${countryHint.enName}`);
  }

  // 日本地址繁簡字體正規化（縣 -> 県）
  const normalizedPlace =
    countryHint?.code === 'JP' ? placeName.replace(/縣/g, '県') : placeName;
  pushUnique(normalizedPlace);
  pushUnique(placeName);

  if (primaryPart) {
    if (countryHint) {
      pushUnique(`${primaryPart}, ${countryHint.enName}`);
    }
    // 去掉容易造成單字誤匹配的泛用詞（如 Onsen / 溫泉 / Station）
    const stripped = primaryPart
      .replace(/\b(onsen|hot spring|station|hotel|ryokan|temple|shrine|park)\b/gi, '')
      .replace(/(溫泉|温泉|車站|駅|飯店|旅館)$/g, '')
      .trim();
    if (stripped && stripped !== primaryPart) {
      if (countryHint) {
        pushUnique(`${stripped}, ${countryHint.enName}`);
      }
      pushUnique(stripped);
    }
    pushUnique(primaryPart);
  }

  return candidates;
}

async function geocodeWithPhoton(
  placeName: string
): Promise<{ lat: number; lng: number } | null> {
  const countryHint = detectCountryHint(placeName);
  const candidates = buildGeocodeCandidates(placeName, countryHint);

  for (const query of candidates) {
    try {
      const geoRes = await fetch(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5`
      );
      if (!geoRes.ok) continue;

      const geoData = await geoRes.json();
      const features: any[] = geoData?.features || [];
      if (features.length === 0) continue;

      // 若偵測到明確國家，嚴格挑選同國家的結果，避免跨國誤定位
      const matched = countryHint
        ? features.find(
            (f) => String(f?.properties?.countrycode || '').toUpperCase() === countryHint.code
          )
        : features[0];

      if (matched?.geometry?.coordinates) {
        const [lng, lat] = matched.geometry.coordinates;
        if (isValidLatLng(lat, lng)) {
          return { lat, lng };
        }
      }
    } catch {
      // 嘗試下一個候選詞
    }
  }

  return null;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  let targetUrl = searchParams.get('url')?.trim();

  if (!targetUrl) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 });
  }

  // 自動補齊 https:// 前綴
  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    targetUrl = `https://${targetUrl}`;
  }

  try {
    let currentUrl = targetUrl;
    let maxRedirects = 5;

    // 手動追蹤 302 重定向直到拿到完整的 Google Maps 長網址
    while (maxRedirects > 0) {
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
      });

      const location = res.headers.get('location');
      if (location) {
        currentUrl = location.startsWith('http') ? location : new URL(location, currentUrl).toString();
        maxRedirects--;
      } else {
        break;
      }
    }

    const decodedResolvedUrl = decodeURIComponent(currentUrl);

    // 1. 優先從 !3d37.7954425!4d-122.3936136 提取 POI 精準經緯度
    const dataMatch = decodedResolvedUrl.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    if (dataMatch) {
      const lat = parseFloat(dataMatch[1]);
      const lng = parseFloat(dataMatch[2]);
      if (isValidLatLng(lat, lng)) {
        return NextResponse.json({ lat, lng, resolvedUrl: currentUrl });
      }
    }

    // 2. 從 /@37.7974329,-122.4047093 提取視角中心經緯度
    const atMatch = decodedResolvedUrl.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (atMatch) {
      const lat = parseFloat(atMatch[1]);
      const lng = parseFloat(atMatch[2]);
      if (isValidLatLng(lat, lng)) {
        return NextResponse.json({ lat, lng, resolvedUrl: currentUrl });
      }
    }

    // 3. 從 query 參數提取 q=37.7904,-122.4056 或 q=Place+Name
    let placeName = '';
    const qMatch = decodedResolvedUrl.match(/[?&](?:q|query|destination)=([^&]+)/);
    if (qMatch) {
      const rawQuery = qMatch[1].replace(/\+/g, ' ');
      placeName = rawQuery.trim();

      const coordsMatch = placeName.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
      if (coordsMatch) {
        const lat = parseFloat(coordsMatch[1]);
        const lng = parseFloat(coordsMatch[2]);
        if (isValidLatLng(lat, lng)) {
          return NextResponse.json({ lat, lng, resolvedUrl: currentUrl, placeName });
        }
      }

      const geo = await geocodeWithPhoton(placeName);
      if (geo) {
        return NextResponse.json({ ...geo, resolvedUrl: currentUrl, placeName });
      }
    }

    // 4. 從 /place/Place+Name/ 提取地名並透過 Photon（含國家驗證）查詢
    const placeMatch = decodedResolvedUrl.match(/\/place\/([^/@?]+)/);
    if (placeMatch) {
      placeName = placeMatch[1].replace(/\+/g, ' ').trim();
      const geo = await geocodeWithPhoton(placeName);
      if (geo) {
        return NextResponse.json({ ...geo, resolvedUrl: currentUrl, placeName });
      }
    }

    return NextResponse.json({ resolvedUrl: currentUrl, placeName });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
