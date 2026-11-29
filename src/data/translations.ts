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
      titleLine1: "Healthcare resilience starts",
      titleLine2: "with reliable supply.",
      cta: "Explore Magani",
    },
    focus: {
      headlineLine1: "14 days can be the difference between",
      headlineLine2: "treatment and a crisis.",
      paragraph:
        "Magani combines predictive medicine stock alerts, facility capacity reporting and nearby-clinic coordination to help teams act before shortages and service pressure interrupt care.",
      cta: "View Interactive Demo",
    },
    product: {
      headline: "Predictive stockout alert systems in your pocket.",
      tryWebApp: "Try Web App",
      viewTitle: "14-Day View:",
      viewDesc:
        "Predictive stock alerts, bed and ICU occupancy, staffing, waiting-time reports and automatic data sync help facilities coordinate resources before care is disrupted.",
      seeHow: "See How",
    },
    evidence: {
      statEyebrow: "Projected target",
      statCaption: "projected reduction target for essential medicine stockouts; to be validated against measured ward-pilot results.",
    statDisclaimer: "Projection only — not a measured pilot result.",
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
      headline: "Real providers. Real routines. Verified Impact.",
      quotes: {
        mary: "The alert gave us 14 days to prepare and request transfers.",
        ibrahim: "We redistributed surplus to a nearby clinic in hours.",
        john: "Offline sync means we never lose data when the power is out.",
      },
    },
    banner: {
      statement:
        "For every partnership, Magani helps fund community wellness initiatives, healthcare supplies, and worker training programs.",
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
      titleLine1: "Uthabiti wa huduma za afya huanza",
      titleLine2: "na upatikanaji wa dawa.",
      cta: "Gundua Magani",
    },
    focus: {
      headlineLine1: "Siku 14 zinaweza kutofautisha kati ya",
      headlineLine2: "matibabu na janga.",
      paragraph:
        "Magani huunganisha tahadhari za mapema za upatikanaji wa dawa, taarifa za uwezo wa vituo na uratibu wa kliniki zilizo karibu ili huduma ziendelee bila kukatizwa.",
      cta: "Tazama Onyesho",
    },
    product: {
      headline: "Mifumo ya tahadhari ya upungufu wa dawa mfukoni mwako.",
      tryWebApp: "Jaribu Wavuti",
      viewTitle: "Mwonekano wa Siku 14:",
      viewDesc:
        "Arifa za utabiri na usawazishaji wa kiotomatiki hukusaidia kudhibiti uhaba kabla haujatokea, kwa kutumia SMS bila intaneti.",
      seeHow: "Ona Jinsi",
    },
    evidence: {
      statEyebrow: "Majaribio ya Kata",
      statCaption: "wastani wa kupungua kwa upungufu wa dawa muhimu wakati wa majaribio.",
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
      headline: "Watoa huduma halisi. Taratibu halisi. Matokeo yaliyothibitishwa.",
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
      titleLine1: "Ingancin kiwon lafiya yana farawa",
      titleLine2: "da wadatattun magunguna.",
      cta: "Bincika Magani",
    },
    focus: {
      headlineLine1: "Kwanaki 14 na iya zama bambanci tsakanin",
      headlineLine2: "magani da matsala.",
      paragraph:
        "Magani na haɗa hasashen ƙarancin magunguna, rahoton ƙarfin cibiyoyin lafiya da haɗin gwiwar asibitocin kusa domin rage katsewar kulawa.",
      cta: "Duba Gwaji",
    },
    product: {
      headline: "Tsarin gargaɗin ƙarancin magunguna a aljihunka.",
      tryWebApp: "Gwada Yanar Gizo",
      viewTitle: "Hasashen Kwanaki 14:",
      viewDesc:
        "Gargaɗin hasashe da haɗin kai tsaye suna taimaka maka magance ƙaranci kafin ya faru ta hanyar SMS ba tare da intanet ba.",
      seeHow: "Duba Yadda",
    },
    evidence: {
      statEyebrow: "Gwajin Yanki",
      statCaption: "matsakaicin raguwar ƙarancin muhimman magunguna a lokacin gwaji.",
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
      headline: "Ma'aikata na gaske. Aiki na gaske. Tasiri tabbatacce.",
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
