// Ouvre la page où l'abonnement se gère et se résilie, selon qui
// l'encaisse (lib/plan.ts, subscriptionOwner).
import { Linking, Platform } from 'react-native'
import Purchases from 'react-native-purchases'
import i18next from 'i18next'
import { siteSubscriptionUrl } from './legalLinks'
import type { SubscriptionOwner } from './plan'

const APPLE_URL = 'https://apps.apple.com/account/subscriptions'
const GOOGLE_URL = 'https://play.google.com/store/account/subscriptions'
// Par la connexion : déjà connecté, on arrive droit sur « Mon abonnement »,
// sinon après s'être identifié. Jamais sur la page des prix.
const SITE_URL = 'https://tiroir.app/login?next=%2Fabonnement'

export async function openManageSubscription(owner: SubscriptionOwner): Promise<void> {
  if (owner === 'web') return void (await Linking.openURL(siteSubscriptionUrl(i18next.language)))

  // Le bon store est celui de l'achat, pas celui du téléphone : un abonné
  // Google peut ouvrir l'app sur iPhone.
  let url = Platform.OS === 'android' ? GOOGLE_URL : APPLE_URL
  try {
    url = (await Purchases.getCustomerInfo()).managementURL ?? url
  } catch { /* hors ligne : store du téléphone */ }

  // Sur iPhone, la feuille d'Apple s'ouvre dans l'app. Elle n'existe pas
  // sur Android (showManageSubscriptions y échoue toujours).
  if (Platform.OS === 'ios' && url.includes('apple.com')) {
    try { return await Purchases.showManageSubscriptions() } catch { /* lien ci-dessous */ }
  }
  await Linking.openURL(url)
}
