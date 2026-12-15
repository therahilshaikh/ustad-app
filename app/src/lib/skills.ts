import type { ComponentProps } from 'react';
import type { MaterialCommunityIcons } from '@expo/vector-icons';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
export type Dept = 'khari' | 'cake' | 'general';
export interface Skill {
  code: string;
  dept: Dept;
  hi: string;
  en: string;
  icon: IconName;
  tint: string;
}

export const DEPARTMENTS: { code: Dept; hi: string; en: string; icon: IconName; tint: string }[] = [
  { code: 'khari', hi: 'Khari', en: 'Khari', icon: 'bread-slice', tint: '#E8730C' },
  { code: 'cake', hi: 'Cake', en: 'Cake', icon: 'cake-variant', tint: '#D81B60' },
  { code: 'general', hi: 'General Kaam', en: 'General Work', icon: 'broom', tint: '#00897B' },
];

export const SKILLS: Skill[] = [
  { code: 'khari_mistri', dept: 'khari', hi: 'Khari Mistri', en: 'Khari Chef', icon: 'chef-hat', tint: '#E8730C' },
  { code: 'gulli', dept: 'khari', hi: 'Gulli wala', en: 'Dough balls', icon: 'circle-multiple', tint: '#C77700' },
  { code: 'table', dept: 'khari', hi: 'Table wala', en: 'Shaping', icon: 'table-furniture', tint: '#8D5524' },
  { code: 'bhatti', dept: 'khari', hi: 'Bhatti wala', en: 'Oven', icon: 'fire', tint: '#D84315' },
  { code: 'patre', dept: 'khari', hi: 'Patre wala', en: 'Trays', icon: 'tray-full', tint: '#6D4C41' },
  { code: 'cake_mistri', dept: 'cake', hi: 'Cake Mistri', en: 'Cake Chef', icon: 'cake-layered', tint: '#D81B60' },
  { code: 'cake_helper', dept: 'cake', hi: 'Cake Helper', en: 'Cake Helper', icon: 'cupcake', tint: '#AD1457' },
  { code: 'helper', dept: 'general', hi: 'General Helper', en: 'General Helper', icon: 'account-hard-hat', tint: '#3949AB' },
  { code: 'bathroom', dept: 'general', hi: 'Bathroom Safai', en: 'Bathroom Cleaning', icon: 'toilet', tint: '#0277BD' },
  { code: 'sweeping', dept: 'general', hi: 'Jhaadu-Pochha', en: 'Sweep & Mop', icon: 'broom', tint: '#00897B' },
];

export const skillByCode = (code: string) => SKILLS.find((s) => s.code === code);
export const skillLabel = (code: string, lang: 'hi' | 'en') => {
  const s = skillByCode(code);
  return s ? s[lang] : code;
};
