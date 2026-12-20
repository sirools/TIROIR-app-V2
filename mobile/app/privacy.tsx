import React, { useEffect } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, Linking } from 'react-native'
import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ArrowLeft } from 'lucide-react-native'
import { Button } from '@/components/ui'
import { Colors, Typography, Spacing } from '@/components/ui/tokens'
import { legalUrl } from '@/lib/legalLinks'

/**
 * Confidentialité : la politique qui fait foi est celle du site
 * (web/components/legal/privacy), dans la langue de l'app. L'écran
 * l'ouvre dès qu'il s'affiche et garde un bouton pour y revenir ; il ne
 * recopie plus le texte, qui ne vieillit ainsi qu'à un seul endroit.
 */
export default function PrivacyPage() {
  const router = useRouter()
  const { t, i18n } = useTranslation()
  const url = legalUrl('privacy', i18n.language)

  useEffect(() => {
    Linking.openURL(url).catch(() => undefined)
  }, [url])

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
        >
          <ArrowLeft size={22} color={Colors.textPrimary} strokeWidth={1.8} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('privacyScreen.title')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.content}>
        <Text style={styles.text}>{t('privacyScreen.text')}</Text>
        <Button label={t('privacyScreen.open')} onPress={() => Linking.openURL(url)} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  backBtn: { width: 40, alignItems: 'flex-start' },
  headerTitle: { fontSize: Typography.base, fontWeight: Typography.semibold, color: Colors.textPrimary },
  content: { padding: Spacing.lg, gap: Spacing.lg },
  text: { fontSize: Typography.base, color: Colors.textSecondary, lineHeight: 22 },
})
