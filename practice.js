/* Qadam · practice.js — пробные тесты (ВУЗ по формату DTM/BMBA, академический лицей, Президентские школы).
 * Вопросы оригинальные, написаны для Qadam; официальные банки вопросов не копируются.
 * Форматы реальных экзаменов взяты из опубликованных источников (см. sources) и помечены уровнем доверия:
 *   official — сайт госоргана; media — СМИ пересказывают официальный приказ; unverified — не нашли подтверждения.
 * Тексты: строка (одинакова на RU/UZ, например вопросы на английском) или объект { ru, uz }.
 * Работает в браузере (window.QadamPractice) и в Node (module.exports) для тестов.
 */
"use strict";

(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.QadamPractice = api;
})(typeof self !== "undefined" ? self : this, () => {
  const L = (ru, uz) => ({ ru, uz });

  const PASSAGES = {
    dilnoza: "Dilnoza lives in Samarkand. Every Saturday she volunteers at the city library, where she helps younger children choose books. "
      + "Last month the library opened a small robotics corner, and Dilnoza now spends half of her time there teaching kids to build simple robots. "
      + "She says that teaching others has helped her understand the subject better herself."
  };

  const TESTS = [
    {
      id: "university",
      icon: "account_balance",
      tone: "tone-lavender",
      title: L("Университет: тест в формате DTM", "Universitet: DTM formatidagi test"),
      audience: L("Для поступающих в бакалавриат после 11 класса, лицея или колледжа.",
        "11-sinf, litsey yoki kollejdan keyin bakalavriatga kiruvchilar uchun."),
      sampleNote: L("Пример пары профильных предметов: математика + английский язык. Пара зависит от выбранного направления.",
        "Mutaxassislik fanlari juftligi namunasi: matematika + ingliz tili. Juftlik tanlangan yo‘nalishga bog‘liq."),
      official: {
        questions: 90, maxScore: 189, minutes: 180,
        facts: [
          { label: L("Обязательные предметы", "Majburiy fanlar"), value: L("родной язык, математика, история Узбекистана — по 10 вопросов, 1,1 балла (всего 33)", "ona tili, matematika, O‘zbekiston tarixi — 10 tadan savol, 1,1 ball (jami 33)"), confidence: "media" },
          { label: L("Профильный предмет 1", "1-mutaxassislik fani"), value: L("30 вопросов × 3,1 балла = 93", "30 ta savol × 3,1 ball = 93"), confidence: "media" },
          { label: L("Профильный предмет 2", "2-mutaxassislik fani"), value: L("30 вопросов × 2,1 балла = 63", "30 ta savol × 2,1 ball = 63"), confidence: "media" },
          { label: L("Максимум", "Maksimal ball"), value: L("90 вопросов, 189 баллов (2026/2027)", "90 ta savol, 189 ball (2026/2027)"), confidence: "media" },
          { label: L("Время", "Vaqt"), value: L("3 часа", "3 soat"), confidence: "media" }
        ]
      },
      sources: [
        { label: L("Anhor.uz: параметры тестирования 2026/2027 (приказ Минвуза)", "Anhor.uz: 2026/2027 test parametrlari (OTFIV buyrug‘i)"), url: "https://anhor.uz/news/v-uzbekistane-73/", confidence: "media" },
        { label: L("Oliygoh.uz: на тест даётся 3 часа", "Oliygoh.uz: test uchun 3 soat beriladi"), url: "https://oliygoh.uz/post/abituriyentlarga-test-savollarini-ishlash-uchun-3-soat-vaqt-beriladi", confidence: "media" }
      ],
      recommendedMinutes: 42,
      blocks: [
        {
          id: "native", weight: 1.1, officialQuestions: 10,
          title: L("Родной язык (обязательный)", "Ona tili (majburiy)"),
          questions: [
            { id: "u-n1", q: L("Укажите имя существительное.", "Qaysi so‘z ot so‘z turkumiga kiradi?"),
              options: [L("бежать", "yugurmoq"), L("красивый", "chiroyli"), L("радость", "quvonch"), L("быстро", "tez")], answer: 2,
              why: L("«Радость» отвечает на вопрос «что?» — это существительное.", "«Quvonch» «nima?» so‘rog‘iga javob beradi — bu ot.") },
            { id: "u-n2", q: L("Какое слово является глаголом?", "Qaysi so‘z fe’l so‘z turkumiga kiradi?"),
              options: [L("стол", "kitob"), L("читать", "o‘qimoq"), L("синий", "ko‘k"), L("громко", "baland")], answer: 1,
              why: L("«Читать» отвечает на вопрос «что делать?» — это глагол.", "«O‘qimoq» «nima qilmoq?» so‘rog‘iga javob beradi — bu fe’l.") },
            { id: "u-n3", q: L("Найдите синоним к слову «смелый».", "«Jasur» so‘zining sinonimini toping."),
              options: [L("храбрый", "botir"), L("трусливый", "qo‘rqoq"), L("медленный", "sekin"), L("тихий", "jim")], answer: 0,
              why: L("«Храбрый» и «смелый» близки по значению.", "«Botir» va «jasur» ma’nodosh so‘zlar.") }
          ]
        },
        {
          id: "math", weight: 1.1, officialQuestions: 10,
          title: L("Математика (обязательный)", "Matematika (majburiy)"),
          questions: [
            { id: "u-m1", q: L("Найдите 15% от 240.", "240 ning 15% ini toping."), options: ["24", "36", "32", "40"], answer: 1,
              why: "240 × 0,15 = 36" },
            { id: "u-m2", q: L("Решите уравнение: 3x − 7 = 11.", "Tenglamani yeching: 3x − 7 = 11."), options: ["4", "5", "6", "7"], answer: 2,
              why: "3x = 18 → x = 6" },
            { id: "u-m3", q: L("Найдите периметр прямоугольника со сторонами 8 и 5.", "Tomonlari 8 va 5 bo‘lgan to‘g‘ri to‘rtburchakning perimetrini toping."),
              options: ["13", "26", "40", "80"], answer: 1, why: "2 × (8 + 5) = 26" }
          ]
        },
        {
          id: "history", weight: 1.1, officialQuestions: 10,
          title: L("История Узбекистана (обязательный)", "O‘zbekiston tarixi (majburiy)"),
          questions: [
            { id: "u-h1", q: L("В каком году Узбекистан провозгласил государственную независимость?", "O‘zbekiston qaysi yili davlat mustaqilligini e’lon qildi?"),
              options: ["1989", "1990", "1991", "1992"], answer: 2,
              why: L("31 августа 1991 года; День независимости отмечается 1 сентября.", "1991-yil 31-avgust; Mustaqillik kuni 1-sentabrda nishonlanadi.") },
            { id: "u-h2", q: L("Когда была принята первая Конституция Республики Узбекистан?", "O‘zbekiston Respublikasining birinchi Konstitutsiyasi qachon qabul qilingan?"),
              options: [L("8 декабря 1992 года", "1992-yil 8-dekabr"), L("1 сентября 1991 года", "1991-yil 1-sentabr"), L("31 августа 1991 года", "1991-yil 31-avgust"), L("2 марта 1992 года", "1992-yil 2-mart")], answer: 0,
              why: L("8 декабря — День Конституции.", "8-dekabr — Konstitutsiya kuni.") },
            { id: "u-h3", q: L("Где родился Амир Темур?", "Amir Temur qayerda tug‘ilgan?"),
              options: [L("в Хиве", "Xivada"), L("близ Кеша (Шахрисабз)", "Kesh (Shahrisabz) yaqinida"), L("в Нукусе", "Nukusda"), L("в Андижане", "Andijonda")], answer: 1,
              why: L("Амир Темур родился в 1336 году в селении Ходжа-Ильгар близ Кеша.", "Amir Temur 1336-yilda Kesh yaqinidagi Xo‘ja Ilg‘or qishlog‘ida tug‘ilgan.") }
          ]
        },
        {
          id: "profile1", weight: 3.1, officialQuestions: 30,
          title: L("Профильный предмет 1: математика", "1-mutaxassislik fani: matematika"),
          questions: [
            { id: "u-p1", q: L("Вычислите log₂ 32.", "log₂ 32 ni hisoblang."), options: ["4", "5", "6", "16"], answer: 1, why: "2⁵ = 32" },
            { id: "u-p2", q: L("Арифметическая прогрессия: a₁ = 3, d = 4. Найдите a₁₀.", "Arifmetik progressiya: a₁ = 3, d = 4. a₁₀ ni toping."),
              options: ["39", "43", "40", "36"], answer: 0, why: "a₁₀ = 3 + 9 × 4 = 39" },
            { id: "u-p3", q: L("Найдите сумму корней уравнения x² − 5x + 6 = 0.", "x² − 5x + 6 = 0 tenglama ildizlari yig‘indisini toping."),
              options: ["−5", "6", "5", "−6"], answer: 2, why: L("Корни 2 и 3; по теореме Виета сумма = 5.", "Ildizlar 2 va 3; Viyet teoremasiga ko‘ra yig‘indi 5.") },
            { id: "u-p4", q: L("Вычислите sin 30° + cos 60°.", "sin 30° + cos 60° ni hisoblang."), options: ["0,5", "1", "√3", "√3/2"], answer: 1, why: "0,5 + 0,5 = 1" },
            { id: "u-p5", q: L("Катеты прямоугольного треугольника равны 6 и 8. Найдите гипотенузу.", "To‘g‘ri burchakli uchburchak katetlari 6 va 8. Gipotenuzani toping."),
              options: ["9", "12", "14", "10"], answer: 3, why: "√(36 + 64) = 10" },
            { id: "u-p6", q: L("f(x) = x³. Найдите f′(2).", "f(x) = x³. f′(2) ni toping."), options: ["8", "6", "12", "4"], answer: 2, why: "f′(x) = 3x², f′(2) = 12" }
          ]
        },
        {
          id: "profile2", weight: 2.1, officialQuestions: 30,
          title: L("Профильный предмет 2: английский язык", "2-mutaxassislik fani: ingliz tili"),
          questions: [
            { id: "u-e1", q: "She ___ to school every day.", options: ["go", "goes", "going", "gone"], answer: 1,
              why: L("Present Simple, 3-е лицо ед. числа: goes.", "Present Simple, III shaxs birlik: goes.") },
            { id: "u-e2", q: "If I ___ more time, I would travel.", options: ["have", "had", "will have", "has"], answer: 1,
              why: L("Второй тип условных предложений: if + Past Simple.", "Ikkinchi tur shart gap: if + Past Simple.") },
            { id: "u-e3", q: "The opposite of “ancient” is ___.", options: ["old", "modern", "huge", "quiet"], answer: 1,
              why: "ancient ↔ modern" },
            { id: "u-e4", q: "They have lived here ___ 2015.", options: ["since", "for", "from", "during"], answer: 0,
              why: L("С моментом времени в Present Perfect — since.", "Present Perfect’da vaqt nuqtasi bilan — since.") },
            { id: "u-e5", q: "The letter ___ yesterday.", options: ["sent", "is sent", "was sent", "has sent"], answer: 2,
              why: L("Пассив в прошедшем времени: was sent.", "O‘tgan zamon majhul nisbat: was sent.") },
            { id: "u-e6", q: "Which word is a synonym of “rapid”?", options: ["slow", "calm", "heavy", "fast"], answer: 3, why: "rapid = fast" }
          ]
        }
      ]
    },
    {
      id: "lyceum",
      icon: "menu_book",
      tone: "tone-lime",
      title: L("Академический лицей: вступительный тест", "Akademik litsey: kirish testi"),
      audience: L("Для учеников 9 класса. Тест по двум предметам направления и блок IQ.",
        "9-sinf o‘quvchilari uchun. Yo‘nalishning ikki fani va IQ bloki."),
      sampleNote: L("Пример направления «Точные науки-1»: математика + физика. Предметы зависят от направления.",
        "«Aniq fanlar-1» yo‘nalishi namunasi: matematika + fizika. Fanlar yo‘nalishga bog‘liq."),
      official: {
        questions: 60, maxScore: 146, minutes: null,
        facts: [
          { label: L("Предмет 1 направления", "Yo‘nalishning 1-fani"), value: L("20 вопросов × 3,1 балла = 62", "20 ta savol × 3,1 ball = 62"), confidence: "media" },
          { label: L("Предмет 2 направления", "Yo‘nalishning 2-fani"), value: L("20 вопросов × 3,1 балла = 62", "20 ta savol × 3,1 ball = 62"), confidence: "media" },
          { label: L("Блок IQ", "IQ bloki"), value: L("20 вопросов × 1,1 балла = 22", "20 ta savol × 1,1 ball = 22"), confidence: "media" },
          { label: L("Максимум", "Maksimal ball"), value: L("60 вопросов, 146 баллов (2026/2027 и 2027/2028)", "60 ta savol, 146 ball (2026/2027 va 2027/2028)"), confidence: "media" },
          { label: L("Время", "Vaqt"), value: L("Нужно уточнить", "Aniqlashtirish kerak"), confidence: "unverified" }
        ]
      },
      sources: [
        { label: L("Talimxabarlari.uz: предметы, число вопросов и баллы (2027/2028)", "Talimxabarlari.uz: fanlar, savollar soni va ballar (2027/2028)"), url: "https://talimxabarlari.uz/82680/", confidence: "media" },
        { label: L("Infoedu.uz: тест лицея — 60 вопросов, 146 баллов", "Infoedu.uz: litsey testi — 60 ta savol, 146 ball"), url: "https://infoedu.uz/akademik-litsey-testi-60-ta-savol-146-ball", confidence: "media" }
      ],
      recommendedMinutes: null,
      blocks: [
        {
          id: "subject1", weight: 3.1, officialQuestions: 20,
          title: L("Предмет 1: математика", "1-fan: matematika"),
          questions: [
            { id: "l-m1", q: L("Вычислите 2/3 + 1/6.", "2/3 + 1/6 ni hisoblang."), options: ["3/9", "5/6", "1/2", "3/6"], answer: 1, why: "4/6 + 1/6 = 5/6" },
            { id: "l-m2", q: L("Найдите (a + b)² при a = 3, b = 2.", "a = 3, b = 2 bo‘lganda (a + b)² ni toping."), options: ["13", "10", "25", "36"], answer: 2, why: "(3 + 2)² = 25" },
            { id: "l-m3", q: L("x + y = 10 и x − y = 4. Найдите x.", "x + y = 10 va x − y = 4. x ni toping."), options: ["7", "6", "3", "4"], answer: 0, why: "2x = 14 → x = 7" },
            { id: "l-m4", q: L("Два угла треугольника равны 50° и 60°. Найдите третий угол.", "Uchburchakning ikki burchagi 50° va 60°. Uchinchi burchakni toping."),
              options: ["60°", "70°", "80°", "90°"], answer: 1, why: "180° − 50° − 60° = 70°" },
            { id: "l-m5", q: L("Вычислите √144 + √25.", "√144 + √25 ni hisoblang."), options: ["13", "19", "17", "169"], answer: 2, why: "12 + 5 = 17" }
          ]
        },
        {
          id: "subject2", weight: 3.1, officialQuestions: 20,
          title: L("Предмет 2: физика", "2-fan: fizika"),
          questions: [
            { id: "l-f1", q: L("В каких единицах СИ измеряется сила?", "Kuch SI tizimida qanday birlikda o‘lchanadi?"),
              options: [L("джоуль", "joul"), L("ватт", "vatt"), L("ньютон", "nyuton"), L("паскаль", "paskal")], answer: 2,
              why: L("Сила измеряется в ньютонах (Н).", "Kuch nyutonda (N) o‘lchanadi.") },
            { id: "l-f2", q: L("Автомобиль проехал 120 км за 2 часа. Какова его средняя скорость?", "Avtomobil 2 soatda 120 km yo‘l bosdi. Uning o‘rtacha tezligi qancha?"),
              options: [L("40 км/ч", "40 km/soat"), L("60 км/ч", "60 km/soat"), L("80 км/ч", "80 km/soat"), L("240 км/ч", "240 km/soat")], answer: 1, why: "v = s / t = 120 / 2 = 60" },
            { id: "l-f3", q: L("Масса тела 5 кг, g = 10 м/с². Найдите силу тяжести.", "Jism massasi 5 kg, g = 10 m/s². Og‘irlik kuchini toping."),
              options: [L("5 Н", "5 N"), L("15 Н", "15 N"), L("50 Н", "50 N"), L("500 Н", "500 N")], answer: 2, why: "F = mg = 5 × 10 = 50" },
            { id: "l-f4", q: L("Напряжение 12 В, сопротивление 4 Ом. Найдите силу тока.", "Kuchlanish 12 V, qarshilik 4 Om. Tok kuchini toping."),
              options: [L("3 А", "3 A"), L("48 А", "48 A"), L("8 А", "8 A"), L("16 А", "16 A")], answer: 0, why: "I = U / R = 12 / 4 = 3" },
            { id: "l-f5", q: L("Какая величина измеряется в джоулях?", "Qaysi kattalik joulda o‘lchanadi?"),
              options: [L("работа (энергия)", "ish (energiya)"), L("мощность", "quvvat"), L("сила", "kuch"), L("давление", "bosim")], answer: 0,
              why: L("Работа и энергия измеряются в джоулях.", "Ish va energiya joulda o‘lchanadi.") }
          ]
        },
        {
          id: "iq", weight: 1.1, officialQuestions: 20,
          title: L("Блок IQ (логика)", "IQ bloki (mantiq)"),
          questions: [
            { id: "l-q1", q: L("Продолжите ряд: 2, 4, 8, 16, …", "Qatorni davom ettiring: 2, 4, 8, 16, …"), options: ["24", "30", "32", "64"], answer: 2,
              why: L("Каждое число вдвое больше предыдущего.", "Har bir son oldingisidan ikki marta katta.") },
            { id: "l-q2", q: L("Продолжите ряд: 1, 4, 9, 16, …", "Qatorni davom ettiring: 1, 4, 9, 16, …"), options: ["20", "25", "24", "36"], answer: 1,
              why: L("Квадраты чисел: 1², 2², 3², 4², 5².", "Sonlar kvadratlari: 1², 2², 3², 4², 5².") },
            { id: "l-q3", q: L("Все розы — цветы. Некоторые цветы быстро вянут. Можно ли сказать, что некоторые розы быстро вянут?",
              "Barcha atirgullar — gul. Ba’zi gullar tez so‘ladi. Ba’zi atirgullar tez so‘ladi, deyish mumkinmi?"),
              options: [L("Да, обязательно", "Ha, albatta"), L("Нет, это не следует", "Yo‘q, bundan kelib chiqmaydi"), L("Все розы быстро вянут", "Barcha atirgullar tez so‘ladi"), L("Ни одна роза не вянет", "Hech bir atirgul so‘limaydi")], answer: 1,
              why: L("Быстро вянущими могут оказаться только другие цветы.", "Tez so‘liydigan gullar boshqa gullar bo‘lishi mumkin.") },
            { id: "l-q4", q: L("Найдите лишнее.", "Ortiqchasini toping."),
              options: [L("квадрат", "kvadrat"), L("треугольник", "uchburchak"), L("круг", "doira"), L("куб", "kub")], answer: 3,
              why: L("Куб — объёмная фигура, остальные — плоские.", "Kub — fazoviy jism, qolganlari — tekis shakllar.") },
            { id: "l-q5", q: L("3 ручки стоят 4500 сум. Сколько стоят 5 таких ручек?", "3 ta ruchka 4500 so‘m turadi. Shunday 5 ta ruchka qancha turadi?"),
              options: [L("6000 сум", "6000 so‘m"), L("7500 сум", "7500 so‘m"), L("9000 сум", "9000 so‘m"), L("7000 сум", "7000 so‘m")], answer: 1, why: "4500 / 3 × 5 = 7500" }
          ]
        }
      ]
    },
    {
      id: "presidential",
      icon: "stars",
      tone: "tone-amber",
      title: L("Президентские школы: пробный тест", "Prezident maktablari: sinov testi"),
      audience: L("Отбор проходит в два этапа. Финальный этап — математика (критическое мышление и решение задач) и английский язык.",
        "Saralash ikki bosqichda o‘tadi. Yakuniy bosqich — matematika (tanqidiy fikrlash va masala yechish) va ingliz tili."),
      sampleNote: L("Вопросы — тренировочные, в духе финального этапа. Баллы за вопрос официально не опубликованы, поэтому считаем долю верных ответов.",
        "Savollar mashq uchun, yakuniy bosqich uslubida. Savol uchun ball rasman e’lon qilinmagan, shuning uchun to‘g‘ri javoblar ulushi hisoblanadi."),
      official: {
        questions: 80, maxScore: null, minutes: null,
        facts: [
          { label: L("Предметы (спецификация 2026)", "Fanlar (2026 spetsifikatsiyasi)"), value: L("английский язык, математика, Thinking Skills", "ingliz tili, matematika, Thinking Skills"), confidence: "official" },
          { label: L("Этап 1 (25 июня 2026)", "1-bosqich (2026-yil 25-iyun)"), value: L("отбор: проходят 20 кандидатов на место", "saralash: bir o‘ringa 20 nomzod o‘tadi"), confidence: "media" },
          { label: L("Этап 2 (17 июля 2026)", "2-bosqich (2026-yil 17-iyul)"), value: L("математика — 40 вопросов (критическое мышление и решение задач), английский — 40 (Grammar и Reading)", "matematika — 40 ta savol (tanqidiy fikrlash va masala yechish), ingliz tili — 40 ta (Grammar va Reading)"), confidence: "media" },
          { label: L("Баллы и время", "Ball va vaqt"), value: L("Нужно уточнить", "Aniqlashtirish kerak"), confidence: "unverified" }
        ]
      },
      sources: [
        { label: L("Агентство ПИИМА (gov.uz): спецификации экзаменов 2026", "PIIMA agentligi (gov.uz): 2026 imtihon spetsifikatsiyalari"), url: "https://gov.uz/oz/ima/news/view/159907", confidence: "official" },
        { label: L("Talimxabarlari.uz: этапы отбора 2026", "Talimxabarlari.uz: 2026 saralash bosqichlari"), url: "https://talimxabarlari.uz/74327/", confidence: "media" }
      ],
      recommendedMinutes: null,
      blocks: [
        {
          id: "math", weight: null, officialQuestions: 40,
          title: L("Математика: критическое мышление и задачи", "Matematika: tanqidiy fikrlash va masalalar"),
          questions: [
            { id: "p-m1", q: L("Часы показывают 3:00. Какой угол между стрелками?", "Soat 3:00 ni ko‘rsatmoqda. Millar orasidagi burchak qancha?"),
              options: ["45°", "90°", "120°", "180°"], answer: 1, why: L("3 деления по 30°.", "30° dan 3 bo‘lak.") },
            { id: "p-m2", q: L("В классе 30 учеников: 18 учат английский, 15 — немецкий, 5 не учат ни одного. Сколько учат оба языка?",
              "Sinfda 30 o‘quvchi: 18 nafari ingliz tili, 15 nafari nemis tilini o‘rganadi, 5 nafari hech birini o‘rganmaydi. Ikkala tilni nechta o‘quvchi o‘rganadi?"),
              options: ["8", "3", "5", "10"], answer: 0, why: "30 − 5 = 25;  18 + 15 − 25 = 8" },
            { id: "p-m3", q: L("Число умножили на 4 и прибавили 6, получили 34. Какое это число?", "Son 4 ga ko‘paytirilib, 6 qo‘shildi va 34 chiqdi. Bu qaysi son?"),
              options: ["6", "7", "8", "10"], answer: 1, why: "(34 − 6) / 4 = 7" },
            { id: "p-m4", q: L("Али старше Вали. Вали старше Сами. Кто младше всех?", "Ali Validan katta. Vali Samidan katta. Eng kichigi kim?"),
              options: [L("Али", "Ali"), L("Вали", "Vali"), L("Сами", "Sami"), L("Нельзя определить", "Aniqlab bo‘lmaydi")], answer: 2,
              why: L("Али > Вали > Сами.", "Ali > Vali > Sami.") },
            { id: "p-m5", q: L("Сколько всего квадратов (любого размера) в сетке 3 × 3?", "3 × 3 katakli to‘rda jami nechta kvadrat bor (har qanday o‘lchamdagi)?"),
              options: ["9", "10", "13", "14"], answer: 3, why: "9 + 4 + 1 = 14" },
            { id: "p-m6", q: L("Продолжите ряд: 1, 1, 2, 3, 5, 8, …", "Qatorni davom ettiring: 1, 1, 2, 3, 5, 8, …"), options: ["11", "12", "13", "16"], answer: 2,
              why: L("Каждое число — сумма двух предыдущих.", "Har bir son oldingi ikkitasining yig‘indisi.") }
          ]
        },
        {
          id: "english", weight: null, officialQuestions: 40,
          title: L("Английский язык: Grammar и Reading", "Ingliz tili: Grammar va Reading"),
          questions: [
            { id: "p-g1", q: "There ___ many books on the shelf.", options: ["is", "are", "be", "was"], answer: 1, why: "many books → are" },
            { id: "p-g2", q: "He is the ___ student in our class.", options: ["tall", "taller", "tallest", "most tall"], answer: 2,
              why: L("Превосходная степень: the tallest.", "Orttirma daraja: the tallest.") },
            { id: "p-g3", q: "I ___ my homework yet.", options: ["haven't finished", "didn't finish", "don't finish", "not finished"], answer: 0,
              why: L("С yet — Present Perfect.", "yet bilan — Present Perfect.") },
            { id: "p-r1", passage: "dilnoza", q: "Where does Dilnoza volunteer?", options: ["At a school", "At the city library", "At a museum", "At a robotics company"], answer: 1,
              why: "“…she volunteers at the city library…”" },
            { id: "p-r2", passage: "dilnoza", q: "What changed last month?", options: ["Dilnoza moved to Samarkand", "The library closed", "A robotics corner opened", "Dilnoza started school"], answer: 2,
              why: "“Last month the library opened a small robotics corner…”" },
            { id: "p-r3", passage: "dilnoza", q: "What has teaching given Dilnoza?", options: ["A better understanding of the subject", "Money", "A new robot", "More free time"], answer: 0,
              why: "“…teaching others has helped her understand the subject better herself.”" }
          ]
        }
      ]
    }
  ];

  const round1 = (n) => Math.round(n * 10) / 10;

  function localize(value, lang) {
    if (value && typeof value === "object") return lang === "uz" ? value.uz : value.ru;
    return value;
  }

  function findTest(id) { return TESTS.find((test) => test.id === id) || null; }

  function questionCount(test) { return test.blocks.reduce((sum, block) => sum + block.questions.length, 0); }

  /** answers: { [questionId]: optionIndex }. Возвращает разбор по блокам и оценку по шкале реального теста. */
  function score(testId, answers) {
    const test = findTest(testId);
    if (!test) return null;
    const given = answers && typeof answers === "object" ? answers : {};
    let correct = 0, total = 0, estimate = 0, practicePoints = 0, practiceMax = 0;
    const blocks = test.blocks.map((block) => {
      const right = block.questions.filter((q) => given[q.id] === q.answer).length;
      const n = block.questions.length;
      correct += right; total += n;
      const share = n ? right / n : 0;
      const out = { id: block.id, correct: right, total: n, share, officialQuestions: block.officialQuestions,
        estimatedCorrect: Math.round(share * block.officialQuestions) };
      if (block.weight) {
        out.officialMax = round1(block.weight * block.officialQuestions);
        out.estimate = round1(share * out.officialMax);
        estimate += out.estimate;
        practicePoints += right * block.weight;
        practiceMax += n * block.weight;
      }
      return out;
    });
    const scaled = test.official.maxScore !== null;
    return {
      testId, correct, total, blocks,
      percent: total ? Math.round((correct / total) * 100) : 0,
      practicePoints: scaled ? round1(practicePoints) : null,
      practiceMax: scaled ? round1(practiceMax) : null,
      estimate: scaled ? round1(estimate) : null,
      maxScore: test.official.maxScore
    };
  }

  return { TESTS, PASSAGES, localize, findTest, questionCount, score };
});
