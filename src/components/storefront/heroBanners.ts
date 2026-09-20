export const heroBanners = [
  {
    id: "daily",
    intro: "매일의 장보기, 가볍게",
    title: "오늘의 식탁을 채우는 장보기",
    description: ["아침의 과일부터 저녁 한 끼의 재료까지.", "필요한 만큼 골라 오늘의 식탁을 준비해 보세요."],
    link: { href: "#today-picks", label: "오늘의 추천 만나보기" },
    categories: ["fresh_food", "dairy", "beverage"] as const,
  },
  {
    id: "essentials",
    intro: "꺼내 쓰기 좋은 기본 재료",
    title: "매일 쓰는 재료를 한곳에서",
    description: ["달걀부터 식용유까지, 식탁의 기본을 모았어요.", "장보기 기본 재료를 둘러보세요."],
    link: { href: "#essentials", label: "기본 재료 둘러보기" },
    categories: ["meal_solution", "fresh_food", "dairy"] as const,
  },
  {
    id: "menu",
    intro: "오늘은 어떤 한 끼를 만들까요?",
    title: "다채롭게 골라보는 오늘의 메뉴",
    description: ["고기와 채소를 골라 취향대로 준비하는 식탁.", "오늘 먹고 싶은 메뉴의 재료를 찾아보세요."],
    link: { href: "#all-products", label: "장보기 시작하기" },
    categories: ["fresh_food", "meal_solution", "household"] as const,
  },
] as const;
