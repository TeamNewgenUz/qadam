# 07 · AI-yordamchi: qabul bo'yicha suhbat, AI-testlar, analitika (kontrakt)

Branch: `feat/ai-assistant` (bazasi `main` + `feat/practice-tests`). Backend — S-c41c (`backend/src/Ai/**`, `backend/src/Practice/**`, `backend/migrations/004_practice.sql`, testlar). UI — AI-agent (`ai.js`, `app.js` dagi AI bo'limi, `index.html`, `style.css`, `i18n.js`, `tests/ai*.test.js`).

## 0. Tamoyillar
- **AI ixtiyoriy.** Statik saytda (Vercel, backend yo'q) AI tugmalari o'rniga tushuntirish chiqadi: «ИИ-помощник работает, когда сайт запущен с сервером». **Analitika esa har doim ishlaydi** — brauzerdagi natijalardan (AI'siz, aniq hisob).
- **Kalitlar faqat serverda**: `backend/config.local.php` yoki muhit o'zgaruvchilari `OPENAI_API_KEY`, `GROQ_API_KEY`. Frontend kalitni hech qachon ko'rmaydi va yubormaydi.
- **Provayderlar:** `openai` (OpenAI Chat Completions) va `groq` (Groq, OpenAI bilan mos API). Foydalanuvchi UI da tanlaydi; tanlanmasa — server standarti.
- **Ishonchlilik:** AI javobi — maslahat. Kvota, muddat, talablar faqat katalogdan (server kontekstga qo'shadi); AI ularni o'ylab topmasligi tizim ko'rsatmasida yozilgan. UI har AI javobi ostida: «Ответ ИИ может содержать ошибки. Сверяйтесь с официальными источниками.»
- AI matni faqat `textContent` bilan chiqariladi (HTML/Markdown render qilinmaydi; qator ko'chishi `white-space: pre-wrap`).

## 1. Endpointlar
Muvaffaqiyat `{"data":…}`, xato `{"error":{"code","message","details"?}}` (`docs/06`). Hamma POST — `X-CSRF-Token` va `Content-Type: application/json` bilan (`api.js` o'zi qo'yadi).

### `GET /api/ai/status` (ochiq)
```json
{"data":{"enabled":true,"defaultProvider":"openai",
  "providers":[{"id":"openai","label":"OpenAI","model":"gpt-4.1-mini","configured":true},
               {"id":"groq","label":"Groq","model":"llama-3.3-70b-versatile","configured":false}],
  "limits":{"perHour":10,"signedIn":false}}}
```
`enabled=false` — hech bir provayder sozlanmagan (UI AI tugmalarini o'chiradi, sababini ko'rsatadi).

### `POST /api/ai/chat` (ochiq, limitli)
Kirish: `{messages:[{role:"user"|"assistant", content}], provider?, programId?, cycle?, lang?:"ru"|"uz"}` — ≤ 20 xabar, har biri ≤ 2000 belgi, oxirgisi `user`.
`programId` berilsa server katalogdan dastur (talablar, kvota, muddatlar, manbalar) va — foydalanuvchi kirgan bo'lsa — uning profili bo'yicha tekshiruv natijasini kontekstga qo'shadi.
Javob: `{reply, provider, model, context:{programId, programName, institutionName, cycle}|null}`.

### `POST /api/ai/practice/generate` (ochiq, limitli)
Kirish: `{track:"university"|"lyceum"|"presidential", subject (1–80 belgi, masalan "Математика"), count (3–10, standart 5), difficulty?:"easy"|"medium"|"hard", lang?:"ru"|"uz", provider?}`.
Javob:
```json
{"data":{"test":{"id":"ai-3f9a…","track":"lyceum","subject":"Математика","difficulty":"medium","lang":"ru",
  "title":"…","questions":[{"id":"q1","q":"…","options":["…","…","…","…"],"answer":2,"why":"…"}]},
  "provider":"openai","model":"gpt-4.1-mini"}}
```
Server tekshiradi: har savolda aynan 4 ta bo'sh bo'lmagan variant, `answer` 0–3, `q`/`why` bo'sh emas, uzunliklar cheklangan; yaroqsiz savollar tashlanadi, ≥ 3 ta qolmasa → 502 `ai_bad_output`. Javob kalitlari brauzerga keladi (mashq testi, imtihon emas).

### `POST /api/ai/analyze` (ochiq, limitli)
Kirish: `{results:[{testId, title?, track?, percent, correct, total, blocks:[{id, title?, correct, total}], takenAt}], goal?:{programId?, cycle?}, lang?, provider?}` — ≤ 50 natija.
Javob: `{summary, strengths:[string], weaknesses:[string], plan:[{step, why}], provider, model}` (ro'yxatlar ≤ 6 ta).

### `POST /api/practice/results` · `GET /api/practice/results` · `GET /api/practice/analytics` (kirish kerak)
- POST: bitta natija (`analyze` dagi element shakli) → saqlanadi; `{data:{result}}` 201. Bir xil `testId`+`takenAt` qayta yuborilsa dublikat bo'lmaydi.
- GET results: `{data:[result…]}` (yangilari birinchi, ≤ 200).
- GET analytics: AI'siz aniq hisob — §2.

## 2. Analitika formulasi (frontend va backend bir xil)
Kirish: natijalar ro'yxati. Chiqish:
```json
{"attempts":7,"averagePercent":64,"bestPercent":80,
 "byTest":[{"testId":"lyceum","title":"…","attempts":3,"best":80,"last":70,"first":50,"trend":20}],
 "weakBlocks":[{"testId":"lyceum","blockId":"math","title":"…","share":0.4,"correct":4,"total":10}],
 "strongBlocks":[…]}
```
- `trend` = `last − first` (bitta urinishda 0). `averagePercent` — butun songa yaxlitlangan o'rtacha.
- Bloklar har test bo'yicha **yig'indi**: `share = Σcorrect / Σtotal`. `weakBlocks` — `share < 0.6`, o'sish tartibida, ≤ 5; `strongBlocks` — `share ≥ 0.8`, kamayish tartibida, ≤ 5. Teng bo'lsa `testId`, keyin `blockId` bo'yicha.

## 3. Xatolar
| Holat | Kod |
|---|---|
| Provayder sozlanmagan / noma'lum `provider` | 503 `ai_unavailable` / 422 `validation_failed` |
| Provayder xatosi, tarmoq, timeout (30 s) | 502 `ai_upstream_error` |
| AI yaroqsiz JSON/test qaytardi | 502 `ai_bad_output` |
| Limit (soatiga: anonim 10, kirgan 60 — `ai.rate.anon`, `ai.rate.user`) | 429 `rate_limited` + `Retry-After` |
| Kirish noto'g'ri | 422 `validation_failed` (`details.fields`) |

## 4. Sozlash (`.env`)
Loyiha ildizida `.env` (gitignore'da, dev-router uni bermaydi; namuna — `.env.example`):
```bash
AI_PROVIDER=openai                 # yoki groq
OPENAI_API_KEY=sk-…
OPENAI_MODEL=gpt-4.1-mini
GROQ_API_KEY=gsk_…
GROQ_MODEL=llama-3.3-70b-versatile
```
Bitta provayder yetarli. Haqiqiy muhit o'zgaruvchisi `.env` dan ustun; `backend/config.local.php` (`ai.openai.key`, `ai.groq.key`, `ai.*.model`, `ai.default`) hammasidan ustun. Model nomlari — sozlanadigan standartlar.
