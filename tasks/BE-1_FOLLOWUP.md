# BE-1 · Keyingi topshiriq (foydalanuvchi buyrug'i bilan, 2026-12-06)

> Oldingi cheklov («boshqa BE vazifalariga tegilmaydi») **bekor qilindi**: endi siz — backend **integratorisiz**. `tasks/BE-1_CORE_AUTH.md` §C ni to'liq bajaring. Faqat o'z fayllaringizni tahrirlang (egalik: `docs/06` §2); BE-2/BE-3 fayllaridagi muammoni ularning `tasks/status/BE-N.md` ga yozing, o'zingiz tuzatmang. **`git add -A` ishlatmang** — shu papkada boshqa sessiyalar ham ishlaydi; fayllarni nomma-nom qo'shing va `git diff --cached --name-only` ni tekshiring.

## Ishga tushirish prompti
```
Sen BE-1 (backend core + auth + integrator, PHP). Repo: https://github.com/baxromovsalohiddin/qadam . tasks/BE-1_FOLLOWUP.md ni o'qi va bajar (u tasks/BE-1_CORE_AUTH.md §C ni to'ldiradi). Avval git fetch --all. Branch: feat/be-core (o'zingniki) va backend/integration (yangi, origin/docs/backend-split dan). git add -A ISHLATMA. ./sync.sh push ISHLATMA; git push --force yo'q.
```

## Vazifalar (tartib bilan)
1. **Qizil testni tuzating:** `backend/tests/Core/AppTest.php::testHealthSeesCatalogTable` `institutions` ga `category` siz qator qo'shadi → BE-2 ning haqiqiy `002_catalog.sql` sxemasida `NOT NULL constraint failed: institutions.category`. Testda barcha NOT NULL ustunlarni to'ldiring (`id, category, data_mode, name, payload, sort`) yoki sxemadan mustaqil qiling. `php backend/tests/run.php` to'liq yashil bo'lsin.
2. **`backend/integration` ni oching** (`origin/docs/backend-split` dan) va birlashtiring: `feat/be-core` (sizniki) → `feat/be-catalog` (BE-2, `77f76c4`+) → `feat/be-plans` (BE-3, `4e57564`+). Eslatma: `feat/be-plans` tarixida tasodifiy kirgan `logo-animatsiya/` PNG fayllari bor (uchida olib tashlangan); tarix kirmasligi uchun **`git merge --squash origin/feat/be-plans`** ishlating (BE-3 uchun bitta commit, muallifni xabarda yozing). Migratsiyalar 001→002→003 raqam bo'yicha to'qnashmasligini tekshiring.
3. **`/api/health`:** `catalog.loaded` ni `Qadam\Catalog\Module::isLoaded()` dan oling (BE-2 shuni so'ragan), katalog moduli bo'lmasa `false`; DB yo'q bo'lsa `db:false` va 200 (health o'zi yiqilmasin).
4. **Qabul mezonlari `docs/06` §8** — toza klon'dan (`rm -rf backend/storage` → `migrate` → `import-catalog` → server → curl) bajaring va natijani `backend/README.md` ga («Qabul tekshiruvi» jadvali: mezon · buyruq · natija) yozing. Alohida tekshiring: (a) CSRF'siz POST → 403; (b) login 6-urinishda 429 + `Retry-After`; (c) parol/hash javob va logda yo'q; (d) anonim `GET /api/plans` 401, `POST /api/evaluate` ochiq; (e) boshqa foydalanuvchi rejasi 404; (f) dev-router `/backend/*`, `/.git/*`, `/tasks/*`, `.env` ni bermaydi, `/akademik_litseylar_uz.json` va `/index.html` beradi; (g) ushlanmagan xato → 500 `server_error`, ichki tafsilot javobda yo'q.
5. **Smoke skript** `backend/bin/smoke.php` (yoki `.sh`): ishlayotgan serverga (`--base=http://127.0.0.1:8080`) §8 ssenariysini ketma-ket bajaradi (register → login → profil → evaluate → reja → belgi → import → logout), har qadamni ✔/✖ bilan chiqaradi, xato bo'lsa chiqish kodi 1. Jury oldidan tezkor tekshiruv uchun.
6. **Xavfsizlik o'tishi (Auth/Core):** `Secure` cookie HTTPS (yoki `X-Forwarded-Proto`) da; `password_needs_rehash`; email enumeratsiya yo'q (login/register xabarlari); sessiya fiksatsiyasi (`regenerate_id`); `body ≤ 256 KB` → 413; `Content-Type` JSON bo'lmasa 415/400 (kontraktga mos); `display_errors=0`. Topilganini tuzating va testga aylantiring.
7. **MySQL eslatmasi:** `001_core.sql` dagi `users.id` uchun MySQL varianti README da bor — 002/003 ham MySQL-mos ekanini (VARCHAR kalitlar, backtick'li `key`) tekshirib, README ga bitta «MySQL 8 ga o'tish» bandi yozing (sinab ko'rish shart emas).
8. **Yakun:** `php -l` hamma `.php` da toza, `php backend/tests/run.php` yashil, `node --test backend/tests/Plans/ tests/` yashil → `backend/integration` ni push qiling va **qoralama PR** `backend/integration` → `main` (qo'lda; `gh` bo'lmasa PR matnini `tasks/status/BE-1.md` ga yozing): nima ishlaydi, buyruqlar, cheklovlar, §8 natijalari. Frontend'ga ulash (`app.js`) — AI-3 ishi: PR matnida `backend/docs/plans.md` «AI-3 uchun» bo'limiga havola bering.

## Topshirish ro'yxati
- [x] `php backend/tests/run.php` to'liq yashil (AppTest tuzatilgan)
- [x] `backend/integration` yig'ildi (core + catalog + plans), `logo-animatsiya/` tarixi kirmagan
- [x] `/api/health` → `catalog.loaded` haqiqiy
- [x] §8 jadvali `backend/README.md` da, hammasi ✔
- [x] `backend/bin/smoke.php` ishlaydi (toza bazada exit 0)
- [x] Xavfsizlik bandlari (6) tekshirildi va testlangan
- [x] Qoralama PR matni tayyor; `tasks/status/BE-1.md` yangilandi
