# BE-3 · Profil · Tekshiruv · Reja · Import

Kontrakt: [`docs/06_BACKEND_CONTRACT.md`](../../docs/06_BACKEND_CONTRACT.md) §6–§7. Qoidalar manbai — frontend `logic.js`; PHP natijasi u bilan **bir xil** (fixture bilan isbotlangan).

## Fayllar
| Fayl | Vazifa |
|---|---|
| `src/Plans/Evaluator.php` | `evaluate(program, profile)` — `done/needed/unknown` + `reasonCode` + `reason` (rus) + `source` |
| `src/Plans/Deadlines.php` | `deadlineFor` (open/closed/unknown/personal), `applicationState` (closed/open/not-open/unknown) |
| `src/Plans/PlanBuilder.php` | `createPlan`, `progress`, `nextDeadline`, `setManualMark`, `setPersonalDeadline`, `setUserSubmitted` (sof, DB'siz) |
| `src/Plans/{Profile,Plan}Repository.php`, `ProfileValidator.php` | DB (`profiles`, `plans`, `plan_marks`) |
| `src/Plans/Api.php` | HTTP'siz mantiq: `['status'=>int,'body'=>array]` qaytaradi |
| `src/Plans/Module.php` | marshrutlar (Core\Module) — `Api` ni `Core\Response` ga o'giradi |
| `migrations/003_plans.sql` | jadvallar |
| `tools/gen-fixtures.js` | `logic.js`/`data.js` → `tests/fixtures/evaluate-cases.json` |
| `../api.js` (ildiz) | frontend uchun fetch-klient (`QadamApi`) |

## Testlar
```bash
php backend/tests/Plans/run.php        # 230 tekshiruv: 51 holatli JS paritet + Api (profil/reja/import/xavfsizlik)
node --test backend/tests/Plans/       # api.js (7 test)
node backend/tools/gen-fixtures.js     # logic.js yoki data.js o'zgarsa — fixture'ni qayta generatsiya qiling va commit qiling
```

## Endpointlar
Muvaffaqiyat `{"data":…,"meta"?:…}`, xato `{"error":{"code","message","details"?}}` (message — rus tilida). Barcha `POST/PUT/DELETE` — `X-CSRF-Token` bilan.

| Endpoint | Auth | Izoh |
|---|---|---|
| `POST /api/evaluate` | ochiq | `{programId, cycle?, profile?}` → `{results[], summary}`. `profile` berilmasa va foydalanuvchi kirgan bo'lsa — saqlangan profil; aks holda bo'sh profil (hammasi `unknown`). Noma'lum dastur 404, `programId` yo'q 422 |
| `GET/PUT /api/profile` | kerak | `grade ∈ grade4\|grade9\|grade11\|graduate`; `schoolRecord/photo/certificate ∈ yes\|no`; `""`/`null` = ko'rsatilmagan; noto'g'ri → 422 `details.fields`. PUT to'liq almashtiradi. Eski `education` kaliti `grade` sifatida o'qiladi |
| `GET /api/plans` | kerak | foydalanuvchi rejalari, **joriy profil bilan qayta hisoblangan** |
| `PUT /api/plans/{key}` | kerak | `{programId, cycle?, goal?}` → upsert. `key = institutionId\|programId\|cycle` (URL-encode). Server kalitni qayta hisoblab tekshiradi (mos kelmasa 422). `goal` berilmasa saqlanadi, `null` tozalaydi (≤200 belgi) |
| `POST /api/plans/{key}/marks` | kerak | `{taskId, checked(bool), at?}`; `taskId` plan vazifalaridan biri bo'lishi shart (ixtiyoriy/`info` talablar vazifa emas) → 422 |
| `PUT /api/plans/{key}/personal-deadline` | kerak | `{taskId, date: "YYYY-MM-DD" \| null}`; mavjud bo'lmagan sana (2027-02-30) → 422 |
| `POST /api/plans/{key}/submitted` | kerak | `{checked}` — **foydalanuvchi belgisi**; `officialApplication.state` hamisha `not-integrated`; progressga ta'sir qilmaydi |
| `DELETE /api/plans/{key}` | kerak | reja va belgilarini o'chiradi |
| `POST /api/import/local-state` | kerak | `qadam.demo.v1` → `{imported:{profile,plans}, skipped[]}` |

Boshqa foydalanuvchining rejasi — **404** (403 emas): mavjudligi oshkor bo'lmaydi. Katalogdan yo'qolgan dastur rejasi ro'yxatda `unavailable:true` bilan keladi (belgilar saqlangan), o'zgartirish 404.

### curl (bitta origin, cookie jar)
```bash
J=/tmp/qadam.jar; B=http://127.0.0.1:8080
T=$(curl -s -c $J $B/api/auth/csrf | php -r 'echo json_decode(stream_get_contents(STDIN))->data->token;')
curl -s -b $J -c $J -H "X-CSRF-Token: $T" -H 'Content-Type: application/json' -d '{"email":"a@example.com","password":"correct horse 1"}' $B/api/auth/login
T=$(curl -s -b $J -c $J $B/api/auth/csrf | php -r 'echo json_decode(stream_get_contents(STDIN))->data->token;')   # sessiyadan keyin token yangilanadi
curl -s -b $J -H "X-CSRF-Token: $T" -H 'Content-Type: application/json' -X PUT -d '{"grade":"grade9","schoolRecord":"no"}' $B/api/profile
KEY=$(php -r 'echo rawurlencode("AL-01|AL-01:3910002|2027/2028");')
curl -s -b $J -H "X-CSRF-Token: $T" -H 'Content-Type: application/json' -X PUT -d '{"programId":"AL-01:3910002","cycle":"2027/2028"}' "$B/api/plans/$KEY"
curl -s -b $J -H "X-CSRF-Token: $T" -H 'Content-Type: application/json' -d '{"taskId":"entrance-test","checked":true}' "$B/api/plans/$KEY/marks"
curl -s -H 'Content-Type: application/json' -H "X-CSRF-Token: $T" -d '{"programId":"AL-01:3910002","profile":{"grade":"grade9"}}' $B/api/evaluate   # anonim ham
```

## AI-3 uchun: frontend'ga ulash (`app.js`)
1. `index.html` ga `<script src="api.js">` (`logic.js`/`data.js` dan keyin). Global: `QadamApi`.
2. **Rejim tanlash:** `const online = await QadamApi.health();` — `false` bo'lsa hech narsani o'zgartirmang: sayt avvalgidek `localStorage` (`qadam.demo.v1`) bilan ishlaydi. `health()` hech qachon rad etilmaydi. Boshqa metodlar faqat `QadamApi.QadamApiError` (`status`, `code`, `message`, `details`) bilan rad etiladi; `status === 0` — tarmoq.
3. **Kirish:** `await QadamApi.me()` (`null` = kirmagan). `login/register/logout` sessiyani almashtiradi. Anonim foydalanuvchi uchun `QadamApi.evaluate(...)` ham ishlaydi, ammo reja/profilni saqlash kirishni talab qiladi → 401 `unauthorized`.
4. **Birinchi kirishdan keyin:** `await QadamApi.importLocalState(localStorageStateObject)` (bir marta; takror yuborish xavfsiz). `skipped[]` ni ko'rsating: `ambiguous_program` — eski xaritada ko'p dasturli litsey (qaysi dastur ekani noma'lum, taxmin qilinmaydi: foydalanuvchi dasturni qayta tanlaydi), `institution_not_found` — eski demo ID.
5. **Rejalar:** `QadamApi.plans.put(QadamApi.planKey(program), {programId: program.id, cycle: program.admissionCycle})` → plan; keyin `mark/personalDeadline/submitted`. Javob har safar to'liq yangilangan plan (`QadamLogic.createPlan` bilan bir xil shakl) — qayta hisoblash shart emas.
6. **Muddat holatlari** (`task.deadline.state`) → UI `data-deadline-kind`:

   | server `deadline.state` | UI `deadlineKind` | Ko'rsatish |
   |---|---|---|
   | `open` | `confirmed` | «до {date}» |
   | `closed` | `closed` | «Приём закрыт» |
   | `unknown` (+ `archive`) | `unknown` (arxiv bo'lsa `archived` izoh bilan) | «Дата уточняется» (+ «архив 2026/2027: …») |
   | `personal` | — (alohida «Личный») | «Личный срок: {date}» |

   Ariza: `plan.application = {state, canApply, url, label}` — `closed` bo'lsa havola o'chiriladi; `url` faqat tasdiqlangan `https:`; yo'q bo'lsa «Адрес подачи уточняется».
7. `plan.userSubmitted` — foydalanuvchi belgisi («Отмечено вами»), `plan.officialApplication` — rasmiy holat (hozir `not-integrated`): ularni **bir xil ko'rsatmang**.
8. Server matnlarini (`reason`, `label`) faqat `textContent` bilan chiqaring (`innerHTML` emas).

## Eslatmalar / cheklovlar
- Katalog ma'lumoti `Qadam\Catalog\CatalogRepository` orqali (BE-2); BE-2 kelguncha testlarda stub.
- `Module.php` BE-1 Core imzolariga (`Request::user()/json()/param()`, `Response::json()/error()`, `Db::pdo()`) tayanadi — integratsiyada tekshiriladi. `Response::json()` ga to'liq `{"data":…}` tana beriladi (agar Core o'zi `data` ga o'rasa, `Module::send` ni moslashtirish kifoya).
- Sabab matnlari rus tilida va `logic.js` bilan so'zma-so'z bir xil; `logic.js` matni o'zgarsa — fixture'ni qayta generatsiya qiling.
