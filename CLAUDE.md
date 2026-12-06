# Jamoa qoidalari (3 ta qurilma, 3 ta Claude)

> **Qadam MVP (hackathon) uchun:** avval [`START_HERE.md`](START_HERE.md) ni o'qing. U yerdagi branch/PR tartibi quyidagi umumiy qoidalardan **ustun**: `./sync.sh push` (to'g'ridan-to'g'ri `main`) ishlatilmaydi; `PLAN.md`/`LOG.md` ni faqat AI-3 yuritadi, qolganlar `tasks/status/AI-N.md` ga yozadi.

Bu repo — barcha Claude sessiyalarining yagona umumiy joyi. Hamma ish va reja shu yerda yuradi.
Repo: https://github.com/baxromovsalohiddin/qadam.git (branch: `main`)

## Har bir sessiya shularni qiladi

1. **Ish boshlashdan oldin:** `./sync.sh pull` — yangilikni oling, so'ng `PLAN.md` va `LOG.md` ni o'qing.
2. **Vazifa olish:** `PLAN.md` da bo'sh vazifani toping, "Kim" ustuniga o'z nomingizni yozing, holatini `jarayonda` qiling va darhol push qiling (`./sync.sh push "vazifa olindi: T3"`). Boshqa birov olgan vazifani olmang.
3. **Ish davomida:** har bir mantiqiy qadamdan keyin commit + push (`./sync.sh push "nima qilindi"`). Katta ishni to'plab turmang.
4. **Tugatgach:** `PLAN.md` da holatni `bajarildi` qiling, `LOG.md` ga 1–2 qator yozing, push qiling.
5. **Tez-tez tekshiring:** yangi vazifa boshlashdan oldin va uzoq ish orasida `./sync.sh pull` qiling — boshqa qurilmalar nima qilganini ko'ring.

## Ziddiyatdan qochish

- Bir fayl — bir vaqtda bitta sessiya. Vazifa qaysi fayl/papka bilan ishlashini `PLAN.md` da yozing.
- Boshqa sessiyaning faylini o'zgartirmoqchi bo'lsangiz, avval `LOG.md` ga izoh qoldiring yoki `PLAN.md` da kelishing.
- `PLAN.md` va `LOG.md` ga faqat qator qo'shing/o'z qatoringizni o'zgartiring; boshqalarning qatorini o'chirmang.
- `git push --force` ishlatmang. Rad etilsa: `./sync.sh pull`, ziddiyatni hal qiling, qayta push.
- Maxfiy narsalarni (kalit, parol, `.env`) commit qilmang.

## Commit xabari

Qisqa, o'zbekcha yoki inglizcha, boshida sessiya nomi: `[Qurilma-1] litseylar ma'lumotini tozalash`.
