import { GoogleGenAI } from '@google/genai';
import { db } from './db.ts';
import { computeSupplyDemandAnalysis, recommendBestMarkets, runWhatIfSimulation } from './analytics.ts';
import { generateCropForecast } from './ml.ts';

function buildGroundedSnapshot(userMessage: string) {
  const lower = userMessage.toLowerCase();

  // 1. Latest crop prices across Karnataka markets
  const latestRows = db
    .prepare(
      `SELECT c.slug, c.name as crop_name, c.kannada_name, m.id as market_id, m.name as market_name,
              d.name as district_name, mp.price_date, mp.min_price, mp.max_price, mp.modal_price,
              mp.arrivals_qtl, mp.source_type, mp.source_label
       FROM market_prices mp
       JOIN crops c ON mp.crop_id = c.id
       JOIN markets m ON mp.market_id = m.id
       JOIN districts d ON m.district_id = d.id
       WHERE mp.price_date = (
         SELECT MAX(mp2.price_date) FROM market_prices mp2
         WHERE mp2.crop_id = mp.crop_id AND mp2.market_id = mp.market_id
       )
       ORDER BY c.name, mp.modal_price DESC`
    )
    .all() as Array<{
    slug: string;
    crop_name: string;
    kannada_name: string;
    market_id: number;
    market_name: string;
    district_name: string;
    price_date: string;
    min_price: number;
    max_price: number;
    modal_price: number;
    arrivals_qtl: number;
    source_type: string;
    source_label: string;
  }>;

  const cropsCatalog = db
    .prepare(
      `SELECT c.slug, c.name, c.kannada_name, c.category, COUNT(mp.id) as record_count
       FROM crops c LEFT JOIN market_prices mp ON c.id = mp.crop_id
       GROUP BY c.id`
    )
    .all() as Array<{
    slug: string;
    name: string;
    kannada_name: string;
    category: string;
    record_count: number;
  }>;

  // Detect referenced crop(s)
  const mentionedCrops = cropsCatalog.filter(
    (c) =>
      lower.includes(c.slug) ||
      lower.includes(c.name.toLowerCase()) ||
      lower.includes(c.kannada_name)
  );
  const focusSlugs =
    mentionedCrops.length > 0
      ? mentionedCrops.map((c) => c.slug)
      : ['tomato', 'onion', 'chilli'];

  // 2. Supply-demand alerts
  const { alerts } = computeSupplyDemandAnalysis();
  const topAlerts = alerts.filter((a) => a.riskLevel !== 'Low').slice(0, 6);

  // 3. Forecasts for focus crops
  const forecastsSummary = focusSlugs
    .map((slug) => generateCropForecast(slug, undefined, 'daily', 7, false))
    .filter((f): f is NonNullable<typeof f> => f !== null);

  // 4. Market recommendations for focus crops (defaulting from Kolar or Davanagere)
  const recommendationsSummary = focusSlugs
    .map((slug) => recommendBestMarkets({ cropSlug: slug, quantityQtl: 15 }))
    .filter((r): r is NonNullable<typeof r> => r !== null && r.recommendations.length > 0);

  // 5. Optional what-if check if user mentions percentage arrival/demand shock
  let simulationSnippet = '';
  const pctMatch = userMessage.match(/([+-]?\d{1,2})\s*%/);
  if (pctMatch && (lower.includes('arrival') || lower.includes('what if') || lower.includes('increase') || lower.includes('drop') || lower.includes('decrease'))) {
    const pctVal = Number(pctMatch[1]);
    const signedPct = lower.includes('drop') || lower.includes('decrease') || lower.includes('fall') ? -Math.abs(pctVal) : pctVal;
    const targetSlug = focusSlugs[0] || 'tomato';
    const targetRow = latestRows.find((r) => r.slug === targetSlug);
    if (targetRow) {
      const sim = runWhatIfSimulation({
        cropSlug: targetSlug,
        marketId: targetRow.market_id,
        arrivalDeltaPct: signedPct,
        demandDeltaPct: 0,
        periodDays: 14,
        quantityQtl: 15,
      });
      if (sim) {
        simulationSnippet = `\nSIMULATED SCENARIO RUN (${sim.cropName} @ ${sim.marketName}, ${signedPct}% arrivals, 14 days):\n- Baseline modal: ₹${sim.baselinePrice}/qtl -> Simulated estimate: ₹${sim.simulatedPrice}/qtl (${sim.priceChangePct}%)\n- Net return shift (15 qtl): ₹${sim.baselineNetReturn} -> ₹${sim.simulatedNetReturn} (${sim.imbalanceOutlook})\n`;
      }
    }
  }

  return {
    snapshotJson: JSON.stringify(
      {
        cropCatalogCounts: cropsCatalog,
        latestMarketPrices: latestRows,
        activeSupplyDemandAlerts: topAlerts,
        shortTermForecasts7d: forecastsSummary.map((f) => ({
          crop: f.cropName,
          market: f.marketName,
          latestDate: f.latestActualDate,
          latestModalPrice: f.latestActualPrice,
          projectedDay7Price: f.nextPeriodExpectedPrice,
          expectedRange: f.nextPeriodMin && f.nextPeriodMax ? `₹${f.nextPeriodMin}–₹${f.nextPeriodMax}/qtl` : null,
          selectedModel: f.selectedModel,
          isExperimental: f.isExperimental,
          experimentalReason: f.experimentalReason,
          explanation: f.explanation,
        })),
        netReturnRecommendations15Qtl: recommendationsSummary.map((rec) => ({
          crop: rec.cropName,
          originDistrict: rec.originDistrictName,
          topMarket: rec.recommendations[0]?.marketName,
          expectedNetReturn: rec.recommendations[0]?.expectedNetReturn,
          modalPrice: rec.recommendations[0]?.modalPrice,
          transportCost: rec.recommendations[0]?.transportCost,
          reason: rec.recommendationReason,
        })),
        simulationSnippet,
      },
      null,
      2
    ),
    cropsCatalog,
    latestRows,
    focusSlugs,
    topAlerts,
    forecastsSummary,
    recommendationsSummary,
    simulationSnippet,
  };
}

