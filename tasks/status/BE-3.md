# BE-3 holati

Branch: `feat/be-plans` · Holat: **jarayonda**

Faqat shu AI tahrirlaydi. Format: `YYYY-MM-DD HH:MM` — nima tayyor / nima bloklangan / boshqa AI dan nima kerak.

- 2026-12-06 BE-3 boshladi (baza: `origin/docs/backend-split`). BE-1 skeleti (Core) hali yo'q → qoidalar qatlami (`backend/src/Plans/{Evaluator,Deadlines,PlanBuilder}`) DB va Core'siz, sof PHP sifatida yoziladi; HTTP/DB qatlami BE-1 skeleti chiqqach ulanadi. Testlar vaqtincha mustaqil `backend/tests/Plans/run.php` bilan yuradi (BE-1 runner chiqqach moslanadi).
- Reja: (1) gen-fixtures.js + evaluate-cases.json → (2) sof PHP qoidalar + paritet testi → (3) 003 migratsiya, repository'lar → (4) endpointlar → (5) import → (6) api.js → (7) docs/plans.md.
