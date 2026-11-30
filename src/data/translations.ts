import type { LanguageCode } from "../types";

export interface PageTranslation {
  langLabel: string;
  nav: {
    howItWorks: string;
    features: string;
    impact: string;
    documentation: string;
    accessDashboard: string;
  };
  hero: {
    metaLeft: string;
    metaRight: string;
    titleLine1: string;
    titleLine2: string;
    cta: string;
  };
  focus: {
    headlineLine1: string;
    headlineLine2: string;
    paragraph: string;
    cta: string;
  };
  product: {
    headline: string;
    tryWebApp: string;
    viewTitle: string;
    viewDesc: string;
    seeHow: string;
  };
  evidence: {
    statEyebrow: string;
    statCaption: string;
    statDisclaimer: string;
    matchingTitle1: string;
    matchingTitle2: string;
    threshold1: string;
    threshold2: string;
    sync1: string;
    sync2: string;
  };
  workflow: {
    eyebrow: string;
    copy: string;
    cta: string;
  };
  impact: {
    headline: string;
    quotes: Record<"mary" | "ibrahim" | "john", string>;
  };
  banner: {
    statement: string;
  };
  footer: {
    tagline: string;
    emailPlaceholder: string;
    subscribedPrefix: string;
    subscribedSuffix: string;
    columns: {
      platforms: string;
      about: string;
      resources: string;
      pwa: string;
      sms: string;
      native: string;
      mission: string;
      pilots: string;
      partners: string;
      techDocs: string;
      metrics: string;
      compliance: string;
    };
    copyright: string;
  };
}

