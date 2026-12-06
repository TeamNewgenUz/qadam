"use strict";

const categories = [
  { id: "lyceum", name: "Академические лицеи", symbol: "▱" },
  { id: "presidential", name: "Президентские школы", symbol: "✧" },
  { id: "university", name: "Университеты", symbol: "◈" }
];

const institutions = [
  {
    id: "technopolis", category: "lyceum", name: "Лицей «Технополис»",
    program: "Точные науки", city: "Ташкент", deadline: "2027-06-20",
    description: "Математика и физика",
    requirements: [
      { id: "grade", field: "grade", accepted: ["grade9"], label: "Окончить 9-й класс" },
      { id: "school-record", field: "schoolRecord", accepted: ["yes"], label: "Подготовить документ об образовании" },
      { id: "photo", field: "photo", accepted: ["yes"], label: "Подготовить фото для заявки" }
    ]
  },
  {
    id: "horizon", category: "lyceum", name: "Лицей «Горизонт»",
    program: "Иностранные языки", city: "Ташкент", deadline: "2027-06-28",
    description: "Английский язык и литература",
    requirements: [
      { id: "grade", field: "grade", accepted: ["grade9"], label: "Окончить 9-й класс" },
      { id: "school-record", field: "schoolRecord", accepted: ["yes"], label: "Подготовить документ об образовании" },
      { id: "certificate", field: "certificate", accepted: ["yes"], label: "Подготовить языковой сертификат" }
    ]
  },
  {
    id: "future-school", category: "presidential", name: "Президентская школа · демо",
    program: "Математика и английский язык", city: "Самарканд", deadline: "2027-06-18",
    description: "Подготовка к вступительным испытаниям",
    requirements: [
      { id: "grade", field: "grade", accepted: ["grade4"], label: "Окончить 4-й класс" },
      { id: "school-record", field: "schoolRecord", accepted: ["yes"], label: "Подготовить табель успеваемости" },
      { id: "photo", field: "photo", accepted: ["yes"], label: "Подготовить фото для заявки" }
    ]
  },
  {
    id: "digital-campus", category: "university", name: "Университет «Цифровой кампус»",
    program: "Компьютерные науки", city: "Ташкент", deadline: "2027-07-15",
    description: "Программирование и прикладная математика",
    requirements: [
      { id: "grade", field: "grade", accepted: ["grade11", "graduate"], label: "Завершить среднее образование" },
      { id: "school-record", field: "schoolRecord", accepted: ["yes"], label: "Подготовить аттестат или диплом" },
      { id: "certificate", field: "certificate", accepted: ["yes"], label: "Подготовить языковой сертификат" }
    ]
  }
];

const profileFields = [
  { key: "grade", label: "Уровень образования", options: [
    ["", "Выберите уровень"], ["grade4", "Окончен 4-й класс"], ["grade9", "Окончен 9-й класс"],
    ["grade11", "Окончен 11-й класс"], ["graduate", "Окончен лицей или колледж"]
  ] },
  { key: "schoolRecord", label: "Документ об образовании" },
  { key: "photo", label: "Фото для заявки" },
  { key: "certificate", label: "Языковой сертификат" }
];
