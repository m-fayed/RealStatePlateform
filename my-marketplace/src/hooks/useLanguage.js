import { useContext } from 'react';
import { LanguageContext } from '../context/language';

export function useLanguage() {
  return useContext(LanguageContext);
}
