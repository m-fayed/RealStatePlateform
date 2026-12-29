import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';

export default function BrokerContact({ phone, className, children }) {
  const { isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  const { t: translate } = useLanguage();

  if (isAuthenticated && phone) return children;
  return (
    <Link to="/auth" state={{ returnTo: pathname }} className={className}>
      {translate('signInToContact')}
    </Link>
  );
}
