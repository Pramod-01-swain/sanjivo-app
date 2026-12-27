// Curated Daily Health & Well-Being Quotes (31 quotes — automatic fresh quote every day, ₹0 offline!)
window.SANJIVO_QUOTES = [
  { text: "Health is a state of complete harmony of the body, mind, and spirit.", author: "B.K.S. Iyengar" },
  { text: "To keep the body in good health is a duty… otherwise we shall not be able to keep our mind strong and clear.", author: "Buddha" },
  { text: "Walking is a man's best medicine.", author: "Hippocrates" },
  { text: "A calm mind brings inner strength and self-confidence, so that's very important for good health.", author: "Dalai Lama" },
  { text: "Take care of your body. It's the only place you have to live.", author: "Jim Rohn" },
  { text: "Rest when you're weary. Refresh and renew yourself, your body, your mind, your spirit.", author: "Ralph Marston" },
  { text: "It is health that is real wealth and not pieces of gold and silver.", author: "Mahatma Gandhi" },
  { text: "Sleep is the golden chain that ties health and our bodies together.", author: "Thomas Dekker" },
  { text: "The groundwork for all happiness is good health.", author: "Leigh Hunt" },
  { text: "Water is the driving force of all nature.", author: "Leonardo da Vinci" },
  { text: "Small daily improvements over time lead to stunning results.", author: "Robin Sharma" },
  { text: "He who has health has hope; and he who has hope has everything.", author: "Thomas Carlyle" },
  { text: "Healthy citizens are the greatest asset any country can have.", author: "Winston Churchill" },
  { text: "Let food be thy medicine and medicine be thy food.", author: "Hippocrates" },
  { text: "Gentle habits practiced every day protect the heart better than rare intensity.", author: "Sanjivo Wellness Note" },
  { text: "Cheerfulness is the best promoter of health and is as friendly to the mind as to the body.", author: "Joseph Addison" },
  { text: "Almost everything will work again if you unplug it for a few minutes, including you.", author: "Anne Lamott" },
  { text: "Your body hears everything your mind says. Stay calm and be kind to yourself.", author: "Naomi Judd" },
  { text: "The greatest gift you can give your family and the world is a healthy you.", author: "Joyce Meyer" },
  { text: "A good laugh and a long sleep are the best cures in the doctor's book.", author: "Irish Proverb" },
  { text: "When diet is wrong, medicine is of no use. When diet is correct, medicine is of no need.", author: "Ayurvedic Proverb" },
  { text: "Prevention is better than cure.", author: "Desiderius Erasmus" },
  { text: "Happiness is nothing more than good health and a bad memory.", author: "Albert Schweitzer" },
  { text: "Early to bed and early to rise makes a man healthy, wealthy, and wise.", author: "Benjamin Franklin" },
  { text: "Consistency beats perfection — one glass of water and a short walk still count today.", author: "Sanjivo Wellness Note" },
  { text: "Time and health are two precious assets that we don't recognize until they have been depleted.", author: "Denis Waitley" },
  { text: "An ounce of prevention is worth a pound of cure.", author: "Benjamin Franklin" },
  { text: "Healing is a matter of time, but it is sometimes also a matter of opportunity.", author: "Hippocrates" },
  { text: "Caring for our elders with patience is one of the quietest forms of love.", author: "Sanjivo Wellness Note" },
  { text: "Breathe deeply, drink water, take your medicines on time, and let today unfold gently.", author: "Sanjivo Wellness Note" },
  { text: "A wise person should consider that health is the greatest of human blessings.", author: "Hippocrates" }
];

window.getDailyQuote = function (offset) {
  const list = window.SANJIVO_QUOTES;
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((now - start) / 86400000);
  const idx = Math.abs((dayOfYear + (offset || 0)) % list.length);
  return { ...list[idx], index: idx + 1, total: list.length };
};