function buildLocalGroundedReply(
  userMessage: string,
  language: 'en' | 'kn' | 'hi',
  ctx: ReturnType<typeof buildGroundedSnapshot>
): string {
  const lower = userMessage.toLowerCase();
  const primarySlug = ctx.focusSlugs[0] || 'tomato';
  const focusCatalog = ctx.cropsCatalog.find((c) => c.slug === primarySlug);

  if (focusCatalog && focusCatalog.record_count === 0) {
    if (language === 'kn') {
      return `${focusCatalog.name} (${focusCatalog.kannada_name}) ಗೆ ಪ್ರಸ್ತುತ SUCHAK ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ 0 ಮಾರುಕಟ್ಟೆ ದಾಖಲೆಗಳಿವೆ. ದಯವಿಟ್ಟು CSV ಆಮದು ಮೂಲಕ ಪರಿಶೀಲಿಸಿದ Agmarknet ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`;
    }
    if (language === 'hi') {
      return `${focusCatalog.name} के लिए SUCHAK डेटाबेस में अभी 0 बाज़ार रिकॉर्ड उपलब्ध हैं। विश्लेषण के लिए कृपया CSV आयात से सत्यापित Agmarknet डेटा अपलोड करें।`;
    }
    return `${focusCatalog.name} currently has 0 market records loaded in SUCHAK. Upload a verified Agmarknet CSV batch in Data Explorer to enable price benchmarks and forecasts.`;
  }

  const lines: string[] = [];

  if (ctx.simulationSnippet) {
    lines.push(ctx.simulationSnippet.trim());
  }

  if (lower.includes('alert') || lower.includes('oversupply') || lower.includes('shortage') || lower.includes('आवक') || lower.includes('अलर्ट')) {
    const alertLines = ctx.topAlerts.slice(0, 4).map(
      (a) =>
        `• ${a.cropName} @ ${a.marketName} (${a.districtName}): ${a.imbalanceStatus} [${a.riskLevel} risk] — Modal ₹${a.latestModalPrice}/qtl, Arrivals ${a.arrivalQtl} qtl (${a.arrivalChangePct >= 0 ? '+' : ''}${a.arrivalChangePct}% vs baseline; demand is an estimated proxy).`
    );
    if (alertLines.length > 0) {
      lines.push(
        language === 'kn'
          ? `ಸಕ್ರಿಯ ಪೂರೈಕೆ-ಬೇಡಿಕೆ ಎಚ್ಚರಿಕೆಗಳು (ಅಂದಾಜು ಬೇಡಿಕೆ ಸೂಚ್ಯಂಕ):\n${alertLines.join('\n')}`
          : language === 'hi'
          ? `सक्रिय आपूर्ति-मांग अलर्ट (अनुमानित मांग प्रॉक्सी):\n${alertLines.join('\n')}`
          : `Active Supply-Demand Alerts (demand uses estimated proxy):\n${alertLines.join('\n')}`
      );
    }
  }

  const focusPrices = ctx.latestRows.filter((r) => ctx.focusSlugs.includes(r.slug)).slice(0, 4);
  if (focusPrices.length > 0) {
    const priceLines = focusPrices.map(
      (r) =>
        `• ${r.crop_name} @ ${r.market_name} (${r.price_date}): Modal ₹${r.modal_price}/qtl (Min ₹${r.min_price} – Max ₹${r.max_price}), Arrivals ${r.arrivals_qtl} qtl [Reference Benchmark].`
    );
    lines.push(
      language === 'kn'
        ? `ಪ್ರಸ್ತುತ ಕರ್ನಾಟಕ APMC ಬೆಲೆಗಳು:\n${priceLines.join('\n')}`
        : language === 'hi'
        ? `वर्तमान कर्नाटक APMC भाव:\n${priceLines.join('\n')}`
        : `Latest Karnataka APMC Benchmarks:\n${priceLines.join('\n')}`
    );
  }

  const fc = ctx.forecastsSummary[0];
  if (fc && (lower.includes('forecast') || lower.includes('predict') || lower.includes('week') || lower.includes('मुन्सू') || lower.includes('पूर्वानुमान') || lower.includes('ಮುನ್ಸೂಚನೆ') || lines.length < 2)) {
    const expTag = fc.isExperimental ? ' (Experimental — sparse history)' : '';
    lines.push(
      `7-Day Forecast Estimate${expTag} (${fc.cropName} @ ${fc.marketName}, ${fc.selectedModel}): Latest ₹${fc.latestActualPrice}/qtl (${fc.latestActualDate}) → Projected Day 7 ₹${fc.nextPeriodExpectedPrice}/qtl (Range ₹${fc.nextPeriodMin}–₹${fc.nextPeriodMax}/qtl).`
    );
  }

  const rec = ctx.recommendationsSummary[0];
  if (rec && rec.recommendations[0] && (lower.includes('better') || lower.includes('best') || lower.includes('market') || lower.includes('mandi') || lower.includes('sell') || lower.includes('मंडी') || lower.includes('ಮಾರುಕಟ್ಟೆ') || lower.includes('profit'))) {
    const top = rec.recommendations[0];
    lines.push(
      `Best Net-Return Mandi (15 qtl from ${rec.originDistrictName}): ${top.marketName} (${top.districtName}) — Modal ₹${top.modalPrice}/qtl, Transport ₹${top.transportCost}, Expected Net Return ₹${top.expectedNetReturn}.`
    );
  }

  return lines.join('\n\n');
}

