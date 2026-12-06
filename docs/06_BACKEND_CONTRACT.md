# 06 · Backend (PHP) — umumiy kontrakt

> Qadam MVP frontend'i (statik sayt, `localStorage`) **ishlashda qoladi**. Backend — qo'shimcha qatlam: hisob, serverda saqlash, katalog API. Frontend `/api/health` javob bermasa, avvalgidek brauzer rejimida ishlaydi. Bu fayl 3 ta backend AI (BE-1, BE-2, BE-3) uchun **yagona kontrakt**; uni faqat **BE-1** o'zgartiradi, qolganlar bilan kelishib. `docs/01–05` (frontend/data kontrakti) o'zgarmaydi va bu yerda ham amal qiladi.

## 1. Texnologiya (qat'iy)
- **PHP 8.1+** (lokal: 8.4), **Composer yo'q**, tashqi paket yo'q. Faqat: `pdo_sqlite`, `json`, `mbstring`, `sodium` ixtiyoriy.
- **DB: SQLite** (`backend/storage/qadam.sqlite`, gitignore). DDL SQLite **va** MySQL 8 da ishlaydigan oddiy SQL bo'lsin (`INTEGER PRIMARY KEY AUTOINCREMENT` o'rniga `TEXT` kalitlar yoki `INTEGER PRIMARY KEY`; `JSON` ustunlari `TEXT` da JSON-string).
- Framework yo'q: o'z mini-router, PSR-4 uslubidagi qo'lda autoloader (`backend/src/autoload.php`), namespace `Qadam\`.
- Ishga tushirish (bitta origin, CORS kerak emas):
  ```bash
  php backend/bin/migrate.php && php backend/bin/import-catalog.php
  php -S 127.0.0.1:8080 -t . backend/dev-router.php      # statik sayt + /api/*
  php backend/tests/run.php                               # hamma backend testlari
  ```
- Maxfiy narsalar (`backend/config.local.php`, `.env`, `storage/`) **commit qilinmaydi**.

## 2. Papka egaligi (ikki AI bitta faylga yozmaydi)

