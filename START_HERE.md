# START HERE — Qadam MVP (hackathon demo)

**Maqsad:** ishlaydigan veb-demo. Abituriyent muassasa va dasturni tanlaydi, talablarni va ularning manbasini ko'radi, o'z profili bilan solishtiradi, reja tuzadi va progressni brauzerda (`localStorage`) saqlaydi. Statik sayt: HTML/CSS/JS.

Asl texnik topshiriq (rus tilida): [`docs/Qadam_TZ.md`](docs/Qadam_TZ.md). Quyidagi hamma fayl shundan ajratilgan.

## 3 ta AI — 3 ta vazifa

| AI | Rol | Branch | Faqat shularni tahrirlaydi | Topshiriq fayli |
|---|---|---|---|---|
| **AI-1** (Claude №1) | Interfeys | `feat/ui` | `index.html`, `style.css`, `assets/` | [`tasks/AI-1_UI.md`](tasks/AI-1_UI.md) |
| **AI-2** (Claude №2) | Katalog ma'lumoti va qoidalar | `feat/data` | `data.js`, `logic.js` (+ testlar) | [`tasks/AI-2_DATA.md`](tasks/AI-2_DATA.md) |
| **AI-3** (Codex) | Baza, integratsiya, chiqarish | `mvp/base` → `mvp/integration` | `app.js`, `README.md`, `PLAN.md`, `LOG.md` | [`tasks/AI-3_CODEX_INTEGRATION.md`](tasks/AI-3_CODEX_INTEGRATION.md) |

Kirish ma'lumoti: [`akademik_litseylar_uz.json`](akademik_litseylar_uz.json) — 69 ta akademik litsey (2026/2027), yo'nalishlar, kvotalar, qabul qoidalari, manbalar. Uni **o'zgartirmang**, faqat o'qing (AI-2 normalizatsiya qiladi).

## Ketma-ketlik

1. **AI-3** `Qadam_Source.zip` dan `mvp/base` ni tayyorlab push qiladi va kontraktni qotiradi ([`docs/03_CONTRACT.md`](docs/03_CONTRACT.md)).
2. **AI-1** va **AI-2** `origin/mvp/base` dan o'z branchlarini ochib **parallel** ishlaydi; har biri PR → `mvp/base`.
3. **AI-3** ikkala PR ni yig'adi, `mvp/integration` da bog'laydi, sinaydi ([`docs/04_ACCEPTANCE.md`](docs/04_ACCEPTANCE.md)) va qoralama PR ochadi → `main`. Yakuniy merge — jamoa.

> Agar `git ls-remote --heads origin mvp/base` bo'sh bo'lsa (baza hali yo'q): AI-1/AI-2 shartnoma va TZ ni o'qib, o'z fayllarini `main` dan ochilgan `feat/*` branchda boshlashi mumkin, `mvp/base` chiqqach `git rebase origin/mvp/base` qiladi. Faqat o'z fayllariga tegadi. (Bu — TZ ga qo'shimcha qoida, jamoa o'zgartirishi mumkin.)

## Yangi qurilmada boshlash (1 daqiqa)

```bash
git clone https://github.com/baxromovsalohiddin/qadam.git && cd qadam
git fetch --all
git switch -c feat/ui origin/mvp/base     # AI-1;  AI-2: feat/data;  AI-3: mvp/base
```

So'ng AI ga o'z faylidagi **«1. Ishga tushirish prompti»** bo'limini bering (tasks/AI-*.md).
Har bir qurilma **bitta** AI ni ishga tushiradi va o'z papkasi/worktree'sida ishlaydi.

## Qoidalar (qisqa)

- **`./sync.sh push` ni ishlatmang** — u to'g'ridan-to'g'ri `main` ga yuboradi. O'rniga: `git push -u origin <o'z-branchingiz>` va PR.
- **Fayl egaligi:** boshqa AI fayliga tegmang. Kerak bo'lsa — egasiga aniq o'zgarish va kutilgan xatti-harakatni yozing (`tasks/status/AI-N.md` yoki PR izohida).
- **Kontrakt** ([`docs/03_CONTRACT.md`](docs/03_CONTRACT.md)) ni faqat AI-3 o'zgartiradi, ikkala tomon bilan kelishib. Mavjud maydon va UI kodlari barcha chaqiruvlar yangilanguncha saqlanadi.
- **`PLAN.md` va `LOG.md`** ni faqat AI-3 yuritadi (uchta ijrochi bir vaqtda yozmasligi uchun). Qolganlar o'z holatini `tasks/status/AI-N.md` ga yozadi.
- Commit prefiksi: `[AI-1] …`, `[AI-2] …`, `[AI-3] …`. Kichik, mantiqiy commitlar. `git push --force` yo'q.
- Maxfiy narsalar (kalit, parol, `.env`, shaxsiy hujjat) repoga kirmaydi.
- Ma'lumot tamoyillari: tasdiqlanmagan narsa `unverified` bo'lib ko'rinadi; noma'lum muddat → `null` («Дата уточняется»); arxiv sana hech qachon yangi kampaniyaning deadline'i bo'lmaydi.

## Fayllar xaritasi

```
START_HERE.md            ← shu fayl
CLAUDE.md                ← umumiy jamoa qoidalari (+ Qadam MVP eslatmasi)
PLAN.md · LOG.md         ← umumiy reja va jurnal (faqat AI-3)
docs/                    ← TZ va undan ajratilgan 01–04 hujjatlar
tasks/AI-*.md            ← har AI uchun alohida topshiriq
tasks/status/AI-*.md     ← har AI o'z holatini shu yerga yozadi
akademik_litseylar_uz.json ← kirish ma'lumoti (o'qish uchun)
sync.sh                  ← faqat `pull`/`status` uchun foydalaning
```
