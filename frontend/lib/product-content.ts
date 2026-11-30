export type ProductTheme = { accent: string; dark: string; tint: string };

export const productThemes: Record<string, ProductTheme> = {
  "vitality-gummies": { accent: "#e07a10", dark: "#b45f08", tint: "#fff3e3" },
  "immunity-shield": { accent: "#0e7490", dark: "#0a5a70", tint: "#e4f4f8" },
  "endurance-power": { accent: "#c0283c", dark: "#9b1e2f", tint: "#fdebed" },
};

export const defaultTheme: ProductTheme = { accent: "#154d3a", dark: "#103b2d", tint: "#e7f3ec" };

export function themeStyle(sku: string): Record<string, string> {
  // One brand color across the whole flow (home, product, cart, upsell) to look consistent.
  const theme = defaultTheme;
  void sku;
  return { "--accent": theme.accent, "--accent-dark": theme.dark, "--accent-tint": theme.tint };
}

export type Ingredient = { name: string; amount: string; role: string };

export type ProductContent = {
  headline: string;
  subheadline: string;
  bullets: string[];
  painTitle: string;
  painPoints: string[];
  ingredients?: Ingredient[];
  ingredientsIntro?: string;
  facts?: string[];
  unitDuration?: string;
};

// Only facts supplied by the owner appear here. Health wording stays at "supports/contributes to".
export const productContent: Record<string, ProductContent> = {
  "vitality-gummies": {
    headline: "تعبتي من الطاقة اللي كتسالي مع الظهر؟",
    subheadline: "علكات سهلة فالاستعمال، مصممة لدعم نشاطك وتركيزك فالنهار — للرجال والنساء.",
    bullets: ["علكات سهلة الاستعمال", "مناسبة للرجال والنساء", "التركيبة كاملة على ملصق العلبة"],
    painTitle: "واش هادشي كيوقع ليك؟",
    painPoints: ["كتحس بالتعب قبل ما يسالي نهارك", "صعيب عليك تركز فالخدمة أو الدراسة", "كتعتمد على القهوة باش تكمل نهارك"],
    ingredientsIntro: "هادي المكونات فحبة وحدة، كما هي مكتوبة على العلبة.",
    ingredients: [
      { name: "مستخلص الماكا", amount: "200 mg", role: "" },
      { name: "مستخلص الجينسنغ", amount: "100 mg", role: "" },
      { name: "فيتامين C", amount: "80 mg", role: "" },
      { name: "فيتامين B6", amount: "1,4 mg", role: "" },
      { name: "فيتامين B12", amount: "2,5 µg", role: "" },
    ],
    facts: [
      "فيتامينات B6 وB12 وC كيساهمو فتقليل العيا والتعب.",
      "مكونات أخرى: شراب الغلوكوز، السكر، البكتين، حمض الستريك، ما مصفي.",
      "كل علبة = 25 حبة",
      "النكهة: البرتقال",
      "طريقة الاستعمال: 1 حتى 2 حبات فالنهار",
    ],
  },
  "immunity-shield": {
    headline: "كل برد أو شتا كيوقفك على خدمتك؟",
    subheadline: "فيتامين C وسبيرولينا  فعلبة وحدة، لدعم الجهاز المناعي ونشاطك اليومي — للرجال والنساء.",
    bullets: ["فيتامين C 8% · سبيرولينا 92% ", "60 كبسولة: شهر (2 فالنهار) ولا شهرين (1 فالنهار)", "تركيبة كاملة وشفافة"],
    painTitle: "واش هادشي كيوقع ليك؟",
    painPoints: ["كتحس بالإرهاق فتبدال الفصول", "كتعاود تمرض أكثر من الناس اللي حواليك", "مابغيتيش تعتمد غير على الأكل باش تغطي حاجياتك"],
    ingredientsIntro: "هادي المكونات كما هي مكتوبة على العلبة. كل مكون معروف فعالم المكملات الغذائية.",
    ingredients: [
      { name: "فيتامين C", amount: "8%", role: "كيساهم فالأداء الطبيعي للجهاز المناعي وفتقليل التعب والإرهاق." },
      { name: "سبيرولينا", amount: "92%", role: "طحلب طبيعي كيدخل فتركيبة المكملات الغذائية كمصدر لعناصر غذائية." },
      ],
    facts: [
      "كل علبة = 60 كبسولة",
      "تكفي شهر (2 فالنهار) ولا شهرين (1 فالنهار)",
      "طريقة الاستعمال: 1 حتى 2 كبسولات فالنهار، من بعد الماكلة مع كاس ديال الما",
    ],
    unitDuration: "شهر",
  },
  "endurance-power": {
    headline: "التمرين كيبدا بحماس وكيسالي بتعب؟",
    subheadline: "مسحوق للطاقة والرياضة والتحمل، سهل التحضير ويتناسب مع روتينك — للرجال والنساء.",
    bullets: ["مسحوق سهل التحضير", "للطاقة والرياضة والتحمل", "التركيبة كاملة على ملصق العلبة"],
    painTitle: "واش هادشي كيوقع ليك؟",
    painPoints: ["كتبدا التمرين وكتسالي بسرعة", "الطاقة كتنقص فنص الحصة", "بغيتي مكمل واضح التركيبة فروتينك الرياضي"],
  },
};