export async function askSuchakAssistant(params: {
  message: string;
  language?: 'en' | 'kn' | 'hi';
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<{ reply: string; model: string }> {
  const snapshot = buildGroundedSnapshot(params.message);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      reply: buildLocalGroundedReply(params.message, params.language ?? 'en', snapshot),
      model: 'suchak-grounded-local',
    };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const groundedData = snapshot.snapshotJson;
  const langInstruction =
    params.language === 'kn'
      ? 'Respond primarily in natural Kannada (ಕನ್ನಡ), keeping crop names and ₹/qtl numbers clear.'
      : params.language === 'hi'
      ? 'Respond primarily in natural Hindi (हिन्दी), keeping crop names and ₹/qtl numbers clear.'
      : 'Respond in English unless the user explicitly writes in Kannada or Hindi (match their language if they do).';

  const systemInstruction = `You are SUCHAK AI, the agricultural market intelligence assistant for Karnataka APMC markets.
${langInstruction}

STRICT GROUNDING RULES:
1. Answer ONLY from the verified SUCHAK backend data snapshot provided below. Never invent prices, markets, or statistics.
2. If a crop has 0 records (such as Areca Nut / record_count = 0), explicitly state that no market records are currently loaded in SUCHAK.
3. Always state the market name, date, price in ₹/Quintal, and clearly distinguish between Historical/Benchmark records, Forecast estimates (note "Experimental" if isExperimental is true), and Simulated scenarios.
4. For Supply-Demand alerts, clarify when demand is an estimated proxy rather than direct consumer offtake.
5. Keep answers concise, practical for Karnataka farmers and FPOs, and clearly structured.

SUCHAK LIVE DATABASE SNAPSHOT:
${groundedData}`;

  const historyLines = (params.history ?? [])
    .slice(-6)
    .map((h) => `${h.role === 'user' ? 'User' : 'SUCHAK AI'}: ${h.text}`)
    .join('\n');

  const prompt = historyLines
    ? `Previous conversation:\n${historyLines}\n\nCurrent User Question: ${params.message}`
    : params.message;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction,
    },
  });

  const reply = response.text?.trim();
  if (!reply) {
    throw new Error('Empty response received from Gemini model.');
  }

  return {
    reply,
    model: 'gemini-4-hydrogen',
  };
}

function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`>#]/g, '')
    .replace(/₹/g, 'Rupees ')
    .replace(/\/qtl/gi, ' per quintal')
    .replace(/\/qt/gi, ' per quintal')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 950);
}

export async function synthesizeSuchakSpeech(params: {
  text: string;
  language?: 'en' | 'kn' | 'hi';
}): Promise<{ audioBase64: string; mimeType: string; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      audioBase64: '',
      mimeType: '',
      model: 'browser-speech-fallback',
    };
  }

  const ttsAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const spokenText = cleanTextForSpeech(params.text);
  if (!spokenText) {
    throw new Error('No speakable text provided.');
  }

  const styleHint =
    params.language === 'kn'
      ? 'Warm, clear Kannada agricultural market advisor speaking naturally for farmers'
      : params.language === 'hi'
      ? 'Warm, clear Hindi agricultural market advisor speaking naturally for farmers'
      : 'Warm, clear Indian agricultural market intelligence advisor speaking crisply';

  const response = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: spokenText,
            speechMetadata: {
              style: styleHint,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
    },
  });

  const part = response.candidates?.[0]?.content?.parts?.[0];
  const audioBase64 = part?.inlineData?.data;
  const mimeType = part?.inlineData?.mimeType || 'audio/wav';

  if (!audioBase64) {
    throw new Error('Voice audio was not returned by the TTS model.');
  }

  return {
    audioBase64,
    mimeType,
    model: 'gemini-3.8-flash-lite-tts',
  };
}

