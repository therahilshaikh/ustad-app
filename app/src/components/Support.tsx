import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { Chip } from 'react-native-paper';
import { getSettings, Settings } from '../lib/api';
import { useI18n } from '../lib/i18n';

let cache: Settings | null = null;

/** Support call / WhatsApp chips from app_settings; renders nothing when both are empty. */
export function SupportLinks() {
  const { t } = useI18n();
  const [s, setS] = useState<Settings | null>(cache);
  useEffect(() => {
    getSettings().then((r) => { cache = r; setS(r); }).catch(() => {});
  }, []);
  const phone = (s?.support_phone ?? '').trim();
  const wa = (s?.support_whatsapp ?? '').replace(/[^0-9]/g, '');
  return (
    <>
      {!!phone && <Chip mode="outlined" icon="headset" onPress={() => Linking.openURL(`tel:${phone}`)}>{t('support_call')}</Chip>}
      {!!wa && <Chip mode="outlined" icon="whatsapp" onPress={() => Linking.openURL(`https://wa.me/${wa}`)}>{t('support_whatsapp')}</Chip>}
    </>
  );
}
