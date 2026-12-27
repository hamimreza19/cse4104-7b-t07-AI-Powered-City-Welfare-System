import { createContext, useContext, useState } from 'react';

const translations = {
  en: {
    brand: 'AI City Welfare System',
    home: 'Home',
    waterlogging: 'Waterlogging',
    cityReports: 'City Reports',
    electricity: 'Electricity',
    lostFound: 'Lost & Found',
    login: 'Login',
    register: 'Register',
    dashboard: 'Dashboard',
    adminPanel: 'Admin Panel',
    heroTitle: 'AI-Powered City Welfare System',
    heroSub: 'A smarter, safer and more connected Khulna.',
    heroDesc: 'Report problems, follow updates and get help in one place.',
    getStarted: 'Get Started',
    learnMore: 'Learn More',
  },
  bn: {
    brand: 'খুলনা সিটি ওয়েলফেয়ার সিস্টেম',
    home: 'হোম',
    waterlogging: 'জলাবদ্ধতা',
    cityReports: 'নগর সমস্যা',
    electricity: 'বিদ্যুৎ বিভ্রাট',
    lostFound: 'হারানো ও প্রাপ্তি',
    login: 'লগইন',
    register: 'নিবন্ধন',
    dashboard: 'ড্যাশবোর্ড',
    adminPanel: 'অ্যাডমিন প্যানেল',
    heroTitle: 'এআই-চালিত সিটি ওয়েলফেয়ার সিস্টেম',
    heroSub: 'একটি স্মার্ট, নিরাপদ এবং আরও সংযুক্ত খুলনা।',
    heroDesc: 'সমস্যা জানান, আপডেট দেখুন এবং এক জায়গায় সহায়তা পান।',
    getStarted: 'শুরু করুন',
    learnMore: 'আরও জানুন',
  },
};

const LanguageContext = createContext();

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => localStorage.getItem('kcws_lang') || 'en');
  const changeLang = (nextLang) => {
    const safeLang = translations[nextLang] ? nextLang : 'en';
    localStorage.setItem('kcws_lang', safeLang);
    setLang(safeLang);
  };
  const t = (key) => translations[lang]?.[key] || key;

  return (
    <LanguageContext.Provider value={{ lang, setLang: changeLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export const useLang = () => useContext(LanguageContext);