| Papka/fayl | Egasi |
|---|---|
| `backend/public/index.php`, `backend/dev-router.php`, `backend/src/autoload.php`, `backend/src/Core/**`, `backend/src/Auth/**`, `backend/config.php`, `backend/bin/migrate.php`, `backend/migrations/001_*.sql`, `backend/tests/run.php`, `backend/tests/TestCase.php`, `backend/tests/Core/**`, `backend/tests/Auth/**`, `backend/README.md`, `.gitignore` | **BE-1** |
| `backend/src/Catalog/**`, `backend/bin/import-catalog.php`, `backend/migrations/002_*.sql`, `backend/tests/Catalog/**`, `backend/tests/fixtures/catalog-*.json`, `backend/docs/catalog.md` | **BE-2** |
| `backend/src/Plans/**` (Profile, Evaluate, Plans, Import), `backend/migrations/003_*.sql`, `backend/tests/Plans/**`, `backend/tests/fixtures/evaluate-*.json`, `backend/tools/gen-fixtures.js`, `backend/docs/plans.md`, `api.js` (ildizda, frontend uchun fetch-klient) | **BE-3** |
| `index.html`, `style.css`, `assets/` | AI-1 (tegmang) |
| `data.js`, `logic.js` (+ `tests/data-logic.test.js`) | AI-2 (tegmang; BE-2/BE-3 ularni **o'qiydi**, qoidalar manbai) |
| `app.js`, `README.md` (ildiz), `PLAN.md`, `LOG.md` | AI-3 (frontend'ni backend'ga ulashni AI-3 qiladi; BE-3 `api.js` va `backend/docs/plans.md` da yo'riqnoma beradi) |

## 3. Modul interfeysi
Har modul o'z marshrutlarini `routes()` orqali beradi; `public/index.php` ularni yig'adi (BE-1 yozadi, `Catalog\Module`, `Plans\Module` klasslari mavjud bo'lsa avtomatik ulanadi).

```php
namespace Qadam\Core;
interface Module { public static function routes(): array; }
// route = [method, pattern, callable(Request $r): Response]; pattern: '/api/catalog/institutions/{id}'
// {id} — [^/]+ ; query: $r->query('q'); json body: $r->json(); yo'l parametri: $r->param('id')
// $r->user(): ?array  (['id'=>int,'email'=>string,'name'=>?string]) — BE-1 Auth middleware to'ldiradi
// Response::json(array $data, int $status = 200) | Response::error(string $code, string $message, int $status, array $details = [])
```
`Qadam\Core\Db::pdo(): \PDO` (singleton, `ERRMODE_EXCEPTION`, `PRAGMA foreign_keys=ON`). `Qadam\Core\Config::get('key', $default)`.

BE-3 katalogga **faqat** interfeys orqali kiradi (BE-2 amalga oshiradi):
```php
namespace Qadam\Catalog;
interface CatalogRepository {
  /** normallashgan dastur (docs/05 §2.1 + data.js maydonlari) yoki null. $cycle null => '2026/2027' (katalog sikli). */
  public function findProgram(string $programId, ?string $cycle = null): ?array;
  public function findInstitution(string $id): ?array;
}
// qurilishi: Qadam\Catalog\Module::repository(): CatalogRepository   (BE-3 testlarda stub bilan almashtiradi)
```

## 4. HTTP qoidalari
- Hamma javob `application/json; charset=utf-8`. Muvaffaqiyat: `{"data": …, "meta": {…}?}`. Xato: `{"error": {"code": "snake_case", "message": "ruscha matn", "details": {…}?}}`. Kodlar: 400 `bad_request`, 401 `unauthorized`, 403 `csrf_failed`/`forbidden`, 404 `not_found`, 405 `method_not_allowed`, 409 `conflict`, 422 `validation_failed`, 429 `rate_limited`, 500 `server_error` (ichki tafsilot javobda **yo'q**, logga yoziladi).
- `message` — foydalanuvchiga ko'rinadigan matn: **rus tilida** (frontend shunday). `code` — mashina uchun.
- Xavfsizlik: hamma SQL — prepared statements; chiqishda `JSON_UNESCAPED_UNICODE` (o'zbek apostroflari saqlansin), HTML yo'q; `X-Content-Type-Options: nosniff`; faqat `https:` havolalar (`data.js: safeHttpsUrl` bilan bir xil qoida); body ≤ 256 KB.
- Auth: PHP sessiyasi (cookie `qadam_sid`, `HttpOnly`, `SameSite=Lax`, `Secure` — HTTPS da). POST/PUT/PATCH/DELETE uchun `X-CSRF-Token` majburiy (`GET /api/auth/csrf` beradi). Himoyalangan marshrutlar anonim bo'lsa → 401. Katalog va `evaluate` — ochiq (anonim ham).
- Vaqt: ISO-8601 UTC (`2026-12-06T10:00:00Z`); sanalar `YYYY-MM-DD`.

## 5. DB sxemasi (DDL — har bir AI faqat o'z migratsiyasini yozadi; nomlar shu yerda qotirilgan)

```sql
-- 001_core.sql (BE-1)
users(id INTEGER PK, email TEXT UNIQUE NOT NULL, name TEXT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL, last_login_at TEXT NULL)
rate_limits(key TEXT PK, hits INTEGER NOT NULL, window_start INTEGER NOT NULL)
schema_migrations(version TEXT PK, applied_at TEXT NOT NULL)

-- 002_catalog.sql (BE-2)
institutions(id TEXT PK, category TEXT NOT NULL, data_mode TEXT NOT NULL, name TEXT NOT NULL, region TEXT NULL, city TEXT NULL,
             attached_to TEXT NULL, website_university TEXT NULL, website_lyceum TEXT NULL, payload TEXT NOT NULL /*to'liq normallashgan JSON*/, sort INTEGER NOT NULL)
programs(id TEXT PK, institution_id TEXT NOT NULL REFERENCES institutions(id), code TEXT NOT NULL, name TEXT NOT NULL,
         admission_cycle TEXT NOT NULL, quota_total INTEGER NULL, payload TEXT NOT NULL)
catalog_meta(key TEXT PK, value TEXT NOT NULL)          -- imported_at, source_sha256, counts, skipped (JSON)
-- indekslar: institutions(category, region), programs(institution_id)

-- 003_plans.sql (BE-3)
profiles(user_id INTEGER PK REFERENCES users(id) ON DELETE CASCADE, grade TEXT NULL, school_record TEXT NULL, photo TEXT NULL, certificate TEXT NULL, updated_at TEXT NOT NULL)
plans(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, plan_key TEXT NOT NULL, institution_id TEXT NOT NULL, program_id TEXT NOT NULL, cycle TEXT NOT NULL,
      goal TEXT NULL, user_submitted_at TEXT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, plan_key))
plan_marks(user_id INTEGER NOT NULL, plan_key TEXT NOT NULL, task_id TEXT NOT NULL, checked INTEGER NOT NULL DEFAULT 1, checked_at TEXT NULL,
           personal_deadline TEXT NULL, PRIMARY KEY (user_id, plan_key, task_id),
           FOREIGN KEY (user_id, plan_key) REFERENCES plans(user_id, plan_key) ON DELETE CASCADE)
```
`plans.program_id` — katalogga FK **yo'q** (katalog qayta import qilinishi mumkin). Tartib: 001 → 002 → 003 (raqam bo'yicha), yangi migratsiya raqami o'z egasida.

## 6. API (yo'llar va shakllar qotirilgan)

**BE-1 · Auth/Core**
| Metod yo'l | Tana → javob `data` |
|---|---|
| `GET /api/health` | `{status:"ok", time, db:true, catalog:{loaded:bool}}` (ochiq) |
| `GET /api/auth/csrf` | `{token}` |
| `POST /api/auth/register` | `{email, password (≥10), name?}` → `{user}` 201; takror email → 409 `conflict` |
| `POST /api/auth/login` | `{email, password}` → `{user}`; noto'g'ri → 401 (xabar email/parolni ajratmaydi); 5 urinish/15 daq/IP+email → 429 |
| `POST /api/auth/logout` | → `{}`; `GET /api/auth/me` → `{user}` yoki 401 |

**BE-2 · Katalog** (ochiq; shakl = `data.js` normallashgan karta, `docs/05_CONTRACT_FREEZE.md` §2; maydon nomlari bir xil)
| Metod yo'l | Javob |
|---|---|
| `GET /api/catalog/meta` | `{cycle:"2026/2027", nextCycle:"2027/2028", counts:{lyceum,presidential,university}, stats:{loadedLyceums:69,programs:259,skipped:0}, importedAt, confidenceLegend}` |
| `GET /api/catalog/institutions?category=&region=&q=&mode=catalog\|demo&page=1&limit=24` | `data:[to'liq karta, programs[] bilan]`, `meta:{total,page,limit}`; filtr = `QadamData.filterInstitutions` semantikasi (AND; registrsiz; `‘ʻ’ʼ'` bir xil) |
| `GET /api/catalog/institutions/{id}` | to'liq karta (programs[] bilan) yoki 404 |
| `GET /api/catalog/programs/{programId}?cycle=` | dastur; `cycle=2027/2028` → `QadamData.programForCycle` semantikasi (kvota `null`, `previousQuota`, arxiv sanalar `archivedDeadlines`) |
| `GET /api/catalog/regions?category=` | `["Toshkent shahri", …]` |
`programId` yo'lda `:` bo'lishi mumkin (`AL-01:3940000:ingliz-tili`) — router `{id}` ni URL-decode qilib oladi.

**BE-3 · Profil/Reja/Tekshiruv**
| Metod yo'l | Tana → javob |
|---|---|
| `POST /api/evaluate` (ochiq) | `{programId, cycle?, profile:{grade,schoolRecord,photo,certificate}}` → `{results:[{id,field,accepted,label,status,reason,reasonCode,source}], summary:{done,needed,unknown,total,emptyProfile}}`; `status ∈ done\|needed\|unknown` |
| `GET /api/profile` · `PUT /api/profile` (auth) | `{grade,schoolRecord,photo,certificate}`; qiymatlar `grade4\|grade9\|grade11\|graduate` / `yes\|no\|""`; noto'g'ri → 422 |
| `GET /api/plans` (auth) | `data:[plan…]` — har biri `QadamLogic.createPlan` shaklida (`key, institutionId, programId, cycle, tasks[], progress, nextDeadline, application, userSubmitted, officialApplication`), profil bo'yicha qayta hisoblangan |
| `PUT /api/plans/{key}` (auth) | `{programId, cycle?, goal?}` → plan (upsert; qayta chaqiruv dublikat bermaydi; `key = institutionId|programId|cycle`, URL-encode) |
| `POST /api/plans/{key}/marks` | `{taskId, checked, at?}` → plan; `PUT /api/plans/{key}/personal-deadline` `{taskId, date\|null}`; `POST /api/plans/{key}/submitted` `{checked}` (foydalanuvchi belgisi; **rasmiy holatni o'zgartirmaydi**); `DELETE /api/plans/{key}` |
| `POST /api/import/local-state` (auth) | `qadam.demo.v1` tuzilmasi `{profile, selected, plans:{<institutionId>: {reqId: bool}}}` → `{imported:{profile:bool, plans:n}, skipped:[{reason}]}`; bir marta yuborish xavfsiz (idempotent) |

## 7. Hisoblash qoidalari (BE-3 PHP'ga ko'chiradi — manba: `logic.js`, `docs/03_CONTRACT.md`)
Statuslar, sabablar (`reasonCode`), muddat holatlari, ariza holati, reja (vazifa ID = talab ID, qo'lda belgi alohida maydon, ixtiyoriy talab vazifa emas, arxiv sana faol emas, `userSubmitted` ≠ rasmiy) — **`logic.js` bilan bir xil natija**. Kafolat: `backend/tools/gen-fixtures.js` (Node) `logic.js`/`data.js` dan `backend/tests/fixtures/evaluate-cases.json` (≥40 holat: kirish → kutilgan natija) hosil qiladi; PHP testlari shu faylni o'qib solishtiradi. `logic.js`/`data.js` o'zgarsa, fixture qayta generatsiya qilinadi.

## 8. Qabul mezonlari (integratsiya)
1. Sovuq boshlanish: `migrate` → `import-catalog` → server → `GET /api/health` 200, `catalog.loaded=true`.
2. Katalog: 69 litsey / 259 dastur; `AL-01:3940000:ingliz-tili` kvota 52; kvota `0` saqlanadi; `null` → `null`; ikki muassasada bir xil kod — turli ID; apostrofli qidiruv ishlaydi; demo yozuvlar `dataMode:"demo"`.
3. Auth: ro'yxatdan o'tish → login → `me` → logout; CSRF'siz POST → 403; 6-urinishda 429; parol hech qachon javob/logda yo'q.
4. Evaluate/plan: JS fixture'lar bilan 100% mos; plan qayta yaratilganda belgilar saqlanadi, dublikat yo'q; boshqa foydalanuvchi plan'ini ko'rib/o'zgartirib bo'lmaydi (404, 403 emas — mavjudligi oshkor bo'lmasin).
5. Import: `qadam.demo.v1` (eski `plans[institutionId]` xaritasi bilan) kiritiladi, ikkinchi marta yuborish dublikat bermaydi.
6. `php backend/tests/run.php` — yashil; `php -l` hamma `.php` da toza.
7. Frontend `api.js` orqali ulanadi (AI-3), backend o'chiq bo'lsa — eski brauzer rejimi.
