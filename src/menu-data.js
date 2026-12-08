import { settings } from "../store.js";

// ===== VERİ KATMANI: ileride getMenu(date) gerçek API çağrısıyla değiştirilecek =====
const ROTATION = [
  ["Ezogelin çorbası", "Tavuk sote", "Bulgur pilavı", "Cacık"],
  ["Mercimek çorbası", "Kuru fasulye", "Pirinç pilavı", "Turşu"],
  ["Domates çorbası", "Etli nohut", "Makarna", "Sütlaç"],
  ["Tarhana çorbası", "Orman kebabı", "Şehriyeli pilav", "Revani"],
  ["Yayla çorbası", "Fırın makarna", "Ispanaklı börek", "Ayran"]
];

const CATEGORIES = [
  { id: "soup", label: "Çorba", position: 0, icon: "🥣" },
  { id: "main", label: "Ana Yemek", position: 1, icon: "🍲" },
  { id: "side", label: "Yardımcı Yemek", position: 2, icon: "🍚" },
  { id: "extras", label: "Tamamlayıcı Ürünler", position: 4, icon: "🥗" },
  { id: "dessert", label: "Tatlı", position: 3, icon: "🍮" }
];
const COMPLEMENTARY_PRODUCTS = ["Ayran", "Cacık", "Turşu", "Yoğurt", "Mevsim salatası", "Çoban salatası"];
const MAX_PORTIONS = 500;

const ALLERGENS = ["Glüten", "Süt ve süt ürünleri", "Yumurta", "Soya", "Kuruyemiş", "Balık", "Susam"];
// Örnek tarifler. Dizide olmayan yemekler için içerik bilinmiyor kabul edilir.
const DEMO_ALLERGENS = {
  "Ezogelin çorbası": [0], "Mercimek çorbası": [0], "Domates çorbası": [0, 1],
  "Tarhana çorbası": [0, 1], "Yayla çorbası": [1, 2],
  "Tavuk sote": [3], "Kuru fasulye": [], "Etli nohut": [], "Orman kebabı": [],
  "Fırın makarna": [0, 1, 2], "Bulgur pilavı": [0], "Pirinç pilavı": [1],
  "Makarna": [0, 2], "Şehriyeli pilav": [0, 1], "Ispanaklı börek": [0, 1, 2, 6],
  "Sütlaç": [1], "Revani": [0, 1, 2, 4], "Ayran": [1], "Cacık": [1],
  "Turşu": [], "Yoğurt": [1], "Mevsim salatası": [], "Çoban salatası": []
};
const VEGAN_DISHES = ["Ezogelin çorbası", "Mercimek çorbası", "Kuru fasulye",
  "Bulgur pilavı", "Turşu", "Mevsim salatası", "Çoban salatası"];
function getMenu(date, includeClosed = false) {
  if (!includeClosed && !settings().days.includes(date.getDay())) return null;
  const day = Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 1)) / 864e5);
  const indexes = [day % ROTATION.length, (day + 2) % ROTATION.length];
  return CATEGORIES.map(category => {
    let names;
    switch (category.id) {
      case "extras":
        names = COMPLEMENTARY_PRODUCTS;
        break;
      case "dessert":
        names = day % 2 ? [ROTATION[3][3], ROTATION[2][3]] : [ROTATION[2][3], ROTATION[3][3]];
        break;
      default:
        names = indexes.map(index => ROTATION[index][category.position]);
    }
    const dishes = names.map(name => ({
      id: name, name, category: category.id, icon: DISH_ART[name] || category.icon,
      allergens: DEMO_ALLERGENS[name], vegan: VEGAN_DISHES.includes(name), drink: name === "Ayran"
    }));
    return { ...category, dishes };
  });
}

const DISH_ART = {
  "Makarna": "🍝", "Fırın makarna": "🍝", "Ispanaklı börek": "🥐",
  "Turşu": "🥒", "Sütlaç": "🍮", "Revani": "🍰", "Cacık": "🥛", "Ayran": "🥛", "Yoğurt": "🥣"
};

export { ALLERGENS, CATEGORIES, COMPLEMENTARY_PRODUCTS, MAX_PORTIONS, ROTATION, getMenu };