export const TRANSLATIONS: Record<LanguageCode, PageTranslation> = {
  en: {
    langLabel: "English",
    nav: {
      howItWorks: "How It Works",
      features: "Features",
      impact: "Impact",
      documentation: "Documentation",
      accessDashboard: "Access Dashboard",
    },
    hero: {
      metaLeft: "01 / PREDICT & PRESERVE",
      metaRight: "RURAL DISPENSARIES",
      titleLine1: "Better healthcare coordination",
      titleLine2: "starts with a clearer view of resources.",
      cta: "Explore Magani",
    },
    focus: {
      headlineLine1: "See shortages sooner. Coordinate resources earlier.",
      headlineLine2: "Keep essential care moving.",
      paragraph:
        "Magani is a healthcare operations platform for clinics, suppliers and health-system teams. It brings medicine inventory, stock-use trends, facility capacity, supplier information and transfer requests into one place—helping teams spot risks, coordinate supplies and plan services before avoidable shortages disrupt care.",
      cta: "View Interactive Demo",
    },
    product: {
      headline: "One workspace for medicine stock, facility capacity and supply coordination.",
      tryWebApp: "Try Web App",
      viewTitle: "14-Day View:",
      viewDesc:
        "Track stock balances and usage, review bed and ICU capacity, monitor staffing and waiting-time reports, find suppliers, and coordinate transfers. Forecasts use available facility records; offline-friendly workflows help teams keep information moving when connectivity is limited.",
      seeHow: "See How",
    },
    evidence: {
      statEyebrow: "Illustrative planning target",
      statCaption: "an illustrative ambition for reducing essential-medicine stockouts—not a result measured in a completed pilot.",
    statDisclaimer: "Illustrative target only. Actual results depend on local data and evaluation.",
      matchingTitle1: "Peer-Clinic",
      matchingTitle2: "Matching.",
      threshold1: "Critical stock threshold",
      threshold2: "auto-trigger",
      sync1: "Continuous supply",
      sync2: "data sync",
    },
    workflow: {
      eyebrow: "HOW MAGANI WORKS:",
      copy: "Log stock offline in 30 seconds, forecast shortages, and transfer surplus from nearby clinics.",
      cta: "Explore Workflow",
    },
    impact: {
      headline: "Designed around the realities of frontline healthcare.",
      quotes: {
        mary: "The alert gave us 14 days to prepare and request transfers.",
        ibrahim: "We redistributed surplus to a nearby clinic in hours.",
        john: "Offline sync means we never lose data when the power is out.",
      },
    },
    banner: {
      statement:
        "Magani is designed to help healthcare teams use medicines and other resources more carefully—reducing avoidable waste while supporting continuity of care.",
    },
    footer: {
      tagline: "Available offline and through low-bandwidth SMS for rural clinics.",
      emailPlaceholder: "Enter Email",
      subscribedPrefix: "Subscribed",
      subscribedSuffix: "for Nairobi & Abuja pilot updates.",
      columns: {
        platforms: "Platforms",
        about: "About",
        resources: "Resources",
        pwa: "PWA Web App",
        sms: "Offline SMS",
        native: "Mobile Native",
        mission: "Our Mission",
        pilots: "Pilot Studies",
        partners: "Partner Orgs",
        techDocs: "Technical Documentation",
        metrics: "Metrics Dashboard",
        compliance: "Compliance",
      },
      copyright: "Magani. Designed for African Primary Healthcare. Nairobi & Abuja.",
    },
  },
  sw: {
    langLabel: "Kiswahili",
    nav: {
      howItWorks: "Inavyofanya Kazi",
      features: "Vipengele",
      impact: "Matokeo",
      documentation: "Nyaraka",
      accessDashboard: "Fungua Dashibodi",
    },
    hero: {
      metaLeft: "01 / TABIRI NA Hifadhi",
      metaRight: "ZAHANATI ZA VIJIJINI",
      titleLine1: "Uratibu bora wa huduma za afya huanza",
      titleLine2: "kwa taarifa sahihi za rasilimali.",
      cta: "Gundua Magani",
    },
    focus: {
      headlineLine1: "Tambua uhaba mapema. Panga rasilimali kwa wakati.",
      headlineLine2: "Endeleza huduma muhimu za afya.",
      paragraph:
        "Magani ni jukwaa la kuratibu shughuli za afya kwa zahanati, wasambazaji na timu za mifumo ya afya. Huleta pamoja taarifa za dawa, matumizi ya akiba, uwezo wa vituo, wasambazaji na maombi ya uhamisho ili timu zitambue hatari na kupanga usambazaji mapema.",
      cta: "Tazama Onyesho",
    },
    product: {
      headline: "Jukwaa moja la akiba ya dawa, uwezo wa vituo na uratibu wa usambazaji.",
      tryWebApp: "Jaribu Wavuti",
      viewTitle: "Mwonekano wa Siku 14:",
      viewDesc:
        "Fuatilia akiba na matumizi ya dawa, uwezo wa vitanda na ICU, wafanyakazi, wasambazaji na uhamisho wa bidhaa. Utabiri hutegemea taarifa zilizopo za kituo; njia zinazoweza kufanya kazi nje ya mtandao husaidia pale intaneti inapokuwa dhaifu.",
      seeHow: "Ona Jinsi",
    },
    evidence: {
      statEyebrow: "Lengo la mfano la kupanga",
      statCaption: "lengo la mfano la kupunguza uhaba wa dawa muhimu—si matokeo yaliyopimwa katika majaribio yaliyokamilika.",
      matchingTitle1: "Uoanishaji wa",
      matchingTitle2: "Zahanati.",
      threshold1: "Kiwango cha hatari",
      threshold2: "hutuma arifa",
      sync1: "Usawazishaji endelevu",
      sync2: "wa takwimu",
    },
    workflow: {
      eyebrow: "JINSI MAGANI INAVYOFANYA KAZI:",
      copy: "Rekodi akiba bila mtandao kwa sekunde 30, tabiri uhaba, na hamisha ziada kutoka zahanati za karibu.",
      cta: "Chunguza Mtiririko",
    },
    impact: {
      headline: "Imeundwa kwa kuzingatia changamoto za wahudumu wa afya.",
      quotes: {
        mary: "Arifa ilitupa siku 14 za kujiandaa na kuomba uhamisho wa dawa.",
        ibrahim: "Tulisambaza ziada kwa zahanati ya karibu ndani ya saa chache.",
        john: "Usawazishaji wa nje ya mtandao unahakikisha hatupotezi data umeme unapokatika.",
      },
    },
    banner: {
      statement:
        "Kwa kila ushirikiano, Magani husaidia kufadhili mipango ya afya ya jamii, vifaa tiba, na mafunzo ya wahudumu.",
    },
    footer: {
      tagline: "Inapatikana nje ya mtandao na kupitia SMS kwa zahanati za vijijini.",
      emailPlaceholder: "Weka Barua Pepe",
      subscribedPrefix: "Umesajiliwa",
      subscribedSuffix: "kwa taarifa za majaribio ya Nairobi na Abuja.",
      columns: {
        platforms: "Majukwaa",
        about: "Kuhusu",
        resources: "Rasilimali",
        pwa: "Programu ya Wavuti",
        sms: "SMS Bila Mtandao",
        native: "Programu ya Simu",
        mission: "Dhamira Yetu",
        pilots: "Tafiti za Majaribio",
        partners: "Mashirika Washirika",
        techDocs: "Nyaraka za Kiufundi",
        metrics: "Dashibodi ya Takwimu",
        compliance: "Uzingatiaji Sheria",
      },
      copyright: "Magani. Imeundwa kwa Afya ya Msingi Afrika. Nairobi & Abuja.",
    },
  },
  ha: {
    langLabel: "Hausa",
    nav: {
      howItWorks: "Yadda Yake Aiki",
      features: "Fasaloli",
      impact: "Tasiri",
      documentation: "Takardu",
      accessDashboard: "Buɗe Dashboard",
    },
    hero: {
      metaLeft: "01 / HASASHE DA KIYAYEWA",
      metaRight: "ASIBITOCIN KARKARA",
      titleLine1: "Ingantaccen haɗin aikin lafiya yana farawa",
      titleLine2: "da cikakken bayanin albarkatu.",
      cta: "Bincika Magani",
    },
    focus: {
      headlineLine1: "Gano ƙaranci da wuri. Shirya albarkatu da wuri.",
      headlineLine2: "Ci gaba da muhimman ayyukan lafiya.",
      paragraph:
        "Magani dandali ne na gudanar da ayyukan lafiya ga cibiyoyin lafiya, masu samar da kayayyaki da masu kula da tsarin lafiya. Yana haɗa bayanan magunguna, amfani da kaya, ƙarfin cibiyoyi, masu samar da kayayyaki da buƙatun musayar kaya domin taimaka wa ƙungiyoyi su gano haɗari da tsara rabon kaya.",
      cta: "Duba Gwaji",
    },
    product: {
      headline: "Dandali ɗaya don kaya, ƙarfin cibiyoyi da haɗin rabon magunguna.",
      tryWebApp: "Gwada Yanar Gizo",
      viewTitle: "Hasashen Kwanaki 14:",
      viewDesc:
        "Bibiyi adadin magunguna da amfani da su, gadaje da ICU, ma’aikata, masu samar da kayayyaki da musayar kaya. Hasashe yana amfani da bayanan cibiyar da ake da su; hanyoyin aiki ba tare da intanet ba suna taimakawa idan haɗin sadarwa ya yi rauni.",
      seeHow: "Duba Yadda",
    },
    evidence: {
      statEyebrow: "Manufar misali don tsarawa",
      statCaption: "manufar misali don rage ƙarancin muhimman magunguna—ba sakamakon gwaji da aka auna ba.",
      matchingTitle1: "Haɗin Asibitoci",
      matchingTitle2: "na Kusa.",
      threshold1: "Ƙarancin gaggawa",
      threshold2: "yana kunna gargaɗi",
      sync1: "Ajiyar bayanai",
      sync2: "kai tsaye",
    },
    workflow: {
      eyebrow: "YADDA MAGANI YAKE AIKI:",
      copy: "Shigar da adadin magani cikin daƙiƙa 30 ba tare da intanet ba, yi hasashe, sannan ka karɓi ragi daga asibitocin kusa.",
      cta: "Duba Tsari",
    },
    impact: {
      headline: "An tsara shi bisa ƙalubalen ma’aikatan lafiya na gaba-gaba.",
      quotes: {
        mary: "Gargaɗin ya ba mu kwanaki 14 don shiryawa da neman ƙarin magunguna.",
        ibrahim: "Mun raba ragin magunguna zuwa asibitin kusa cikin 'yan sa'o'i.",
        john: "Ajiyar ba tare da intanet ba na nufin ba ma rasa bayanai idan wuta ta ɗauke.",
      },
    },
    banner: {
      statement:
        "Ga kowace haɗin gwiwa, Magani yana taimakawa wajen tallafawa shirye-shiryen lafiyar al'umma, kayan aiki, da horon ma'aikata.",
    },
    footer: {
      tagline: "Yana aiki ba tare da intanet ba da ta hanyar SMS don asibitocin karkara.",
      emailPlaceholder: "Shigar da Imel",
      subscribedPrefix: "An yi rajista",
      subscribedSuffix: "don samun labaran gwajin Nairobi da Abuja.",
      columns: {
        platforms: "Dandali",
        about: "Game da Mu",
        resources: "Bayanai",
        pwa: "Manhajar Yanar Gizo",
        sms: "SMS Ba Intanet",
        native: "Manhajar Waya",
        mission: "Manufarmu",
        pilots: "Nazarin Gwaji",
        partners: "Abokan Hulɗa",
        techDocs: "Takardun Fasaha",
        metrics: "Allon Kididdiga",
        compliance: "Ka'idoji",
      },
      copyright: "Magani. An ƙera don Kiwon Lafiyar Afrika. Nairobi & Abuja.",
    },
  },
};
