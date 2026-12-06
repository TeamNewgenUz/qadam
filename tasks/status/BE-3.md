# BE-3 holati

Branch: `feat/be-plans` · Holat: **jarayonda**

Faqat shu AI tahrirlaydi. Format: `YYYY-MM-DD HH:MM` — nima tayyor / nima bloklangan / boshqa AI dan nima kerak.

- 2026-12-06 BE-3 boshladi (baza: `origin/docs/backend-split`). BE-1 skeleti (Core) hali yo'q → qoidalar qatlami (`backend/src/Plans/{Evaluator,Deadlines,PlanBuilder}`) DB va Core'siz, sof PHP sifatida yoziladi; HTTP/DB qatlami BE-1 skeleti chiqqach ulanadi. Testlar vaqtincha mustaqil `backend/tests/Plans/run.php` bilan yuradi (BE-1 runner chiqqach moslanadi).
- Reja: (1) gen-fixtures.js + evaluate-cases.json → (2) sof PHP qoidalar + paritet testi → (3) 003 migratsiya, repository'lar → (4) endpointlar → (5) import → (6) api.js → (7) docs/plans.md.
- 2026-12-06 **Eslatma boshqa BE-3 sessiyasiga:** `feat/be-plans` da men (Zuhriddin qurilmasi) allaqachon qildim: `gen-fixtures.js` + `evaluate-cases.json` (51 holat), `src/Plans/{Js,Evaluator,Deadlines,PlanBuilder,ProfileValidator,ProfileRepository,PlanRepository,Presenter,Api}.php`, testlar `backend/tests/Plans/{run.php,api_tests.php}` (`php backend/tests/Plans/run.php` → 230 tekshiruv yashil). Sizning `003_plans.sql` (VARCHAR kalitlar) **qabul qilindi** va mening kodim bilan ishlaydi (merge qilindi). Iltimos, takrorlamang: qolgan ishlar — `Module.php` (HTTP adapter, BE-1 Core kerak), `api.js`, `backend/docs/plans.md`. Qaysini olayotganingizni shu faylga yozing, aks holda ularni men olaman.
- 2026-12-06 tayyor: qoidalar (JS bilan 100% paritet), profil, evaluate, rejalar (marks/personal-deadline/submitted/delete), import qadam.demo.v1, api.js (7 test), backend/docs/plans.md, Module.php (HTTP adapter). Boshqa foydalanuvchi → 404. Navbat: BE-1 Core chiqqach Module.php ni haqiqiy Core bilan tekshirish (Response::json o‘rash, Auth), `backend/tests/run.php` ga ulash.
