# Umumiy reja

Holatlar: `bo'sh` · `jarayonda` · `bajarildi` · `bloklangan`

> Qadam MVP: ish tartibi — [START_HERE.md](START_HERE.md). Bu faylni faqat AI-3 (Codex) yangilaydi.

| ID | Vazifa | Kim | Holat | Fayllar/papka | Izoh |
|----|--------|-----|-------|---------------|------|
| T1 | Loyiha maqsadi va yo'nalishini belgilash (qadam) | Qurilma-1 | bajarildi | PLAN.md, docs/ | Maqsad pastda; TZ `docs/Qadam_TZ.md` |
| T2 | Katalog ma'lumoti va qoidalar: `akademik_litseylar_uz.json` → `data.js`, `logic.js` | AI-2 | bajarildi | data.js, logic.js · branch `feat/data` | `tasks/AI-2_DATA.md` |
| T3 | Interfeys: katalog, profil, tekshiruv, reja ekranlari | AI-1 | bajarildi | index.html, style.css, assets/ · branch `feat/ui` | `tasks/AI-1_UI.md` |
| T4 | `mvp/base` tayyorlash va kontraktni qotirish | AI-3 | bajarildi | mvp/base · barcha boshlang'ich fayllar | `tasks/AI-3_CODEX_INTEGRATION.md`; T2 va T3 shuni kutadi |
| T5 | Integratsiya: katalog, profil, tekshiruv, reja va README | AI-3 | bajarildi | app.js, README.md · `main` | [PR #3](https://github.com/baxromovsalohiddin/qadam/pull/3) `main` ga qo‘shildi (`5ea414d`). 360/390 px va saqlash xatolari tekshirildi. Jamoaning ikki ishtirokchisi bilan jonli demo alohida qolgan. |

## Maqsad

Qadam — hackathon uchun ishlaydigan veb-demo. Abituriyent muassasa va dasturni tanlaydi, talablarni va ularning manbalarini ko'radi, o'z profili bilan solishtiradi, reja yaratadi va progressni brauzerda saqlaydi. Katalogda uch yo'nalish: akademik litseylar (haqiqiy ma'lumot), prezident maktablari va universitetlar (belgilangan demo-kartochkalar). Hajm va chegaralar: [docs/01_SCOPE.md](docs/01_SCOPE.md).
