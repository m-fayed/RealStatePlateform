import { useState } from 'react';
import { useLanguage } from './useLanguage';
import { localizeFeedback } from '../i18n/language';

export function useFeedbackState() {
  const { language } = useLanguage();
  const [message, setMessage] = useState('');
  return [localizeFeedback(message, language), setMessage];
}
